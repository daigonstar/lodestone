//! Keeping the identity file safer on the phone: when the Android Keystore is available the file's content is stored
//! encrypted with a key that never leaves the phone's secure hardware (`identity.sealed`), instead of as readable
//! text (`identity.json`).
//!
//! **Untested on a phone.** The logic below is tested on a computer with a stand-in for the Keystore; the real
//! Keystore part (`android.rs` and `KeyWrap.kt`) has not been run.
//!
//! The rule that matters: an identity is never lost to a failure here. A readable copy is only deleted after the
//! sealed copy has been written *and* opened again successfully; if the Keystore can't be used, the readable file is
//! used as before; if the sealed copy can't be opened later (for example the Keystore key was reset), the readable
//! copy is used if it is still there.

use std::path::Path;

pub trait Wrapper {
    /// Encrypt with the phone's secure key. `None` if that isn't possible.
    fn wrap(&self, plain: &[u8]) -> Option<Vec<u8>>;
    /// The reverse. `None` if it isn't possible (wrong key, damaged data, no Keystore).
    fn unwrap(&self, sealed: &[u8]) -> Option<Vec<u8>>;
}

/// No Keystore (a computer, or an old phone): the readable file is used as before.
pub struct NoWrap;

impl Wrapper for NoWrap {
    fn wrap(&self, _: &[u8]) -> Option<Vec<u8>> {
        None
    }
    fn unwrap(&self, _: &[u8]) -> Option<Vec<u8>> {
        None
    }
}

const PLAIN: &str = "identity.json";
const SEALED: &str = "identity.sealed";

fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    #[cfg(unix)]
    {
        use std::io::Write;
        use std::os::unix::fs::OpenOptionsExt;
        let mut f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(&tmp)?;
        f.write_all(bytes)?;
    }
    #[cfg(not(unix))]
    std::fs::write(&tmp, bytes)?;
    std::fs::rename(&tmp, path)
}

/// Save the identity file's content. Sealed if the Keystore works (checked by opening it again), otherwise readable.
pub fn save(dir: &Path, w: &dyn Wrapper, text: &str) -> std::io::Result<()> {
    if let Some(sealed) = w.wrap(text.as_bytes()) {
        if w.unwrap(&sealed).as_deref() == Some(text.as_bytes()) && write_private(&dir.join(SEALED), &sealed).is_ok() {
            // Read it back from disk too, before the readable copy goes.
            let back = std::fs::read(dir.join(SEALED)).ok().and_then(|b| w.unwrap(&b));
            if back.as_deref() == Some(text.as_bytes()) {
                let _ = std::fs::remove_file(dir.join(PLAIN));
                return Ok(());
            }
        }
    }
    // Keystore not usable: the readable file, and no stale sealed copy that would shadow it.
    write_private(&dir.join(PLAIN), text.as_bytes())?;
    let _ = std::fs::remove_file(dir.join(SEALED));
    Ok(())
}

/// The identity file's content, if there is one. An old readable file is moved into the Keystore when possible.
pub fn load(dir: &Path, w: &dyn Wrapper) -> Option<String> {
    let plain = std::fs::read_to_string(dir.join(PLAIN)).ok();
    if let Ok(sealed) = std::fs::read(dir.join(SEALED)) {
        if let Some(text) = w.unwrap(&sealed).and_then(|b| String::from_utf8(b).ok()) {
            return Some(text);
        }
        // Can't open the sealed copy: use the readable one if it's still there, and never delete anything.
        return plain;
    }
    let text = plain?;
    let _ = save(dir, w, &text); // moves it into the Keystore if that works; otherwise rewrites the same file
    Some(text)
}

/// Remove both copies (wipe).
pub fn remove(dir: &Path) {
    let _ = std::fs::remove_file(dir.join(PLAIN));
    let _ = std::fs::remove_file(dir.join(SEALED));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    /// A stand-in Keystore: XOR with a byte, which can be switched off or made to fail the read-back.
    struct Fake {
        works: Cell<bool>,
        key: Cell<u8>,
    }
    impl Wrapper for Fake {
        fn wrap(&self, p: &[u8]) -> Option<Vec<u8>> {
            self.works.get().then(|| p.iter().map(|b| b ^ self.key.get()).collect())
        }
        fn unwrap(&self, s: &[u8]) -> Option<Vec<u8>> {
            self.works.get().then(|| s.iter().map(|b| b ^ self.key.get()).collect())
        }
    }

    fn dir(name: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("beacon-secure-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn sealed_when_the_keystore_works_and_readable_when_it_does_not() {
        let w = Fake { works: Cell::new(true), key: Cell::new(0x5a) };
        let d = dir("a");
        save(&d, &w, "secret").unwrap();
        assert!(d.join(SEALED).exists() && !d.join(PLAIN).exists());
        assert_ne!(std::fs::read(d.join(SEALED)).unwrap(), b"secret");
        assert_eq!(load(&d, &w).as_deref(), Some("secret"));
        let d = dir("b");
        save(&d, &NoWrap, "secret").unwrap();
        assert!(d.join(PLAIN).exists() && !d.join(SEALED).exists());
        assert_eq!(load(&d, &NoWrap).as_deref(), Some("secret"));
    }

    #[test]
    fn an_old_readable_file_moves_in_and_is_only_deleted_after_it_opens_again() {
        let d = dir("c");
        std::fs::write(d.join(PLAIN), "secret").unwrap();
        let w = Fake { works: Cell::new(true), key: Cell::new(1) };
        assert_eq!(load(&d, &w).as_deref(), Some("secret"));
        assert!(d.join(SEALED).exists() && !d.join(PLAIN).exists());
        // A Keystore that wraps but can't unwrap must not make us delete the readable copy.
        let d = dir("d");
        std::fs::write(d.join(PLAIN), "secret").unwrap();
        struct Broken;
        impl Wrapper for Broken {
            fn wrap(&self, p: &[u8]) -> Option<Vec<u8>> {
                Some(p.to_vec())
            }
            fn unwrap(&self, _: &[u8]) -> Option<Vec<u8>> {
                None
            }
        }
        assert_eq!(load(&d, &Broken).as_deref(), Some("secret"));
        assert!(d.join(PLAIN).exists(), "the readable copy stays when the sealed one can't be opened");
    }

    #[test]
    fn a_lost_keystore_key_falls_back_to_the_readable_copy_if_there_is_one() {
        let w = Fake { works: Cell::new(true), key: Cell::new(7) };
        let d = dir("e");
        save(&d, &w, "secret").unwrap();
        w.works.set(false); // Keystore reset or unavailable
        assert_eq!(load(&d, &w), None, "nothing to fall back to, but nothing deleted either");
        assert!(d.join(SEALED).exists());
        std::fs::write(d.join(PLAIN), "secret").unwrap();
        assert_eq!(load(&d, &w).as_deref(), Some("secret"));
    }
}
