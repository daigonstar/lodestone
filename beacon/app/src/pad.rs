//! Controllers, read by Beacon itself (gilrs). The page's web view often shows no controllers at all
//! (Lodestone's embedded view on Linux), so the page asks `/api/pad` for them instead.
//! Only Beacon's own local page can read it (same token as every other `/api` call). Nothing leaves the PC.
use gilrs::{Axis, Button, Gilrs};
use serde::Serialize;
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// One controller in the browser's "standard" layout: 17 buttons (0..16) and 4 axes.
#[derive(Clone, Serialize, Default)]
pub struct Pad {
    pub id: String,
    pub buttons: Vec<f32>,
    pub axes: Vec<f32>,
}

#[derive(Clone, Default)]
pub struct Pads(Arc<Mutex<Vec<Pad>>>);

impl Pads {
    pub fn snapshot(&self) -> Vec<Pad> {
        self.0.lock().map(|g| g.clone()).unwrap_or_default()
    }
}

/// Browser button order: A, B, X, Y, LB, RB, LT, RT, Back, Start, L-stick, R-stick, Up, Down, Left, Right, Home.
const ORDER: [Button; 17] = [
    Button::South, Button::East, Button::West, Button::North,
    Button::LeftTrigger, Button::RightTrigger, Button::LeftTrigger2, Button::RightTrigger2,
    Button::Select, Button::Start, Button::LeftThumb, Button::RightThumb,
    Button::DPadUp, Button::DPadDown, Button::DPadLeft, Button::DPadRight, Button::Mode,
];

/// Start reading controllers on a background thread (about 125 times a second). Does nothing if the
/// system has no controller support; the page then just sees no controllers, as before.
pub fn start() -> Pads {
    let pads = Pads::default();
    let out = pads.0.clone();
    let _ = std::thread::Builder::new().name("beacon-pads".into()).spawn(move || {
        let Ok(mut gilrs) = Gilrs::new() else { return };
        loop {
            // Events keep gilrs' own picture of every pad up to date.
            while gilrs.next_event().is_some() {}
            let mut now = Vec::new();
            for (_, g) in gilrs.gamepads() {
                if !g.is_connected() {
                    continue;
                }
                let buttons: Vec<f32> = ORDER
                    .iter()
                    .map(|b| g.button_data(*b).map(|d| d.value()).unwrap_or(0.0))
                    .collect();
                let axis = |a: Axis| g.axis_data(a).map(|d| d.value()).unwrap_or(0.0);
                // Many Xbox pads (and Steam Input / DirectInput modes) report the D-pad as a hat, which gilrs
                // gives as two axes instead of four buttons. Fold those into the same Up/Down/Left/Right
                // buttons the page already reads. gilrs has "up" as positive on DPadY.
                let (hx, hy) = (axis(Axis::DPadX), axis(Axis::DPadY));
                let mut buttons: Vec<f32> = buttons;
                let hat = [(12, hy > 0.5), (13, hy < -0.5), (14, hx < -0.5), (15, hx > 0.5)];
                for (i, on) in hat {
                    if on {
                        buttons[i] = 1.0;
                    }
                }
                // The browser has "up" as negative on the vertical axes; gilrs has it positive.
                let axes = vec![axis(Axis::LeftStickX), -axis(Axis::LeftStickY), axis(Axis::RightStickX), -axis(Axis::RightStickY)];
                now.push(Pad { id: g.name().to_string(), buttons, axes });
            }
            if let Ok(mut slot) = out.lock() {
                *slot = now;
            }
            std::thread::sleep(Duration::from_millis(8));
        }
    });
    pads
}
