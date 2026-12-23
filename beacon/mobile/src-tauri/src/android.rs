//! The Android Keystore, reached through the small Kotlin class `KeyWrap` (see `gen/android/.../KeyWrap.kt`).
//! **Not run on a phone yet.** Every failure here comes back as `None`, which makes `secure_store` fall back to the
//! readable file, so a problem in this file can't lose an identity (see `secure_store.rs`).

use crate::secure_store::Wrapper;
use jni::objects::{JByteArray, JClass, JObject, JValue};
use jni::JNIEnv;

pub struct KeyWrap;

const CLASS: &str = "io.github.daigonstar.lodestone.beacon.KeyWrap";

/// Call `KeyWrap.wrap` or `KeyWrap.unwrap` (static, `byte[] -> byte[]`, null on failure).
fn call(method: &str, input: &[u8]) -> Option<Vec<u8>> {
    let ctx = ndk_context::android_context();
    // SAFETY: the pointers come from the Android runtime for this process and stay valid for its lifetime.
    let vm = unsafe { jni::JavaVM::from_raw(ctx.vm().cast()) }.ok()?;
    let mut env = vm.attach_current_thread().ok()?;
    let activity = unsafe { JObject::from_raw(ctx.context().cast()) };
    let result = run(&mut env, &activity, method, input);
    if env.exception_check().unwrap_or(true) {
        let _ = env.exception_clear();
        return None;
    }
    result
}

fn run(env: &mut JNIEnv, context: &JObject, method: &str, input: &[u8]) -> Option<Vec<u8>> {
    // The app's own class loader: a native thread's default loader can't see the app's classes.
    let loader = env.call_method(context, "getClassLoader", "()Ljava/lang/ClassLoader;", &[]).ok()?.l().ok()?;
    let name = env.new_string(CLASS).ok()?;
    let class = env.call_method(&loader, "loadClass", "(Ljava/lang/String;)Ljava/lang/Class;", &[JValue::Object(&name)]).ok()?.l().ok()?;
    let class = JClass::from(class);
    let arg = env.byte_array_from_slice(input).ok()?;
    let out = env.call_static_method(&class, method, "([B)[B", &[JValue::Object(&arg)]).ok()?.l().ok()?;
    if out.is_null() {
        return None;
    }
    env.convert_byte_array(JByteArray::from(out)).ok()
}

impl Wrapper for KeyWrap {
    fn wrap(&self, plain: &[u8]) -> Option<Vec<u8>> {
        call("wrap", plain)
    }
    fn unwrap(&self, sealed: &[u8]) -> Option<Vec<u8>> {
        call("unwrap", sealed)
    }
}
