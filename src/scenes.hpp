// Local coordinates are centered on the volume. Emission per unit length and extinction.
struct Medium {
    float red, green, blue, dust;
};
static Medium radiance(Vec v, float dust = 0) { return {v.x, v.y, v.z, dust}; }

static Medium helix(Vec p, const Noise &n) {
    // Two tilted, scalloped annuli with radial knots trailing away from the star.
    float radius = sqrtf(sq(p.x) + sq(p.y) + sq(p.z) + 1e-6f);
    Vec ray = p * (1 / radius);
    Vec q = p + n.warp(p * 8, 4) * .018f;
    float a = atan2f(q.y, q.x);
    float z = q.z + .045f * sinf(2 * a + .5f);
    float r = hypotf(q.x, q.y) - .018f * cosf(3 * a) - .016f * sinf(5 * a);
    float band = r - .225f - .35f * z;
    float shell = gauss(band / .054f) * gauss(z / .122f);
    float rim = gauss((band - .014f) / .014f) * gauss(z / .092f);
    float outer = gauss((r + .33f * q.z - .362f) / .009f) * gauss((q.z - .04f) / .104f);
    float rays = expf(2.2f * n.fbm(ray * 26 + p * 4, 3) - .96f);
    float knots = expf(1.38f * n.fbm(q * 27, 3) - .48f);
    Vec gold = {1, .78f, .58f}, blue = {.14f, .21f, 1}, pink = {1, .022f, .39f};
    Vec light = gold * ((3.5f * rim + 1.2f * shell) * rays * knots) +
                blue * ((1.27f * shell + 1.04f * outer) * knots +
                        .32f * gauss(band / .125f) * gauss(z / .16f) * rays) +
                pink * (10 * gauss(radius / .052f) + .65f * gauss(radius / .128f));
    // The interior face catches the central light. Clumps trail away from it.
    Vec groove = ray * 12.f + p * 3.f;
    float flutes = n.fbm(groove, 4, .68f);
    float scallop = band + .021f * flutes + .016f * n.fbm(q * 17, 4);
    float barrel = gauss(z / .092f);
    float clots = expf(1.55f * flutes + .86f * n.fbm(q * 33, 3) - .52f);
    float mass = barrel * gauss(scallop / .023f) * clots;
    float wisps = barrel * gauss((scallop + .018f) / .009f) * rays;
    float arc = gauss((r + .36f * q.z - .31f + .021f * flutes) / .011f) * gauss((q.z - .072f) / .055f);
    light = light * .84f + gold * (4 * wisps + .32f * mass) +
            blue * (3.5f * arc * knots + 2.35f * shell + 1.2f * outer);
    return radiance(light, 33 * mass + 2 * arc * clots);
}

static Medium veil(Vec p, const Noise &noise) {
    // Corrugated shock fronts. Long folds run diagonally across the field.
    float u = .76f * p.x + .65f * p.y, v = .76f * p.y - .65f * p.x;
    float end = soft((.566f - abs(u)) * 7);
    Vec light = {};
    float dust = 0;
    for (int j = 0; j < 3; j++) {
        float t = u + j * 1.47f;
        float z = p.z - .105f * sinf(6 * t) - .09f * (j - 1);
        if (abs(z) > .22f)
            continue;
        Vec patch = {t * 3.8f, z * 10, 2.f + j};
        float y = .15f * (j - 1) + .089f * sinf(t * 8) + .052f * cosf(t * 13 + z * 6) +
                  .042f * sinf(33 * z + 8 * t) + .021f * sinf(66 * z - 14 * t) +
                  .031f * noise.fbm(patch, 5);
        float curl = noise.fbm({8 * t, 17 * z, 3.f + j}, 4, .68f);
        float d = v - y + .017f * curl;
        if (abs(d) > .065f)
            continue;
        float shape = gauss(z / .123f) * end * expf(1.21f * noise.fbm(patch * 1.48f, 4) - .4f);
        float folds = noise.fbm({t * 5, z * 31, 4.f + j}, 4, .64f);
        float strand = d - .033f - .014f * folds;
        float cloud = gauss(strand / .016f) * shape * expf(1.36f * folds - .4f);
        dust += 25 * cloud + 6 * gauss(d / .011f) * shape;
        float fringe2 = gauss((strand + .018f) / .004f);
        light = light + Vec{1, .39f, .22f} * (fringe2 * shape * 2.7f) +
                Vec{.14f, .24f, .85f} * (cloud * .75f);
        float thread = gauss(d / .0048f), fringe = gauss((d - .018f) / .005f);
        Vec cyan = {.03f, .76f, 1}, red = {1, .049f, .092f};
        float w = .5f + .5f * sinf(11 * t + 5 * z);
        light = light + (cyan * ((5 + 14 * w) * thread + .26f * gauss(d / .022f)) +
                         red * ((12 - 9 * w) * fringe + .15f * gauss((d - .02f) / .028f))) *
                            shape;
    }
    return radiance(light * 1.65f, dust);
}

