// Lodestone Beacon voice processing: a small C interface over MicForge's VoiceChain, for Rust.
// 48 kHz mono float samples (full scale = 1.0). Not thread-safe: one thread uses a handle at a time.
#pragma once

#ifdef __cplusplus
extern "C" {
#endif

typedef struct vfx vfx;

vfx *vfx_new(void);
void vfx_free(vfx *h);
// Set a MicForge parameter by its id (MicForge's ParamId). Values are clamped to MicForge's limits.
void vfx_set(vfx *h, int param_id, float value);
float vfx_get(const vfx *h, int param_id);
// Process n samples from in to out (in and out may be the same buffer).
void vfx_process(vfx *h, const float *in, float *out, int n);
// 1 if the voice gate was open at any point since the last call (or since vfx_new), then starts again.
int vfx_gate_open(vfx *h);
void vfx_reset(vfx *h);
// MicForge's id for a parameter name (its key in kParams), or -1. Used to check Rust's list.
int vfx_param_id(const char *name);

#ifdef __cplusplus
}
#endif
