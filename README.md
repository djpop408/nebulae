# Nebulae

Orbit or fly through ten procedurally generated nebulae and stellar structures in your browser. A C++ generator and Python baking pipeline create the volumes. WebGL2 and GLSL render the gas, dust, and stars in real time.

![Pillars of Creation, Crab Nebula, and Helix Nebula rendered in Nebulae](docs/nebulae.webp)

**[Open the live viewer](https://nebula-atlas.pages.dev/)** · [Download the offline viewer](https://github.com/djpop408/nebulae/releases/latest/download/Nebulae.zip) · [Releases](https://github.com/djpop408/nebulae/releases) · [Build from source](#build-and-edit)

Unzip the download and open `Pillars.html` in a modern browser with WebGL2 enabled. All ten scenes are embedded in the file. You can disconnect from the network after downloading it.

## Explore

Select a thumbnail in the upper left to switch scenes. During the 4.6-second morph, a 3D flow field carries gas from one shape into the next. Dragging or zooming skips to the new scene. With reduced motion enabled, scenes switch instantly. Drag to orbit, flick to spin, or double-click to zoom into a feature. Press **V** to fly through the volume and **H** to hide the controls.

| Key | Scene | Structure |
| --- | --- | --- |
| 1 | Pillars of Creation | Backlit columns of dense dust |
| 2 | Helix Nebula | Tilted rings with radial knots |
| 3 | Veil Nebula | Rippling shock fronts |
| 4 | Butterfly Nebula | Twin lobes divided by a dust belt |
| 5 | Lagoon Nebula | A luminous cavity behind a dark ridge |
| 6 | Horsehead Nebula | A hooked silhouette against red gas |
| 7 | Crab Nebula | Branching filaments around a bright core |
| 8 | Bubble Nebula | A thin shell surrounding an off-center star |
| 9 | Cat’s Eye Nebula | Interlocking shells and a faint halo |
| Previous from scene 1 | Wolf-Rayet 140 | Expanding dust shells around a binary star system |

These are artistic interpretations. Their geometry, colors, and motion are illustrative and unsuitable for astronomical measurements.

## Science studies

Select **Science** or press **I** to explore three case studies. On phones, tap the circled information icon. Choose **All studies** to switch objects. Escape closes the panel.

- **Pillars of Creation** — Compare conditions in the ionized tips with estimates of how quickly the pillars lose mass. [Mc Leod et al.](https://arxiv.org/abs/1504.03323)
- **Crab Nebula** — Compare the [IXPE polarization study](https://arxiv.org/abs/2207.05573) with [Webb’s infrared observations](https://science.nasa.gov/asset/webb/crab-nebula-nircam-and-miri-image/).
- **Wolf-Rayet 140** — Select a Webb filter to compare median proper motions and projected speeds along C1. The values and uncertainties come from [Lieb et al., section 4.1](https://arxiv.org/pdf/2502.02738#page=4).

The panel separates observed signals, inferred properties, and simulated visual features. Changing a filter in the study changes the reported measurements only. The renderer does not assign telescope data to individual voxels. Study text and values are included offline in `src/studies.js`. External sources require a connection.

## Controls

| Action | Mouse or touch | Keyboard |
| --- | --- | --- |
| Rotate the cube | Drag with one finger or the left mouse button. Flick to keep spinning briefly. | Arrow keys |
| Zoom from 55% to 600% | Scroll or double-click over a feature, or pinch | + and − |
| Pan | Shift-drag, right-drag or move two fingers together | |
| Freeze or resume gas motion | Wave button | M |
| Pause or resume orbit | Play button | Space |
| Hide controls and axes | Eye button, then tap the view to return | H, then H or Escape |
| Show or hide axes | Crosshair button | G |
| Reset zoom and pan | Click the zoom percentage | 0 |
| Return to the opening angle and pause | Use the reset arrow | R |
| Toggle fullscreen, where supported | Diagonal arrows | F |

On small screens the three-dot menu contains guides, reset, hide controls and fullscreen where supported.

### Gas motion

Gas drifts independently of the camera. Press Space to pause orbit and watch it from one angle. Press M or tap the wave button to freeze or resume the gas. Reduced motion starts both paused. The shader gently displaces gas and dust in object space on a 96-second loop. Stars stay in place. Movement is illustrative and does not model the physical evolution of these objects.

### Fly-through

Press V or tap the paper plane to travel through the center along the current viewing direction. The percentage shows progress along a fixed path. Drag to pause and look around, scroll or pinch to move along the path, and use Space or Play to resume. With reduced motion, the flight starts paused. Press V or Escape to restore your previous view.

Move the pointer or tap to reveal controls. Dragging or zooming pauses the orbit. GSAP smooths camera movement and flicks carry a short spin. Reduced-motion settings turn off both effects. Hold still for the higher-resolution pass. Zooming past the cube edges intentionally lets the volume fill the screen.

## Build and edit

From the repository root on macOS or Linux, use a C++17 compiler, Python 3.9 or newer and NumPy. Run these commands inside this folder to build with an isolated Python environment.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install numpy
.venv/bin/python bake.py --cache .bake
```

The build creates or replaces `Pillars.html`. Set the CXX environment variable to select a compiler. Once the first bake completes, a shader or interface edit needs only the assembly step.

```sh
.venv/bin/python bake.py --cache .bake --reuse
```

Run without --reuse after editing the geometry or lighting. The cache key uses only the resolution and seed. Try --size 160 for a smaller bake, or --seed 1701 for different cloud structure. Storage and memory scale with the cube of the size. The default is 224 with seed 462.

| File | What to edit |
| --- | --- |
| src/scenes.hpp | Geometry, emission, and dust shadows for the other nine volumes. |
| src/volume.cpp | The leftArm, mainArm and rightArm paths each store height, horizontal position, depth and radius. The field function adds eroded edges, wisps and surrounding gas. |
| bake.py | The illuminate function integrates dust opacity along the diagonal and across the central gap. Adjust crown and seam for the main sources, or the small warm knots for local accents. |
| src/volume.frag | The ray marcher clips each ray to the cube, samples a 3D texture, adds finer turbulence and integrates emission and absorption. Edit fire and diffuse for the palette. |
| src/display.frag | Bloom, tone response and dithering. |
| src/stars.vert and src/stars.frag | Star sizes, colors, approximate dust occlusion and diffraction spikes. |
| src/viewer.js | Camera, orbit period, star positions, projected axis guides, interaction and rendering quality. |
| src/previews/ | Numbered 96 × 96 WebP captures from the viewer in scene order. The bake embeds these in the offline file. |
| src/viewer.html | Page layout and control styling. Open the assembled HTML at the project root for the working viewer. |

For Pillars, the GPU receives a 224³ RGBA8 field with dust, gas, illumination and scattered light in separate channels, plus a repeating 96³ detail texture. The projection and star positions update with the camera. The lighting is baked, so the light sources remain fixed within the volume. At extreme zoom, fine texture comes partly from shader noise.

## Build for the web

Use the same Python environment and compiler as the offline build. From the repository root, run

```sh
.venv/bin/python bake.py --web --cache .bake
python3 -m http.server 8000 --directory dist
```

Open [localhost:8000](http://localhost:8000). The web build writes `dist/index.html`, `dist/_headers`, and compressed textures in `dist/volumes/`. Serve the entire directory over HTTP. The viewer decompresses the binary files itself.

A small 3D preview loads first. You can rotate and zoom while the full-resolution volume downloads. Switching scenes cancels the previous request. On faster connections the viewer also preloads the two neighboring previews. Volume filenames include content hashes. The browser can reuse downloaded volumes across visits with HTTP caching and Cache Storage. Private browsing, limited storage, or clearing site data can cause a fresh download.

## Tune the viewer in development

From this folder, run `npm ci` and `npm run dev`, then open the localhost URL in the terminal. The collapsed DialKit panel at the top right controls orbit period (seconds per turn), exposure, bloom, and rim scattering. Rim scattering controls how the warm dust edges respond to the viewing angle. Set it to 0 for the original response. Use its **Save** button to write the current values to `src/tuning.js`.

Open `Pillars.html` for the standalone viewer. To ship saved defaults, run the Python build again. With a cached volume, use `python3 bake.py --cache .bake --reuse`. The standalone file embeds the defaults and runs without the editor or an npm build. Keep the slider declarations in `src/tuning.js` in JSON syntax so the Python build can read them.

## Volume detail

Helix through Cat’s Eye use two filtered samples toward the light to estimate local shadowing and light from adjacent gas. The three extra texture levels add about 6.1 MiB of GPU memory for the active 224³ field. This is an artistic approximation using prelit RGB and extinction. Pillars retains its separate lighting model and Wolf-Rayet 140 keeps its regular shells.

With gas motion paused, once the camera settles, three passes with staggered sampling positions average encoded radiance and transmission in the same render target. Camera movement, scene changes and tuning edits discard that history. No extra texture files are required.

With gas motion enabled, the stationary view keeps a running average and updates at up to 15 frames per second after its first three passes. Freeze the gas and pause the camera to stop continuous rendering.


## Acknowledgments

[GSAP](https://gsap.com/) powers the camera easing and is bundled under its [standard license](https://gsap.com/standard-license/). [DialKit](https://dialkit.dev/) provides the development controls.

## Deployment

The [Pages workflow](.github/workflows/pages.yml) builds the web version when viewer sources change on `main`. Without credentials it only tests the build. To publish, set the GitHub Actions secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` for the target account. The token needs Cloudflare Pages edit access. Forks should point the workflow at their own project before enabling deployment.