static Medium butterfly(Vec p, const Noise &n) {
    // Two flared, hollow lobes with scalloped rims share an opaque equatorial belt.
    float u = .742f * p.x + .67f * p.y, v = .742f * p.y - .67f * p.x;
    Vec q = {u, v, p.z};
    Vec w = q + n.warp(q * 7, 4) * .014f;
    float h = abs(w.x), r = hypotf(w.y, w.z * 1.33f);
    float a = atan2f(w.z, w.y);
    float end = .516f + .066f * sin(3 * a + 3 * u) + .021f * cosf(a * 7);
    float taper = soft((end - h) * 9);
    float shell = .035f + .429f * h + .044f * sinf(10 * h) +
                  h * (.082f * sinf(a * 5 + u * 3) + .049f * cosf(9 * a - u * 4));
    float d = r - shell;
    float ropes = n.fbm(Vec{u * 5, w.y / (h + .11f) * 11, w.z / (h + .11f) * 11}, 4);
    float texture = taper * expf(1.51f * ropes + .74f * n.fbm(w * 18, 4) - .56f);
    float veil = gauss(d / .009f) + .25f * gauss((d + .053f) / .021f);
    float core = gauss(u / .15f) * gauss(r / .097f);
    float belt = gauss((w.x + .014f * sinf(a * 3)) / .016f) * gauss((r - .065f) / .048f);
    Vec blue = {.027f, .84f, 1}, peach = {1, .49f, .33f}, ice = {.59f, .54f, 1};
    Vec light = (blue * (4.5f * veil + .26f * gauss(r / (shell + .02f))) +
                 peach * (12.3f * gauss((d - .009f) / .009f) * soft((w.y * u + .019f) * 22) *
                          gauss((h - .21f) / .15f))) *
                    texture +
                ice * (5.8f * core + 1.2f * gauss(d / .034f) * texture);
    // A broken outer wall and a second fluted shell enclose each lobe.
    float vein = n.fbm({3 * u, cosf(a) * 7, sinf(a) * 7}, 4, .64f);
    float seam = d - .028f * vein + .012f * n.fbm(w * 23, 3);
    float clots = expf(1.47f * n.fbm(w * 13, 4, .65f) + .73f * ropes - .55f);
    float wall = gauss(seam / .019f) * clots * taper;
    float lace = gauss((seam + .022f) / .006f) * taper;
    float ribs = gauss((seam + .064f + .016f * vein) / .008f) * texture;
    float spine = gauss((u + .024f * vein) / .038f) * gauss((r - .121f) / .039f) * clots;
    light = light * 1.02f + blue * (9 * lace * clots + 4 * ribs) +
            peach * (11 * lace * soft(.35f + vein) + 3.2f * spine) + ice * (.8f * wall + 2.1f * core);
    return radiance(light, belt * 64 + wall * 31 + spine * 21 + core * 1.6f);
}

