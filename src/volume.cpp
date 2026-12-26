// Build a density field in the cube [-1/2,1/2]^3, x contiguous.
// The pillars grow along the YZ diagonal. h is height, d the transverse depth.
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <random>
#include <thread>
#include <string>
#include <vector>
using namespace std;
static inline float sq(float x) { return x * x; }
static inline float sat(float x) { return clamp(x, 0.f, 1.f); }
static inline float soft(float x) {
    x = sat(x);
    return x * x * (3 - 2 * x);
}
static inline float lerp1(float a, float b, float t) { return a + t * (b - a); }
static inline float gauss(float x) { return expf(-x * x); }

struct Vec {
    float x, y, z;
    Vec operator*(float t) const { return {x * t, y * t, z * t}; }
    Vec operator+(Vec b) const { return {x + b.x, y + b.y, z + b.z}; }
};
// Periodic gradient noise. The same function produces a tile for the GPU.
struct Noise {
    int perm[512];
    Vec grad[256];
    explicit Noise(unsigned seed) {
        mt19937 gen(seed);
        for (int i = 0; i < 256; i++) {
            perm[i] = i;
            float z = 2.f * float(gen()) / 4294967296.f - 1,
                  a = 6.2831853f * float(gen()) / 4294967296.f;
            float r = sqrtf(max(0.f, 1 - z * z));
            grad[i] = {r * cosf(a), r * sinf(a), z};
        }
        for (int i = 255; i > 0; --i)
            swap(perm[i], perm[gen() % (i + 1)]);
        copy(perm, perm + 256, perm + 256);
    }
    float operator()(Vec p, int mask = 255) const {
        int i = floorf(p.x), j = floorf(p.y), k = floorf(p.z);
        float x = p.x - i, y = p.y - j, z = p.z - k, u = soft(x), v = soft(y), w = soft(z);
        int a = perm[i & mask], b = perm[(i + 1) & mask], Y = j & mask, J = (j + 1) & mask;
        int l = perm[a + Y], m = perm[b + Y], n = perm[a + J], o = perm[b + J];
        auto dot = [&](int c, int K, float X, float Y, float Z) {
            Vec g = grad[perm[c + K]];
            return X * g.x + Y * g.y + Z * g.z;
        };
        auto plane = [&](int K, float Z) {
            return lerp1(lerp1(dot(l, K, x, y, Z), dot(m, K, x - 1, y, Z), u),
                         lerp1(dot(n, K, x, y - 1, Z), dot(o, K, x - 1, y - 1, Z), u), v);
        };
        return 2.4f * lerp1(plane(k & mask, z), plane((k + 1) & mask, z - 1), w);
    }
    float fbm(Vec p, int levels, float gain = .55f) const {
        float sum = 0, weight = 1;
        for (int j = 0; j < levels; ++j) {
            sum += weight * (*this)(p);
            p = Vec{p.z, p.x, p.y} * 2.07f + Vec{4.3f, 11.7f, -9.2f};
            weight *= gain;
        }
        return sum;
    }
    Vec warp(Vec p, int levels) const {
        return {fbm(p, levels), fbm(p + Vec{23, 14, 51}, levels), fbm(p + Vec{1, 28, 12}, levels)};
    }
};
struct Knot {
    float h, x, d, r;
};
// Irregular spines and the shorter offshoot beside the central column.
constexpr Knot leftArm[] = {
    {-.79, -.19, .015, .16},   {-.45, -.239, .026, .094}, {-.29, -.273, .082, .071},
    {-.17, -.268, .10, .062},  {-.06, -.24, .109, .066},  {.018, -.221, .086, .061},
    {.075, -.244, .083, .061}, {.16, -.276, .081, .068},  {.20, -.283, .073, .084}};
constexpr Knot mainArm[] = {
    {-.79, .052, -.03, .19},   {-.49, .02, -.036, .109},  {-.34, -.01, -.018, .077},
    {-.17, -.012, .002, .082}, {-.04, -.008, .022, .090}, {.085, .004, .038, .095},
    {.15, -.007, .042, .093},  {.208, -.019, .034, .064}, {.255, -.018, .038, .073},
    {.30, -.008, .04, .072},   {.338, -.003, .028, .083}};
constexpr Knot side[] = {{-.16, -.02, .016, .06}, {.035, -.070, .035, .052}, {.132, -.082, .045, .055}};
constexpr Knot rightArm[] = {{-.8, .27, .02, .13},       {-.49, .273, -.038, .083},
                             {-.365, .254, -.028, .067}, {-.22, .283, -.04, .068},
                             {-.14, .289, -.016, .061},  {-.078, .26, -.017, .056},
                             {.008, .264, -.008, .052},  {.074, .25, -.018, .068}};
constexpr Knot bridge[] = {
    {-.73, -.12, .005, .185}, {-.45, -.105, .023, .105}, {-.37, -.127, .037, .059}};
