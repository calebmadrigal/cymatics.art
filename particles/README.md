# Cymatics.art/Particles

A separate particle version of [Cymatics.art](https://cymatics.art), with the same FuzzyGraph-style interface and single-file build pipeline. Cells on a square or hexagonal lattice store displacement and velocity. Sine sources add forces; configurable convolution kernels couple neighboring cells. The canonical app/share URL is `https://cymatics.art/particles/`.

## Build and run

```sh
cd /Users/caleb/Repos/cymatics.art/particles
npm ci
npm run build
npm run serve
```

Open `http://localhost:8000`. `dist/index.html` and `dist/Cymatics.art.Particles.html` are self-contained and also open directly from disk, offline. `npm run dev` starts Parcel on port 1234. In the existing parent checkout the app can reuse the already installed parent dependencies; a standalone copy uses its own `npm ci` and lockfile.

The project uses the same Parcel, Tailwind, plain JavaScript, nanostores, WebGL 2, PNG metadata and Mediabunny video pipeline as the parent. Runtime scripts, styles, colormaps, kernels and icons are embedded in the HTML. WebGL 2 and `EXT_color_buffer_float` are required. No server is required after building. `wrangler.jsonc` serves this app's `dist` as static assets if it is deployed separately; for hosting beneath the original site, copy the particle build into that site's `dist/particles/` after building both apps.

## Simulation

Each cell stores `(u, v)`, displacement and velocity. For a wave rule, one step computes a normalized kernel convolution `L(u)` and source force `F`, then uses:

```text
v_next = (v + 0.8 * (coupling * L(u) + 0.12 * F)) * (1 - damping) * (1 - edge_loss)
u_next = u + 0.8 * v_next
```

The source force is `amplitude * sin(frequency * phase * phase_multiplier + phase_offset)`, with unwrapped phase `2*pi*source_step/phase_steps`. Live Speed changes how many cellular steps occur per wall-clock second. It does not change the fixed numerical time step. A source's radius spreads force over a circular Gaussian footprint in cell units, or 0 selects a single nearest cell. The cells' existing displacement and velocity are never replaced by a source. Frequency controls cycles per global phase cycle for multiplier 1; multiplier 0 yields a constant force selected by the offset.

Presets: Circular ripples (default), Soft Gaussian waves, Cardinal waves, Diagonal waves, Horizontal waves, Vertical waves, Gaussian diffusion, Mexican hat waves, and Custom. Gaussian diffusion is first order, with zero velocity and `u_next = (u + 0.4*coupling*L(u) + 0.08*F) * (1-edge_loss)`. Other presets are second order. Preset centers balance their neighbors so constant fields remain constant away from absorbing edges. Kernels are normalized by the sum of the absolute non-center weights. Custom coefficients, including the center, participate in the convolution.

Kernel width and height range independently from 1 to 15; 3x3, 5x5, 4x4 and 9x3 are supported. Custom shows an Edit kernel values button. Both shapes use a modal draft editor: Apply saves and restarts; Cancel discards edits. Square entries form a rectangular matrix, while hexagonal entries use hexagon tiles in staggered rows, with the center outlined. In square kernels the outlined origin is at `floor(width/2), floor(height/2)`. Top rows correspond to positive Y. Even square dimensions have an asymmetric footprint. Cell Shape defaults to Square. Hexagon uses pointy-top cells on a staggered-row lattice with six equally spaced neighbors. Kernel radius is 0–7 rings; the number of coefficients is `1 + 3*r*(r+1)` (1, 7, 19, 37, …). In hexagon mode the diameter `2*r+1` fits the same 15×15 GPU kernel envelope as square mode; inactive axial corners have zero weight. Each cell shape keeps an independent custom coefficient array (`custom_kernel` or `custom_hex_kernel`), and resizing a hexagonal kernel preserves the overlapping rings.

The shape menu offers None, Circle (the default), Triangle, Square, Rectangle, Pentagram and Hexagram star outlines, named polygons through 12 sides, and Custom through 128 sides. The grid has independent whole-number cell counts of at least 16 in X/Y, with no fixed application upper bound. The renderer checks actual texture/viewport limits before allocation and reports GPU/browser allocation failures; hardware and available memory determine usable sizes. A failed grid resize keeps the previous simulation when the graphics context remains available. Cells retain square or regular-hexagon proportions, and a shape mask disables cells outside the boundary. Rotated shapes fit inside the lattice with padding. Circle uses the parent's 64-sided approximation. None has finite, absorbing outer grid edges. Legacy Binary Split configurations still open with their original parallel walls and a prompt to choose a replacement; that shape is no longer offered in the menu.

The star boundaries are concave, filled outlines (five and six outer points, with the center included). Ray crossings determine their interior, and the first finite wall crossed by each stencil segment reflects its remaining path. This prevents coupling directly across a notch even when both sample endpoints lie in separate arms. Preview, rendering, crop bounds and simulation masks use the same outline.

A stencil sample that crosses a wall is reflected through the wall and multiplied by Reflection power / 100. Corner samples can cross several walls. At 100% samples are reflected; lower values also add a sponge layer, and 0% suppresses reflected samples. This is a discrete absorbing approximation, not a perfectly matched layer. Values above 100% amplify reflected motion. Custom signed kernels can grow, too. Displacement and velocity are bounded to +/-10,000; per-crossing reflection gain is capped at 10,000 to prevent numerical overflow. Boundary cells and very short wavelengths retain some lattice anisotropy.

Starting Arrangement fills active cells with Default starting value (0 by default). Individual signed points replace their nearest starting cell; the last point wins if several map to the same cell. A circle generator appends evenly spaced starting points. Points outside the active domain are ignored. Starting velocity is zero.

Basic/Advanced matches the parent app: Basic sets source count, distance, amplitude, frequency and phase multiplier for a uniform radial arrangement; Advanced retains individual-source editing. Switching modes preserves the source list and current cells. Editing a Basic source field regenerates the list. Older list-only configurations open in Advanced mode.

The Wave sources playing switch independently pauses all driving force and freezes the source phase clock, while the cellular automaton keeps evolving. Resuming continues from that source phase. A compact source-toggle history preserves deterministic Share replay; PNG/JSON/offline snapshots store the source clock as well as the cells. Restart or a physical edit clears the history and uses the current source-enabled setting from Step 0.

Main Play/Pause stops both cell updates and source phase. Single-step pauses and advances exactly one step. Restart reapplies the starting arrangement at Step 0. Physical edits (sources, phase-step count, footprint, boundaries, grid size, cell shape, starting values, rule, kernel, coupling and damping) restart consistently. Camera, color, smoothing, playback speed and pause changes preserve all cells. Dialogs and hidden tabs pause updates. The bottom-right Step counter reports completed cellular steps.

## Saving and sharing

The existing Save modal offers PNG and Video, plus Save JSON. PNG metadata, JSON and versioned offline HTML include the complete displacement/velocity snapshot and step; Open resumes exactly. The format has its own `app: "Cymatics.art/Particles"` identity so parent wave-equation files cannot silently load with different behavior. Snapshot data is base64 little-endian Float32 pairs. Shared links carry the configuration and step instead of the much larger snapshot; opening a link replays in interruptible batches from the starting arrangement. Restart cancels replay.

Video has resolution, FPS, frame-count and Starting frame controls. Starting frame defaults to 1, which means Step 0 at the simulation beginning, independently of the current live state. Export rebuilds the starting arrangement and advances by Starting frame − 1 steps before recording, replaying recorded source-pause changes along the way. Each output frame then advances one step. Preparation can be cancelled, and skipped frames do not count toward the output frame count or duration. Duration is exactly Frames/FPS; live Speed does not alter export sampling. Export uses a separate GPU state, leaving the main cells and step unchanged. MP4/WebCodecs is preferred, WebM is the fallback; older browsers can use the inherited MediaRecorder path. Source metadata identifies `cymatics.art/particles`. Videos are not forced to loop. Five minutes / 512 MB limits and cancellation are retained.

Closed boundaries fully in view can be cropped. Linked dimensions preserve the shape's aspect ratio, with a pixel margin inside the selected output dimensions. PNG pixels outside the shape are transparent; video pixels use Background Color. None and Binary Split cannot be cropped.

## Validation

```sh
npm test
npm run build
```

The core tests cover Basic layouts, independent source pausing/history, uncapped grid validation and concave star geometry, starting-frame offsets, source forcing, phase, preset balance, radial symmetry, rectangular/even kernels, center coefficients, all shape masks, reflection gain, signed starting arrangements, snapshot/PNG round trips, validation and video frame plans.

For browser checks, serve the project root (including source modules) and provide an installed Playwright/Chromium and optional ffprobe path:

```sh
python3 -m http.server 8173 --bind 127.0.0.1
PLAYWRIGHT_MODULE=/path/to/playwright CHROMIUM_PATH=/path/to/chromium APP_URL=http://127.0.0.1:8173/dist/index.html node tests/browser.cjs
```

Browser checks compare actual GPU states against the CPU reference, exercise source/starting-point editing, kernel resizing, state-preserving view controls, deterministic shared links, PNG/offline round trips, exact video frames and metadata, cancellation, mobile layout and fullscreen. `FFPROBE_PATH` defaults to `/opt/homebrew/bin/ffprobe`.

`tests/video-start.cjs` additionally decodes saved video pixels to verify that Starting frame 1 is Step 0 even when the live canvas is at a later step. It checks exact frame counts/duration, skipped-frame preparation and cancellation. Run it with the same Playwright/Chromium environment variables as the browser checks; `FORCE_WEBM=1` verifies the WebM fallback. `FFMPEG_PATH` defaults to `/opt/homebrew/bin/ffmpeg`.

`tests/stars.cjs` checks filled star arms and excluded notches in rendered pixels and transparent cropped PNGs, restored star files, mobile layout, grid sides above the former cap, and preservation of the current simulation after device-limit or allocation failures. Run it with the same browser-check environment variables.

Hexagonal coordinates use odd-row offset texture storage, axial kernel offsets, and cube rounding for world-to-cell projection. Rendering with Smoothing 0 shows the actual hexagonal cell regions; smoothing interpolates over triangles between neighboring centers. Source footprints use physical distance, reflected samples project to the nearest hexagonal cell, and snapshots preserve the chosen topology. Older configurations without Cell Shape continue to use Square. Coordinate conventions follow [Red Blob Games’ hexagonal grid guide](https://www.redblobgames.com/grids/hexagons/).

`tests/hex.cjs` checks the Cell Shape controls, actual hexagonal regions, 7/19-cell modal layouts, independent coefficients, Apply/Cancel behavior, mobile text-selection handling, GPU/CPU agreement for multiple kernels and boundaries, and hexagonal PNG/Share restoration. Use the same Playwright/Chromium environment variables as the other browser checks.

Set `CELL_SHAPE=hexagon` when running `tests/video-start.cjs` to check decoded video samples in hexagonal mode as well.