static Medium lagoon(Vec p, const Noise &n) {
    // Open cavity, blue interior, copper curtains and an obscuring foreground ridge.
    Vec q = p + n.warp(p * 3.7f, 5) * .085f;
    Vec f = q + n.warp(q * 14, 4) * .021f;
    float r = sqrtf(sq(f.x - .06f) + sq(f.y + .05f) + sq(f.z - .05f));
    float noise = expf(1.14f * n.fbm(f * 12, 5, .64f) - .37f);
    float wall = f.z - .22f + 1.9f * (sq(f.x - .045f) + .72f * sq(f.y + .04f));
    float veil = gauss(wall / .047f) * noise;
    float lane = f.y + .18f + .07f * sinf(12 * f.x) - .27f * f.x;
    float ridge = gauss(lane / .052f) * gauss((f.z + .155f) / .11f);
    float dust = 54 * ridge * noise + 13 * veil * soft((r - .28f) * 11);
    float central = gauss((p.x - .066f) / .096f) * gauss((p.y + .04f) / .086f) * gauss(p.z / .115f);
    Vec amber = {1, .092f, .026f}, sapphire = {.087f, .24f, 1}, glow = {1, .86f, .73f};
    float cool = soft((f.x + .23f) * 3.6f);
    Vec light =
        amber * ((1.28f - .87f * cool) * veil + 3 * ridge * gauss((lane - .04f) / .022f) * noise) +
        sapphire * (1.65f * cool * gauss(r / .305f) * noise) +
        glow * (3.3f * central + 1.32f * gauss(r / .14f) * noise + .89f * veil * gauss(wall / .012f));
    // Streaks and knots that follow the opening in the cavity.
    float fan = (f.x - .058f) / (.31f + .39f * f.y);
    float stream = n.fbm({fan * 4, f.y * 2, f.z * 5}, 4);
    float edge = gauss((abs(fan) - .77f + .16f * stream) / .12f) * gauss((f.z + .045f) / .12f);
    float filaments = expf(1.48f * stream - .7f) * gauss(f.z / .173f) * gauss((f.y - .08f) / .31f);
    float knots = gauss((f.x + .24f) / .17f) * gauss((f.y + .066f) / .053f) * gauss(f.z / .095f);
    light = light + Vec{1, .46f, .16f} * (edge * 1.13f * noise + 3.4f * knots * noise * noise) +
            Vec{.2f, .38f, 1} * (.58f * filaments * gauss(fan / .76f));
    // Dust ridges project into the cavity at staggered depths.
    float gully = lane + .021f * n.fbm(f * 18, 4);
    float bed = gauss((f.z + .16f) / .086f);
    float bristle = expf(1.43f * n.fbm({f.x * 18, f.y * 9, f.z * 22}, 4, .63f) - .48f);
    float front = bed * gauss(gully / .057f) * bristle;
    float face = abs(fan) - .77f + .16f * stream + .052f * n.fbm(f * 17, 4);
    float side = gauss((face - .074f) / .107f) * gauss((f.z + .061f) / .113f) * bristle;
    float lip = gauss((gully - .061f) / .012f) * bed + gauss(face / .029f) * gauss((f.z + .06f) / .086f);
    float arch = gauss((wall - .048f) / .035f) * noise;
    light = light * .87f + Vec{1, .28f, .1f} * (lip * 9 * noise + .7f * arch) +
            sapphire * (.34f * filaments * gauss(fan / .62f));
    // Embedded knots and a broken, lit contour along the foreground rift.
    float sparks =
        gauss((f.x + .20f) / .094f) * gauss((f.y + .125f) / .046f) * gauss((f.z + .20f) / .062f);
    float crest = gauss((gully - .083f) / .011f) * gauss((f.z + .20f) / .056f);
    float drape = gauss((face + .064f) / .021f) * gauss((f.z + .10f) / .08f);
    light = light + Vec{1, .36f, .121f} * ((crest * 18 + drape * 13) * noise + sparks * 16 * bristle);
    return radiance(light, dust + front * 40 + side * 32 + arch * 19);
}

static float length3(Vec v) { return sqrtf(sq(v.x) + sq(v.y) + sq(v.z)); }

static Medium horsehead(Vec p, const Noise &n) {
    // A hooked promontory rises from the dark bank in front of a red curtain.
    Vec q = p + n.warp(p * 5, 5) * .045f;
    q = q + n.warp(q * 19, 3) * .012f;
    float x = q.x, y = q.y, z = q.z;
    float neck = hypotf(x - .054f + .065f * sinf(y * 9), z * 1.12f + .035f * sinf(13 * y)) - .112f -
                 .1f * soft(-y * 4) - .043f * gauss((y - .17f) / .09f);
    neck = max(neck, y - .24f + 2 * sq(x) + 2 * sq(z));
    float crown = length3({x + .037f, 1.28f * (y - .184f), z * 1.24f}) - .161f;
    float nose = length3({.55f * (x + .151f), y - .132f - .46f * (x + .151f), z * 1.06f}) - .086f;
    float bank = y + .316f - .06f * sinf(x * 9) + 1.4f * sq(z + .06f);
    float d = min({neck, crown, nose, bank});
    float threads = n.fbm({x * 17, y * 7, z * 19}, 5, .64f);
    d += .018f * threads;
    float clots = expf(1.5f * threads + .9f * n.fbm(q * 26, 3) - .4f);
    float dust = soft((.029f - d) * 17) * clots;
    float ridge = gauss((d - .022f) / .013f);
    float veil = gauss((z - .261f + .087f * sinf(7 * x + 2 * y)) / .125f);
    float plumes = expf(1.32f * n.fbm({x * 9, y * 2, z * 7}, 5) - .25f);
    Vec light = Vec{1, .046f, .081f} * (1.47f * veil * plumes * gauss(hypotf(x, y) / .425f)) +
                Vec{1, .52f, .21f} * ((ridge * 6 + 1.4f * gauss((d - .055f) / .042f)) * clots) +
                Vec{.19f, .36f, 1} * (.48f * gauss(d / .08f) * plumes);
    return radiance(light, 57 * dust);
}

