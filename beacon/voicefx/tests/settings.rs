//! The saved settings and how they map onto MicForge's parameters.

use lodestone_beacon_voicefx::{Comp, Deess, GateFx, LowCut, Noise, Param, Settings, VoiceFx};

#[test]
fn defaults_match_design() {
    let s = Settings::default();
    assert!(!s.enabled);
    assert_eq!(s.boost, 15.0);
    assert!(s.auto_level);
    assert_eq!(
        s.noise,
        Noise {
            on: true,
            amount: 100.0
        }
    );
    assert_eq!(
        s.gate,
        GateFx {
            on: true,
            threshold: -45.0,
            close_check: false,
            closeness: 6.0
        }
    );
    assert_eq!(
        s.comp,
        Comp {
            on: true,
            threshold: -24.0,
            ratio: 3.0
        }
    );
    assert_eq!(
        s.low_cut,
        LowCut {
            on: true,
            freq: 80.0
        }
    );
    assert_eq!(
        s.deess,
        Deess {
            on: false,
            threshold: -30.0,
            max: 8.0
        }
    );
}

#[test]
fn old_json_loads_with_defaults() {
    assert_eq!(
        serde_json::from_str::<Settings>("{}").unwrap(),
        Settings::default()
    );
    let s: Settings = serde_json::from_str(r#"{"enabled":true}"#).unwrap();
    assert_eq!(
        s,
        Settings {
            enabled: true,
            ..Settings::default()
        }
    );
    // A partly written effect keeps defaults for what's missing.
    let s: Settings = serde_json::from_str(r#"{"gate":{"threshold":-30}}"#).unwrap();
    assert_eq!(
        s.gate,
        GateFx {
            threshold: -30.0,
            ..GateFx::default()
        }
    );
}

#[test]
fn apply_maps_every_field() {
    let s = Settings {
        enabled: true,
        boost: 10.0,
        auto_level: false,
        noise: Noise {
            on: false,
            amount: 55.0,
        },
        gate: GateFx {
            on: false,
            threshold: -33.0,
            close_check: true,
            closeness: 4.5,
        },
        comp: Comp {
            on: false,
            threshold: -18.0,
            ratio: 5.0,
        },
        low_cut: LowCut {
            on: false,
            freq: 120.0,
        },
        deess: Deess {
            on: true,
            threshold: -25.0,
            max: 6.0,
        },
    };
    let mut fx = VoiceFx::new();
    fx.apply(&s);
    let expect = [
        (Param::InputGain, 10.0),
        (Param::NoiseOn, 0.0),
        (Param::NoiseAmount, 55.0),
        (Param::GateOn, 0.0),
        (Param::GateThreshold, -33.0),
        (Param::GateCloseCheck, 1.0),
        (Param::GateTilt, 4.5),
        (Param::CompOn, 0.0),
        (Param::CompThreshold, -18.0),
        (Param::CompRatio, 5.0),
        (Param::LowCutOn, 0.0),
        (Param::LowCutFreq, 120.0),
        (Param::DeessOn, 1.0),
        (Param::DeessThreshold, -25.0),
        (Param::DeessMax, 6.0),
    ];
    for (p, v) in expect {
        assert_eq!(fx.get(p), v, "{}", p.name());
    }
}

#[test]
fn out_of_range_values_are_clamped() {
    let mut fx = VoiceFx::new();
    fx.apply(&Settings {
        boost: 99.0,
        gate: GateFx {
            threshold: -500.0,
            ..GateFx::default()
        },
        ..Settings::default()
    });
    assert_eq!(fx.get(Param::InputGain), 36.0);
    assert_eq!(fx.get(Param::GateThreshold), -80.0);
}

#[test]
fn json_round_trip() {
    let s = Settings {
        enabled: true,
        boost: 7.5,
        deess: Deess {
            on: true,
            ..Deess::default()
        },
        ..Settings::default()
    };
    let back: Settings = serde_json::from_str(&serde_json::to_string(&s).unwrap()).unwrap();
    assert_eq!(back, s);
}