template <size_t N> float dist(const Knot (&path)[N], Vec p) {
    int i = 1;
    while (i < int(N) - 1 && p.y > path[i].h)
        ++i;
    Knot a = path[i - 1], b = path[i];
    float t = sat((p.y - a.h) / (b.h - a.h));
    float r = lerp1(a.r, b.r, soft(t));
    return sqrtf(sq(p.x - lerp1(a.x, b.x, t)) + sq(p.z - lerp1(a.d, b.d, t)) +
                 sq(p.y - lerp1(a.h, b.h, t))) -
           r;
}
struct Voxel {
    float dust, gas;
};
Voxel field(Vec p, const Noise &noise) {
    Vec q = p + noise.warp(p * 5.8f, 4) * .026f;
    Vec f = q + noise.warp(q * 18.f, 4) * .012f;
    float sd =
        min({dist(leftArm, f), dist(mainArm, f), dist(side, f), dist(rightArm, f), dist(bridge, f)});
    float dust = 0;
    if (sd < .13f) {
        // Eroded edges, clotted cores and an extended translucent envelope.
        float n = noise.fbm(f * 27.f, 4, .66f);
        float ridge = abs(noise.fbm(f * 17.f + Vec{0, 44, 10}, 4, .69f));
        float s = sd - .016f * n + .012f * (ridge - .44f) + .019f;
        float clump = expf(1.08f * n - .74f * ridge + .71f * noise.fbm(q * 11.f, 4));
        dust = (1.6f * soft(.34f - s * 28) + .056f * soft(.64f - s * 20) + .003f * soft(.69f - s * 10)) *
               clump;
        dust = min(4.f, dust);
    }
    // Broad ionized banks behind and around the dust, broken up by turbulence.
    Vec g = p + noise.warp(p * 3.8f + Vec{4, 2, 6}, 4) * .108f;
    float env =
        gauss((g.z + .205f + .14f * g.x) / .144f) * gauss((g.y - .17f) / .379f) *
            gauss((g.x + .06f) / .52f) +
        .56f * gauss((g.z - .10f) / .119f) * gauss((g.y - .337f) / .255f) * gauss((g.x + .1f) / .44f) +
        .29f * gauss((g.z - .22f) / .14f) * gauss((g.y - .183f) / .287f) * gauss((g.x + .22f) / .246f);
    float n = noise.fbm(g * 8.2f, 5, .62f) + .48f * noise.fbm(p * 18.f, 4, .67f);
    float gas = env * expf(1.65f * n - .74f) * (.23f + .77f * soft((sd + .025f) * 13));
    float edge = max({abs(p.x), abs((p.y + p.z) * .70710678f), abs((p.y - p.z) * .70710678f)});
    return {dust, min(gas, 8.f) * soft((.506f - edge) * 17)};
}
#include "scenes.hpp"
int main(int argc, char **argv) {
    if (argc != 5 && argc != 4)
        return 1;
    int N = atoi(argv[1]);
    if (N < 96 || N > 384)
        return 1;
    Noise noise(atoi(argv[2]));
    if (argc == 4) return generateScenes(N,noise,argv[3]);
    vector<Voxel> vox(size_t(N) * N * N);
    atomic<int> next{0};
    vector<thread> workers;
    for (unsigned i = 0; i < clamp(thread::hardware_concurrency(), 2u, 10u); i++)
        workers.emplace_back([&] {
            for (int k; (k = next++) < N;)
                for (int j = 0; j < N; j++) {
                    float y = (j + .5f) / N - .5f, z = (k + .5f) / N - .5f;
                    for (int i = 0; i < N; i++)
                        vox[(k * N + j) * N + i] = field(
                            {(i + .5f) / N - .5f, (y + z) * .70710678f, (y - z) * .70710678f}, noise);
                }
        });
    for (auto &t : workers)
        t.join();
    FILE *out = fopen(argv[3], "wb");
    if (!out)
        return 2;
    if (fwrite(vox.data(), sizeof(Voxel), vox.size(), out) != vox.size())
        return 3;
    fclose(out);
    out = fopen(argv[4], "wb");
    if (!out)
        return 4;
    constexpr int T = 96;
    for (int k = 0; k < T; k++)
        for (int j = 0; j < T; j++)
            for (int i = 0; i < T; i++) {
                Vec p = {float(i) / T, float(j) / T, float(k) / T};
                for (int c = 0; c < 4; c++) {
                    Vec v = p * 8.f + Vec{2.16f * c, 3.88f * c, 5.1f * c};
                    float a = noise(v, 7) + .65f * noise(v * 2.f, 15) + .42f * noise(v * 4.f, 31);
                    fputc(int(255 * sat(.5f + .30f * a)), out);
                }
            }
    return fclose(out);
}