// Distance to three-way cell junctions gives a branching network of ropes.
static float web(Vec p, const Noise &n) {
    int x = floorf(p.x), y = floorf(p.y), z = floorf(p.z);
    float a = 10, b = 10, c = 10;
    for (int i = x - 1; i <= x + 1; i++)
        for (int j = y - 1; j <= y + 1; j++)
            for (int k = z - 1; k <= z + 1; k++) {
                int id = n.perm[(i & 255) + n.perm[(j & 255) + n.perm[k & 255]]];
                Vec v = Vec{i + .5f - p.x, j + .5f - p.y, k + .5f - p.z} + n.grad[id] * .39f;
                float d = sq(v.x) + sq(v.y) + sq(v.z);
                if (d < a) {
                    c = b;
                    b = a;
                    a = d;
                } else if (d < b) {
                    c = b;
                    b = d;
                } else
                    c = min(c, d);
            }
    return sqrtf(c) - sqrtf(a);
}

static Medium crab(Vec p, const Noise &n) {
    Vec v = {.82f * p.x - .57f * p.y, .57f * p.x + .82f * p.y, p.z};
    if (length3(v) > .54f)
        return {};
    Vec q = v + n.warp(v * 5, 4) * .032f;
    float r = length3({q.x, q.y * 1.35f, q.z * 1.52f});
    float mantle = gauss((r - .332f) / .082f);
    float strand = web({q.x * 4, q.y * 6, q.z * 6}, n);
    float knots = expf(1.36f * n.fbm(q * 22, 4) - .31f);
    float cable = gauss(strand / .052f) * mantle * knots;
    float hair = gauss(web(q * 17, n) / .099f) * mantle;
    float gas = gauss(r / .22f) * expf(n.fbm(q * 10, 4));
    float curl = hypotf(v.x, v.z + .48f * v.y) + .015f * n.fbm(v * 12, 3);
    float arcs = gauss((v.y - .39f * v.z) / .031f) * gauss(curl / .133f) * sq(sinf(73 * curl));
    Vec light =
        Vec{1, .166f, .025f} * (36 * cable + 1.4f * hair * knots) +
        Vec{.06f, .82f, .91f} * (1.9f * gauss((strand - .086f) / .036f) * mantle * knots + 1.02f * gas) +
        Vec{.22f, .36f, 1} * (1.49f * gas + 10 * arcs);
    return radiance(light, 11 * cable + 1.5f * hair);
}

static Medium bubble(Vec p, const Noise &n) {
    float r = length3(p);
    Vec q = p + n.warp(p * 6, 5) * .04f;
    float d = r - .303f + .005f * n.fbm(p * 9, 4);
    float skin = gauss(d / .0058f);
    float wave = q.y - .48f * q.x + .075f * sinf(q.z * 11 + q.x * 6);
    float bank = abs(wave) - .32f + .042f * n.fbm(q * 13, 4);
    float clots = expf(1.63f * n.fbm(q * 14, 5) - .5f);
    float cloud = gauss(bank / .078f) * gauss((q.z + .08f) / .21f) * clots * soft((d + .029f) * 19);
    float rim =
        gauss((bank + .059f) / .014f) * gauss((q.z + .067f) / .19f) * clots * soft((d + .032f) * 22);
    float glow = gauss(length3(p + Vec{.116f, -.089f, 0}) / .061f);
    float ripples = expf(.88f * n.fbm(q * 13, 4));
    Vec light =
        Vec{.048f, .54f, 1} * ((8 * skin + .46f * gauss(d / .03f)) * ripples + .113f * soft(-d * 9)) +
        Vec{1, .36f, .052f} * (4 * cloud + 16 * rim) + Vec{.6f, .77f, 1} * (6 * glow + skin * 2.2f);
    return radiance(light, 27 * cloud + .35f * skin);
}

