// mf::rnnoise for Beacon: RNNoise is built in (../rnnoise), so nothing is loaded at run time.
// Same behaviour as MicForge's src/optional/rnnoise_api.cpp, without the library loading.
#include "optional/rnnoise_api.h"

#include "rnnoise.h"

#include <cmath>
#include <cstdlib>
#include <mutex>
#include <vector>

namespace mf::rnnoise {

bool available() { return true; }
const std::string &error() { static const std::string none; return none; }
DenoiseState *create() { return rnnoise_create(nullptr); }
void destroy(DenoiseState *st) { if (st) rnnoise_destroy(st); }
float processFrame(DenoiseState *st, float *out, const float *in) { return rnnoise_process_frame(st, out, in); }

// Copied from MicForge's loader: measures how far RNNoise's output lags its input.
int latencySamples() {
    static int lat = -1;
    static std::once_flag once;
    std::call_once(once, [] {
        lat = kFrameSize;
        // 1 s of a vowel-like sound (pulses at a gliding 110-150 Hz through two resonances), which RNNoise keeps.
        const int n = 48000;
        std::vector<float> x(static_cast<size_t>(n)), y(static_cast<size_t>(n));
        double ph = 0, z1[2] = {0, 0}, z2[2] = {0, 0};
        auto reson = [](double in, double *z, double f, double r) { const double c = 2 * r * std::cos(2 * M_PI * f / 48000);
                                                                    const double o = in + c * z[0] - r * r * z[1]; z[1] = z[0]; z[0] = o; return o; };
        for (int i = 0; i < n; ++i) {
            ph += (130 + 20 * std::sin(2 * M_PI * 0.9 * i / 48000.0)) / 48000;
            double pulse = 0; if (ph >= 1) { ph -= 1; pulse = 1; }
            x[size_t(i)] = float(3000 * (reson(pulse, z1, 700, 0.97) + 0.6 * reson(pulse, z2, 1200, 0.97)));
        }
        DenoiseState *st = create();
        for (int i = 0; i + kFrameSize <= n; i += kFrameSize) processFrame(st, &y[size_t(i)], &x[size_t(i)]);
        destroy(st);
        double best = -1; int bestLag = kFrameSize;
        for (int d = 0; d <= 3 * kFrameSize; ++d) {
            double c = 0, a = 0, b = 0;
            for (int i = 12000; i + d < n; i += 2) { c += double(x[size_t(i)]) * y[size_t(i + d)]; a += double(x[size_t(i)]) * x[size_t(i)]; b += double(y[size_t(i + d)]) * y[size_t(i + d)]; }
            const double r = c / std::sqrt(a * b + 1e-20);
            if (r > best) { best = r; bestLag = d; }
        }
        if (best > 0.5) lat = std::abs(bestLag - 960) <= 8 ? 960 : std::abs(bestLag - 480) <= 8 ? 480 : bestLag;
    });
    return lat;
}

} // namespace mf::rnnoise
