//! Virtual gamepads (P2-P4) for Beacon's Play Together feature, using Linux `/dev/uinput`.
//! Only created on demand when a friend sends controller input during an active Play Together session.

use serde_json::Value;

#[cfg(target_os = "linux")]
mod linux {
    use super::Value;
    use std::collections::HashMap;
    use std::fs::{File, OpenOptions};
    use std::io::Write;
    use std::os::unix::io::AsRawFd;
    use std::sync::Mutex;

    // Linux input.h / uinput.h constants (x86_64/aarch64)
    const EV_SYN: u16 = 0x00;
    const EV_KEY: u16 = 0x01;
    const EV_ABS: u16 = 0x03;
    const SYN_REPORT: u16 = 0;

    // Standard Xbox 360 gamepad buttons
    const BTN_MAP: &[u16] = &[
        0x130, // 0: A (BTN_SOUTH)
        0x131, // 1: B (BTN_EAST)
        0x133, // 2: X (BTN_NORTH)
        0x134, // 3: Y (BTN_WEST)
        0x136, // 4: LB (BTN_TL)
        0x137, // 5: RB (BTN_TR)
        0x138, // 6: LT (digital fallback)
        0x139, // 7: RT (digital fallback)
        0x13a, // 8: Back (BTN_SELECT)
        0x13b, // 9: Start (BTN_START)
        0x13c, // 10: Guide (BTN_MODE)
        0x13d, // 11: L3 (BTN_THUMBL)
        0x13e, // 12: R3 (BTN_THUMBR)
        0x220, // 13: Dpad Up
        0x221, // 14: Dpad Down
        0x222, // 15: Dpad Left
        0x223, // 16: Dpad Right
    ];

    const ABS_X: u16 = 0x00;
    const ABS_Y: u16 = 0x01;
    const ABS_RX: u16 = 0x03;
    const ABS_RY: u16 = 0x04;
    const ABS_Z: u16 = 0x02;
    const ABS_RZ: u16 = 0x05;

    // ioctl request numbers for uinput
    const UI_SET_EVBIT: libc::c_ulong = 0x40045564;
    const UI_SET_KEYBIT: libc::c_ulong = 0x40045565;
    const UI_SET_ABSBIT: libc::c_ulong = 0x40045567;
    const UI_DEV_CREATE: libc::c_ulong = 0x5501;
    const UI_DEV_DESTROY: libc::c_ulong = 0x5502;
    const UI_DEV_SETUP: libc::c_ulong = 0x405c5503;
    const UI_ABS_SETUP: libc::c_ulong = 0x401c5504;

    #[repr(C)]
    struct InputId {
        bustype: u16,
        vendor: u16,
        product: u16,
        version: u16,
    }

    #[repr(C)]
    struct UinputSetup {
        id: InputId,
        name: [u8; 80],
        ff_effects_max: u32,
    }

    #[repr(C)]
    struct InputAbsInfo {
        value: i32,
        minimum: i32,
        maximum: i32,
        fuzz: i32,
        flat: i32,
        resolution: i32,
    }

    #[repr(C)]
    struct UinputAbsSetup {
        code: u16,
        absinfo: InputAbsInfo,
    }

    #[repr(C)]
    struct InputEvent {
        tv_sec: libc::time_t,
        tv_usec: libc::suseconds_t,
        kind: u16,
        code: u16,
        value: i32,
    }

    struct Pad {
        file: File,
    }