// Interlocked elongated shells, an inner spindle and faint concentric ejecta.
static Medium catsEye(Vec p, const Noise &n) {
    float r = length3(p);
    if (r > .48f)
        return {};
    Vec q = p + n.warp(p * 11, 4) * .007f;
    Vec v = {.79f * q.x + .61f * q.y, .79f * q.y - .61f * q.x, q.z};
    float a = atan2f(v.z, v.y);
    float radius = hypotf(v.y, 1.16f * v.z);
    float body = hypotf(.52f * v.x, radius) - .115f;
    float grooves = n.fbm({v.x * 6, cosf(a) * 9, sinf(a) * 9}, 4);
    float skin = gauss((body + .008f * grooves) / .009f);
    float belt = gauss(v.x / .025f) * gauss((radius - .139f) / .014f);
    float ropes = 0, caps = 0;
    for (float sign : {-1.f, 1.f}) {
        float x = v.x - sign * .121f;
        float y = v.y - sign * .046f;
        float u = .84f * x + .54f * y, b = .84f * y - .54f * x;
        float d = length3({.54f * u, b, v.z + sign * .06f}) - .112f;
        ropes += gauss(d / .006f);
        caps += gauss((d - .022f) / .011f) * soft((sign * v.x - .17f) * 15);
    }
    float detail = expf(1.05f * n.fbm(q * 24, 4) - .24f);
    float ripple = (r + .002f * grooves) / .028f;
    float halo = gauss((ripple - roundf(ripple)) / .146f) * gauss((r - .345f) / .093f);
    Vec light = Vec{.02f, 1, .61f} * ((6 * skin + .32f * gauss(body / .07f)) * detail) +
                Vec{1, .091f, .032f} * ((10 * caps + 14 * belt) * detail) +
                Vec{.31f, .15f, 1} * (.24f * halo + 1.1f * gauss(body / .028f)) +
                Vec{.53f, .77f, 1} * (3.6f * ropes * detail + 5 * gauss(r / .052f));
    return radiance(light, (19 * skin + 9 * ropes + 14 * belt) * detail);
}

// Successive wind collisions produce expanding open, corrugated dust shells.
static Medium wolfRayet(Vec p, const Noise &n) {
    Vec q = p + Vec{.048f, -.048f, 0};
    float r = length3(q);
    if (r > .542f)
        return {};
    Vec dir = q * (1.f / (r + .0001f));
    float axis = .71f * dir.x - .54f * dir.y + .45f * dir.z;
    float flare = soft((axis + .25f) * 5.8f);
    float angle = atan2f(.606f * q.x + .796f * q.y, q.z);
    float grain = n.fbm(dir * 9 + q * 5, 4);
    float phase = r * (1 - .156f * axis + .027f * cosf(3 * angle) * sq(1 - axis * axis) + .012f * grain);
    float period = .044f;
    float age = (phase - .068f) / period;
    float delta = (age - roundf(age)) * period;
    float power = flare * soft(age + 1) * soft((.443f - phase) * 13) * expf(-phase * 5 + .55f * grain);
    float shell = gauss(delta / (.0031f + .002f * r));
    float cusp = gauss((axis + .075f) / .085f);
    float lace = expf(.68f * n.fbm(p * 27, 3));
    Vec light = Vec{1, .29f, .042f} * (power * lace * (4 * shell + .13f * gauss(delta / .014f))) +
                Vec{1, .64f, .27f} * (power * shell * (28 * cusp + .72f)) +
                Vec{.92f, .79f, 1} * (19 * gauss(r / .025f) + 1.6f * gauss(r / .07f));
    return radiance(light, power * shell * 2);
}

