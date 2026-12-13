# Where these files come from

Verbatim copies of MicForge's voice processing code, from
https://github.com/StuartW-Source/micforge at commit `02bc294` (release 0.3.1), files `src/dsp.h`,
`src/effects.h`, `src/params.h`, `src/spectrum.h` and `src/optional/rnnoise_api.h`. The only change is one
comment line added at the top of each, naming where it comes from. MicForge is GPL-3.0, like Beacon.

To update: copy the same files from a newer MicForge commit, add the comment line again, change the commit
above, and run `cargo test -p lodestone-beacon-voicefx`.

RNNoise (`../rnnoise/`) is the official Xiph release 0.2
(https://github.com/xiph/rnnoise/releases/download/v0.2/rnnoise-0.2.tar.gz, SHA-256
`90fce4b00b9ff24c08dbfe31b82ffd43bae383d85c5535676d28b0a2b11c0d37`), BSD-3-Clause (`../rnnoise/COPYING`).
Only the library's own sources and headers are kept; `src/rnnoise_data.c` is the trained model (about 4.9 MB).
