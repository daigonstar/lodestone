// See voicefx.h. Runs MicForge's VoiceChain with only the five effects Beacon offers (noise removal, voice
// gate, compressor, low cut, de-esser); every other MicForge effect is switched off.
#include "voicefx.h"

#include "dsp.h"

#if defined(_M_X64) && !defined(__x86_64__)
#include <xmmintrin.h> // MSVC: dsp.h's denormal guard only knows GCC/Clang's macros
#endif

#include <algorithm>
#include <cstring>
#include <vector>

struct vfx {
    mf::VoiceChain chain{48000};
    mf::Params params;
    mf::Meters meters;
    std::vector<float> in = std::vector<float>(1024); // allocated here, never on the audio thread
};

extern "C" {

vfx *vfx_new(void) {
    auto *h = new vfx;
    auto &p = h->params;
    for (int id : {mf::ToneAdded, mf::EqAdded, mf::VcAdded, mf::WarmthAdded, mf::ExciterAdded,
                   mf::DoublerAdded, mf::EchoAdded, mf::ReverbAdded, mf::HumAdded, mf::PluginsAdded, mf::BreathOn})
        p.set(id, 0);
    p.set(mf::AutoLevelAdded, 1);
    p.set(mf::AutoLevelOn, 0);
    p.set(mf::AutoLevelTarget, -16);
    p.set(mf::AutoLevelMaxGain, 18);
    p.set(mf::AutoLevelSpeed, 1);
    p.set(mf::LimiterOn, 1);
    p.set(mf::LimiterCeiling, -1);
    p.set(mf::NoiseAdded, 1);
    p.set(mf::DeessAdded, 1);
    p.set(mf::DeessOn, 0);
    return h;
}

void vfx_free(vfx *h) { delete h; }

void vfx_set(vfx *h, int id, float value) {
    if (id >= 0 && id < mf::PARAM_COUNT) h->params.set(id, value);
}

float vfx_get(const vfx *h, int id) { return id >= 0 && id < mf::PARAM_COUNT ? h->params.get(id) : 0.0f; }

void vfx_process(vfx *h, const float *in, float *out, int n) {
#if defined(_M_X64) && !defined(__x86_64__)
    _mm_setcsr(_mm_getcsr() | 0x8040); // flush denormals to zero, as MicForge does on GCC/Clang
#endif
    const int block = int(h->in.size());
    for (int off = 0; off < n; off += block) {
        const int k = std::min(block, n - off);
        std::memcpy(h->in.data(), in + off, size_t(k) * sizeof(float));
        h->chain.process(h->in.data(), 1, out + off, k, h->params, h->meters);
    }
}

int vfx_gate_open(vfx *h) { return h->meters.gateOpen.exchange(0, std::memory_order_relaxed) > 0.5f ? 1 : 0; }

void vfx_reset(vfx *h) { h->chain.reset(); }

int vfx_param_id(const char *name) {
    for (int i = 0; i < mf::PARAM_COUNT; ++i)
        if (std::strcmp(mf::kParams[i].key, name) == 0) return i;
    return -1;
}

} // extern "C"