// Integrate extinction toward the illuminator. Input density stays immutable
// while workers shade the volume, including the faint gas behind dense knots.
static void illuminateScene(vector<Medium> &data, int size, int scene) {
    const int plane = size * size;
    const Vec source[] = {
        {0, 0, 0}, {.55f, -.72f, -.44f}, {0, 0, 0}, {.066f, -.04f, 0}, {-.35f, .67f, .12f},
        {},        {-.116f, .089f, 0},   {},        {-.048f, .048f, 0}};
    const Vec edgeColor[] = {{.46f, .31f, 1},  {.26f, .42f, 1}, {.43f, .73f, 1},
                             {1, .28f, .116f}, {1, .43f, .14f}, {1, .23f, .048f},
                             {1, .52f, .19f},  {.1f, 1, .8f},   {1, .32f, .056f}};
    vector<float> density(data.size());
    for (size_t i = 0; i < data.size(); i++)
        density[i] = data[i].dust;
    auto sample = [&](Vec p) {
        int x = int(p.x), y = int(p.y), z = int(p.z);
        if (x < 0 || y < 0 || z < 0 || x >= size - 1 || y >= size - 1 || z >= size - 1)
            return 0.f;
        const float *base = &density[x + y * size + z * plane];
        auto row = [&](int offset) { return lerp1(base[offset], base[offset + 1], p.x - x); };
        return lerp1(lerp1(row(0), row(size), p.y - y), lerp1(row(plane), row(plane + size), p.y - y),
                     p.z - z);
    };
    atomic<int> next{0};
    vector<thread> workers;
    const Vec star = (source[scene] + Vec{.5f, .5f, .5f}) * size + Vec{-.5f, -.5f, -.5f};
    for (int threadId = 0; threadId < 8; threadId++)
        workers.emplace_back([&] {
            for (int k; (k = next++) < size;)
                for (int j = 0; j < size; j++)
                    for (int i = 0; i < size; i++) {
                        auto &cell = data[k * plane + j * size + i];
                        if (cell.red + cell.green + cell.blue + cell.dust < .002f)
                            continue;
                        Vec p = {float(i), float(j), float(k)};
                        Vec dir = star + p * (-1);
                        float length = sqrtf(sq(dir.x) + sq(dir.y) + sq(dir.z) + 1e-6f);
                        dir = dir * (1 / length);
                        float tau = 0;
                        for (float t = 0, step = 1; t < length && tau < 8;
                             step = min(4.f, step * 1.12f)) {
                            float ds = min(step, length - t);
                            tau += sample(p + dir * (t + .5f * ds)) * ds / size;
                            t += ds;
                        }
                        float direct = expf(-tau);
                        float fill = .12f + .22f * expf(-tau * .34f) + .78f * direct;
                        const float rimStrength[] = {.22f, .072f, .48f, .44f, .73f,
                                                     .21f, .38f,  .39f, .12f};
                        float rim = rimStrength[scene] * cell.dust * expf(-tau * 2.9f);
                        if (scene == 0)
                            rim *= soft((length / size - .165f) * 22);
                        if (scene == 1)
                            fill = .54f + direct * .64f;
                        if (scene == 3)
                            fill = .26f + .28f * expf(-tau * .52f) + .76f * direct;
                        if (scene == 2)
                            fill = .40f + .42f * expf(-tau * .32f) + direct * .72f;
                        if (scene == 2)
                            rim *= soft((length / size - .081f) * 9);
                        Vec emission = {cell.red, cell.green, cell.blue};
                        cell = radiance(emission * fill + edgeColor[scene] * rim, cell.dust);
                    }
        });
    for (auto &thread : workers)
        thread.join();
}

static int generateScenes(int size, const Noise &noise, const char *directory) {
    using Generator = Medium (*)(Vec, const Noise &);
    Generator fields[] = {helix, veil, butterfly, lagoon, horsehead, crab, bubble, catsEye, wolfRayet};
    for (int scene = 0; scene < int(sizeof(fields) / sizeof(fields[0])); scene++) {
        if (getenv("BAKE_SCENE") && atoi(getenv("BAKE_SCENE")) != scene + 1)
            continue;
        vector<Medium> data(size_t(size) * size * size);
        atomic<int> next{0};
        vector<thread> workers;
        for (int t = 0; t < 8; t++)
            workers.emplace_back([&] {
                for (int k; (k = next++) < size;)
                    for (int j = 0; j < size; j++)
                        for (int i = 0; i < size; i++) {
                            Vec p = {(i + .5f) / size - .5f, (j + .5f) / size - .5f,
                                     (k + .5f) / size - .5f};
                            auto m = fields[scene](p, noise);
                            float fade = soft((.5f - max({abs(p.x), abs(p.y), abs(p.z)})) * 14);
                            data[(k * size + j) * size + i] = {m.red * fade, m.green * fade,
                                                               m.blue * fade, m.dust * fade};
                        }
            });
        for (auto &worker : workers)
            worker.join();
        illuminateScene(data, size, scene);
        auto path = string(directory) + "/scene" + to_string(scene + 1);
        FILE *out = fopen(path.c_str(), "wb");
        if (!out || fwrite(data.data(), sizeof(Medium), data.size(), out) != data.size())
            return 5;
        fclose(out);
    }
    return 0;
}
