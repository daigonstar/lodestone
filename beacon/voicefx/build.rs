//! Builds RNNoise (C) and MicForge's voice processing (C++) into this crate.

fn main() {
    println!("cargo:rerun-if-changed=cpp");
    let rn = "cpp/rnnoise";
    let mut c = cc::Build::new();
    c.include(format!("{rn}/include"))
        .include(format!("{rn}/src"))
        .opt_level(2)
        .warnings(false);
    for f in [
        "denoise",
        "rnn",
        "pitch",
        "kiss_fft",
        "celt_lpc",
        "nnet",
        "nnet_default",
        "parse_lpcnet_weights",
        "rnnoise_data",
        "rnnoise_tables",
    ] {
        c.file(format!("{rn}/src/{f}.c"));
    }
    // MSVC doesn't announce SSE/SSE2 the way GCC and Clang do, so RNNoise would fall back to its very slow
    // plain-C path. Every x86-64 CPU has SSE2, so tell it.
    let msvc = std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc");
    let x64 = std::env::var("CARGO_CFG_TARGET_ARCH").as_deref() == Ok("x86_64");
    if msvc && x64 {
        c.define("OPUS_X86_MAY_HAVE_SSE", None)
            .define("OPUS_X86_MAY_HAVE_SSE2", None);
    }
    c.define("_USE_MATH_DEFINES", None)
        .compile("beacon_rnnoise");

    cc::Build::new()
        .cpp(true)
        .std("c++20")
        .opt_level(2)
        .include("cpp")
        .include("cpp/micforge")
        .include(format!("{rn}/include"))
        .define("_USE_MATH_DEFINES", None)
        .file("cpp/rnnoise_static.cpp")
        .file("cpp/voicefx.cpp")
        .compile("beacon_voicefx");
}