    impl Pad {
        fn open(slot: u8) -> Result<Self, String> {
            let file = OpenOptions::new()
                .write(true)
                .open("/dev/uinput")
                .map_err(|e| format!("Cannot open /dev/uinput ({e}). Add your user to the 'input' group or enable uinput."))?;
            let fd = file.as_raw_fd();
            unsafe {
                libc::ioctl(fd, UI_SET_EVBIT, EV_KEY as libc::c_int);
                libc::ioctl(fd, UI_SET_EVBIT, EV_ABS as libc::c_int);
                for &btn in BTN_MAP {
                    libc::ioctl(fd, UI_SET_KEYBIT, btn as libc::c_int);
                }
                for &(code, min, max) in &[
                    (ABS_X, -32768, 32767),
                    (ABS_Y, -32768, 32767),
                    (ABS_RX, -32768, 32767),
                    (ABS_RY, -32768, 32767),
                    (ABS_Z, 0, 255),
                    (ABS_RZ, 0, 255),
                ] {
                    libc::ioctl(fd, UI_SET_ABSBIT, code as libc::c_int);
                    let abs = UinputAbsSetup {
                        code,
                        absinfo: InputAbsInfo { value: 0, minimum: min, maximum: max, fuzz: 16, flat: 128, resolution: 0 },
                    };
                    libc::ioctl(fd, UI_ABS_SETUP, &abs as *const _);
                }
                let mut name = [0u8; 80];
                let label = format!("Lodestone Virtual Pad P{slot}");
                let bytes = label.as_bytes();
                let n = bytes.len().min(79);
                name[..n].copy_from_slice(&bytes[..n]);
                let setup = UinputSetup {
                    id: InputId { bustype: 0x03, vendor: 0x045e, product: 0x028e, version: 0x0110 },
                    name,
                    ff_effects_max: 0,
                };
                if libc::ioctl(fd, UI_DEV_SETUP, &setup as *const _) < 0 {
                    return Err("UI_DEV_SETUP failed".into());
                }
                if libc::ioctl(fd, UI_DEV_CREATE) < 0 {
                    return Err("UI_DEV_CREATE failed".into());
                }
            }
            Ok(Self { file })
        }

        fn emit(&mut self, kind: u16, code: u16, value: i32) {
            let ev = InputEvent { tv_sec: 0, tv_usec: 0, kind, code, value };
            let bytes = unsafe { std::slice::from_raw_parts((&ev as *const InputEvent) as *const u8, std::mem::size_of::<InputEvent>()) };
            let _ = self.file.write_all(bytes);
        }

        fn apply(&mut self, v: &Value) {
            if let Some(btns) = v["buttons"].as_array() {
                for (i, &code) in BTN_MAP.iter().enumerate() {
                    let pressed = btns.get(i).and_then(|x| x.as_bool()).unwrap_or(false);
                    self.emit(EV_KEY, code, if pressed { 1 } else { 0 });
                }
            }
            if let Some(axes) = v["axes"].as_array() {
                let axis = |idx: usize| -> i32 {
                    let f = axes.get(idx).and_then(|x| x.as_f64()).unwrap_or(0.0).clamp(-1.0, 1.0);
                    (f * 32767.0) as i32
                };
                self.emit(EV_ABS, ABS_X, axis(0));
                self.emit(EV_ABS, ABS_Y, axis(1));
                self.emit(EV_ABS, ABS_RX, axis(2));
                self.emit(EV_ABS, ABS_RY, axis(3));
            }
            let lt = (v["lt"].as_f64().unwrap_or(0.0).clamp(0.0, 1.0) * 255.0) as i32;
            let rt = (v["rt"].as_f64().unwrap_or(0.0).clamp(0.0, 1.0) * 255.0) as i32;
            self.emit(EV_ABS, ABS_Z, lt);
            self.emit(EV_ABS, ABS_RZ, rt);
            self.emit(EV_SYN, SYN_REPORT, 0);
        }
    }

    impl Drop for Pad {
        fn drop(&mut self) {
            unsafe {
                libc::ioctl(self.file.as_raw_fd(), UI_DEV_DESTROY);
            }
        }
    }

    static PADS: Mutex<Option<HashMap<u8, Pad>>> = Mutex::new(None);

    pub fn handle_input(v: &Value) -> Result<(), String> {
        let slot = v["slot"].as_u64().unwrap_or(0) as u8;
        if !(2..=4).contains(&slot) {
            return Err("slot must be 2..=4".into());
        }
        let mut g = PADS.lock().unwrap();
        let map = g.get_or_insert_with(HashMap::new);
        if v["close"] == true {
            map.remove(&slot);
            return Ok(());
        }
        if !map.contains_key(&slot) {
            map.insert(slot, Pad::open(slot)?);
        }
        if let Some(pad) = map.get_mut(&slot) {
            pad.apply(v);
        }
        Ok(())
    }
}

#[cfg(target_os = "linux")]
pub fn handle_input(v: &Value) -> Result<(), String> {
    linux::handle_input(v)
}

#[cfg(not(target_os = "linux"))]
pub fn handle_input(_v: &Value) -> Result<(), String> {
    Ok(())
}
