# cymatics.art

Cymatics.art 3.8.3 — continuous and particle wave art


A Single-File Web App inspired by [FuzzyGraph](https://fuzzygraph.com), with continuous wave interference and cellular particle simulations in one shared interface. Both use reflecting boundaries, individual wave sources, and GLSL rendering. The canonical share URL is https://cymatics.art.

## Build and run

Use Node.js 22 or newer and npm. The build uses the same Parcel + Tailwind pipeline as FuzzyGraph.

```sh
./do_build.sh
# Or, after npm ci:
npm test
npm run build
npm run serve
```

Open http://localhost:8000 after `npm run serve`. `./build_and_serve.sh` builds and serves in one step. For live development, use `npm run dev` (port 1234); service-worker registration is disabled in development to keep cached builds from interfering with live edits.

`dist/index.html` is the complete, self-contained app: all JavaScript, GLSL, styles, and color-map data are embedded. Open it directly in a WebGL 2 browser, or copy it anywhere and use it offline. `npm run build` also copies all favicon sizes to `dist` and creates `dist/Cymatics.art.html`. The top-bar Download button omits the current configuration and particle state, producing an offline copy that opens with default settings. It names the file `Cymatics.art_<version>.html`, using the version from `package.json`.

## Install as a Progressive Web App

Serve the complete `dist/` directory over HTTPS (or localhost for testing). Supported browsers offer Install app or Add to Home Screen. The hosted app uses a manifest, the existing 192/512-pixel icons and Apple touch icon, and a service worker to cache a clean app shell after the first successful online load. Shared URLs restore their own settings offline; a fresh app launch opens the default scene. Save or share configurations you want to retain.

The worker handles only the app’s entry pages and installation assets. Its content-derived build revision refreshes the offline cache after a deployment, removes only this app’s old caches within the same scope, and activates without reloading an open scene. `_headers` makes the worker and manifest revalidate on Cloudflare. Registration runs after page load and does not change the simulation loop.

Download and Save HTML still create standalone files, with hosted PWA links omitted and no service-worker registration. Opening an HTML file directly works without the manifest, worker, or icon companion files. Those companions are needed only when serving the installable website.

## Cloudflare hosting and short links

The production website remains on Cloudflare Pages (`cymatics-art`, branch `main`). A separate Worker, also named `cymatics-art`, handles only `/api/links` and `/s/*` on `cymatics.art` and `www.cymatics.art`. Its `cymatics_db` binding points to the dedicated **cymatics-art** D1 database. FuzzyGraph uses a separate database and Worker.

Share automatically creates `https://cymatics.art/s/<share_id>` links while online on the production website. The Worker stores the full share path and returns an anonymous 12-character code; repeated identical paths reuse their code. Opening a code redirects to the existing configuration URL, preserving both modes, playback settings and deterministic particle replay. Codes do not expire. New records include the creator’s public IP when available and UTC creation time, kept in D1 and omitted from API responses.

**Use full link** switches to the self-contained URL. Full URLs are used automatically offline, in downloaded HTML files, or when shortening fails/times out. Short links need an online lookup. The service follows FuzzyGraph’s size limits (12,000 characters in the destination and a 16,000-byte request body); larger configurations fall back to the full URL. The API validates same-origin creation and only accepts Cymatics.art configuration URLs, never arbitrary redirect destinations. Sharing is the only frontend operation that calls the backend; the simulation loop is unaffected.

Build and deploy:

```sh
npm test
npm run build
npx wrangler d1 migrations apply cymatics-art --remote
npm run deploy:check
npm run deploy
npm run deploy:pages
```

`npm run deploy` publishes the backend Worker and its narrow routes. `npm run deploy:pages` publishes the frontend to the existing Pages project. Pages Git integration can also build `main` using `npm run build` with output `dist`. The root Wrangler file configures the backend; Pages uses its existing project settings and the explicit upload directory.

For a local preview with short links and real local D1, run `npm run dev:cloudflare` and open Wrangler’s localhost URL. This builds a hosted preview under the ignored `.wrangler/local-short-links/` directory, enables short links only in that preview, and applies migrations to local D1. Local links/data stay on your computer. Plain `npm run serve`, `npm run dev`, and downloaded HTML use full links.


## Favicon artwork

`images/favicon_wb.png` is the source image. Each build regenerates 16, 32, and 48 px PNG favicons, the 180 px Apple touch icon, 192 and 512 px Android/Chrome icons, and a multi-size ICO (16, 24, 32, 48, 64, 128, 256). The generated icon links are embedded into the HTML so offline copies retain their icons. `scripts/package-assets.cjs` also copies the icon files to the deployment root and `dist/images`.

## Modes and controls

The **Particles / Continuous** switch sits beside Download in the top bar. Both modes share the source list, position preview, boundary and color controls, camera navigation, fullscreen, dialogs, file handling, and video encoder. Each mode remembers its own settings and camera; switching away freezes its animation, and switching back resumes its existing state. The default mode is Particles, with the selector on the left.

- **Controls:** Basic/Advanced changes visibility without changing the simulation. Particle Speed sits below the Scene buttons and controls the entire simulation. Speed uses a slider in both detail levels; Phase steps is shown only in Advanced mode. Click any numeric slider value to enter an exact number. Basic particle mode hides Starting Values, Source radius and Cell Rules. Detailed color adjustments are Advanced in both modes.
- **Scene (Particles):** the thumbnail shows sources, walls and starting values. The **Wave Sources**, **Walls** and **Starting Values** buttons open the matching tab in one draft editor; Starting Values is Advanced-only. Clicking or keyboard-activating the thumbnail reopens the last tab. Tabs support arrow-key navigation. Other categories stay visible but faded. Choose existing elements in the list to edit them. Point, Line, Freehand and Shape place new elements, with a separate shape chooser. Wave Sources and Starting Values default to Point at the far left; Walls defaults to Shape at the far left. Pan sits beside the zoom controls. All shape outlines, including Heart, are available in every category. Sources and starting values are evenly sampled around shapes; freehand uses adjustable spacing. Closed walls offer **Limit simulation to inside** in Additional wall options. The inactive exterior is shaded; choosing a different limiting wall retains the previous wall. A pentagram can sit inside a hexagon. The saved enclosure schema remains compatible. The inspector distinguishes selected elements from new placements. Source rotation/footprint, Reflection power, grid size, wall appearance and default starting value remain available. Undo restores draft changes; Clear affects the current tab. Apply includes pending selected edits, commits once and restarts Step 0; Cancel/Escape preserves the simulation.
- **Wave Sources (Continuous):** the list supports single, circle, line and freehand arrangements with the existing Add/Edit/Remove controls. Particle sources are managed in Scene. Both modes allow up to 32 sources, including an empty list.
- **Continuous:** sinc, sine, square, sawtooth, and triangle sources; `+`, `-`, `*`, `/` combine operators; Fixed or Animated phase, Steps, Speed, Fuzzy Level, and budgeted reflected paths. Phase = global phase × Phase Multiplier + Phase Offset.
- **Default scene (both modes):** one wave source at the origin, amplitude 1 and frequency 1, with a centered 20 × 12.36 rectangle at zero rotation.
- **Particles:** startup mode, with the selector on the left. Pulse wave sources defaults to 60 simulation steps on and 120 off; automatic off intervals keep the source phase clock advancing. The existing Wave sources playing switch remains an independent master control and is never toggled by the pulse schedule. Pulse settings restart at Step 0 when changed, and older files without pulse settings keep uninterrupted source playback. Additive sine forces with adjustable source footprint, full simulation Play/Pause, Restart, and a separate Wave sources playing switch. Source-only pause freezes force and the source phase clock while existing motion continues. Speed controls cellular steps per second; Phase steps controls the source clock period. Step appears at the bottom right.
- **Boundary (Continuous):** None, Circle, Ellipse, polygons, Rectangle or Custom sides, with radius/dimensions and rotation. Binary Split uses parallel walls. Border color/width remain at the bottom of Boundary. Particle mode manages enclosures and internal walls together in Scene; every supported shape, including Pentagram, Hexagram and Heart, works in either role. Reflection power defaults to 100% and may exceed it. Grid Size X/Y has no application upper bound, subject to graphics limits and available memory. Without an enclosure, the grid follows the main view. In Wave mode an offscreen absorbing region and outgoing ghost samples let waves leave without reflecting from an implicit square. Wave camera changes resample displacement and velocity on the GPU without resetting the step or source clock; Direct mode retains its initial fixed lattice. Grid counts adapt to the viewport aspect while retaining regular square/hexagonal cells. Recorded view changes preserve deterministic Share and HTML replay. Legacy particle Binary Split files still load.
- **Starting Values (Particles, Advanced):** Scene's Starting Values category edits the default displacement and signed starting points with the same drawing and shape tools. View cells displays the exact square or hexagonal lattice and snaps starting-value placements to active cell centers; placing again on the same cell updates its value. Turn it off for exact graph coordinates. Dense grids zoom in automatically; scroll to zoom, use Pan or Shift-drag to move, and Fit to show the whole scene. Initial velocity is zero. Changing physical settings restarts the grid; colors, smoothing, speed and camera preserve it.
- **Cell Rules (Particles, Advanced, below View Controls):** the sidebar shows a summary and **Edit rules…** button. The modal groups Update, Neighborhood, Response, Value limits and Wall response, with dependent controls shown only when relevant. All changes edit a draft; Undo restores edits, Apply commits once and restarts Step 0, and Cancel/Escape preserves the simulation. Custom kernel coefficients are edited inline, without a nested modal. Choose Wave or Direct cellular. Wave retains existing wave/diffusion behavior, Coupling and Damping. Direct replaces values or accumulates a response using Step size, always with zero velocity. Scaling can be raw, unit sum (for averaging), or the existing neighbor-magnitude wave normalization. Responses are Linear, Threshold, inclusive Band-pass, or Birth/survival. Comma-separated birth/survival sets count active neighbors at nonzero kernel positions, excluding the center; kernel magnitudes do not weight these counts. Values can be left unchanged, clamped, wrapped into a half-open range, or reset strictly outside enabled minimum/maximum limits. The ±10,000 safety limit applies after value handling. Optional sources add to Direct candidates before value handling. Physical rule edits restart Step 0; camera and color edits preserve it. Square kernels have independent width/height (1–15), and hexagonal kernels have radius 0–7. The custom editor retains each lattice’s coefficients. All new controls remain hidden in Basic and Continuous modes.
- **Wall responses:** Advanced Cell Rules offers Reflect, Absorb or Fixed outside value. Fixed sampling returns the configured value outside the active region or across a wall, with no reflection or edge damping. Absorb attenuates values near boundaries; Reflect retains the existing reflection power. Direct grids stay fixed during pan, zoom, rotation and resize, including scenes without an enclosure. Rule-only edits retain that fixed lattice when restarting; grid/geometry changes rebuild it.
- **Complete examples:** Load a complete example in the Cell Rules modal stages the rule, scene, grid and colors. Apply commits the replacement while retaining Play/Pause; Cancel leaves the current setup untouched. **Game of Life (B3/S23)** uses a fixed 96×96 square board, eight neighbors, Off/On 0/1, fixed-zero edges, and glider, blinker and block starting patterns. **hex_func27l.py** uses a 908×908 hex grid masked to radius 448 (603,457 active cells), seven raw weights of 1, 19 seeds of 900 at the origin and six axial directions at 20/40/60-cell spacing, and strict sums above 1000 resetting to 0. It uses fixed-zero edges and a central crop matching the original view closely. Both presets disable sources, use a crisp grayscale display, and can be edited afterward.

- **View and Color:** Continuous Fuzzy Level or particle Smoothing, independent Min/Max Override, rotation, all FuzzyGraph color maps and adjustments, and Background Color. Overrides remain until explicitly changed. A negative Min Override maps signed values to color, while a nonnegative or disabled Min Override maps magnitudes. The coordinate readout also shows signed cell displacement in Particles or the wave equation value at the pointer in Continuous. Drag/pinch or use +/−, Home, and Go to coordinates. Fullscreen hides the sidebar and navigation; Escape exits. On mobile, the sidebar slides down.
- **Save:** one shared modal provides PNG, JSON, and video. Crop to boundary is a one-time button below Width and Height. It preserves the chosen Width and Height and fits the boundary by adjusting zoom and framing, with at least the requested pixel margin on each side. Width, Height, and Zoom (%) remain freely editable afterward; resolution presets retain the current output ratio. Zoom starts at the current main-view zoom (100% is the default view for that mode) and changes export framing without changing the live view. Margin is applied only when Crop to boundary is clicked. PNG backgrounds outside the crop are transparent; video uses Background Color.

Each source is a JSON object in `waves_list`:

```json
{"x": 1.2, "y": 1.2, "amplitude": 7.5, "frequency": 2.5, "phase_multiplier": 0, "phase_offset": 1.571, "waveform": "sinc"}
```

### Files, links, and compatibility

New saves use one document with `app: "Cymatics.art"`, storage-schema `version: 2`, `mode: "continuous" | "particles"`, and separate `continuous` and `particles` settings objects. This schema version is independent of app version **3.8.3**. The former source-generator fields and the sidebar detail preference are omitted from new saves; each `waves_list` is authoritative.

Save offers Image (PNG), Video, and App (HTML). App (HTML) saves a self-contained offline app with both modes, the current settings, source playback history, and saved step. It omits particle cell snapshots and fast-forwards to the saved step when particle mode opens, resuming if it was playing. The top-bar Download app button produces a clean copy with default settings. Choose a filename; image dimensions, crop, and video controls do not apply to HTML.

In particle mode, Share and every Save format offer an optional **Start at Step**. It defaults to the displayed step when the dialog opens; **0** starts from the initial arrangement. Leave it blank to use the captured step. Earlier or later steps reconstruct the simulation, including recorded source playback history, without changing the live state. PNG/JSON store the selected state; HTML/share links replay to it when opened.

PNG and JSON preserve both modes, including particle displacement, velocity, simulation step, and source-clock history. App (HTML) and Share include both modes without the grid snapshot; particle mode replays from the beginning to the saved step. Older HTML files with embedded cell snapshots remain readable. Old continuous and particle JSON, PNG, offline configuration, and `resonators_list` links remain readable. The old `/particles` deployment is no longer a separate app; `_redirects` routes its URLs to the main loader, which selects the mode from the saved configuration.

### Video

MP4 is preferred when the browser encoder supports it, with WebM and live-recording fallbacks. Both use the shared save modal's resolution and FPS controls. Continuous videos select a number of full phase cycles, sampled with equal phase increments including the loop seam and without a duplicated endpoint. Particle videos select a frame count and an absolute **Start at Step**: **0 means the initial state**, from the initial arrangement. Each output frame advances one simulation step, independently of live playback speed. Export uses a separate renderer and preserves the live simulation.

**Find seamless loop** is available in particle video options. It runs a separate simulation from Step 0, including recorded source pause/resume history. Source frequencies and phase multipliers establish candidate periods; unforced motion uses state fingerprints to propose candidates. Candidates must repeat displacement and velocity over several cycles, then pass a full-cycle GPU comparison and rendered color checks. Static results, numeric saturation, and unsuccessful searches are reported without changing Start at Step or Frames.

Progress and Cancel search remain available throughout the search. Search settings bound maximum loop length, simulated work, elapsed time, and match quality. A found loop plays in a preview; **Use loop** fills its absolute Start at Step and Frames, excludes the repeated endpoint, and caches its verified initial state for export. Automatic color scaling can be locked for the loop while preserving manual overrides. Changing export dimensions, crop, margin, or frame selection discards the result. MP4/WebM export still uses the shared video encoder.

Videos include `cymatics.art` source metadata. Keep the tab visible while exporting. Cancel export or close the dialog to stop. Exports are limited to five minutes, 4096 px per output side, 12 megapixels, and a 512 MB buffer.

### Particle Scene and walls

Particle configurations store `walls_list` entries as `{ "type": "point", "x": 1, "y": 2 }`, `{ "type": "line", "x1": -2, "y1": 0, "x2": 2, "y2": 0 }`, or `{ "type": "stroke", "points": [{ "x": -1, "y": 0 }, { "x": 0, "y": 1 }] }`. Scene also stores editable presets as `{ "type": "shape", "shape": "Pentagram", "x": 0, "y": 0, "radius": 2, "width": 6, "height": 4, "rotation": 0, "sides": 5 }`. Shape paths close automatically and count toward the segment budget. The outer enclosure retains the existing boundary fields, with optional `boundaryCenterX/Y` offsets; a freehand enclosure uses `boundary: "Freehand"` and a counterclockwise `boundaryPoints` polygon. The editor presents these roles together as Boundaries/Walls. Older files default to an empty wall list and zero center offsets. JSON, PNG, Share, configured HTML, video, and loop search use the same layout.

Walls are finite, two-sided reflecting obstacles about one cell wide, with rounded ends. A point occupies its nearest cell. Intersections reflect the remaining stencil path and apply Reflection power on each bounce, just as the outer boundary does; paths are checked even when both endpoints lie in active cells. Gaussian forces are occluded by walls, and wall cells do not receive sources or starting values. Outer and interior collisions are considered together, including concave boundaries. An eight-bounce limit falls back to the current cell instead of tunneling through a narrow gap. Border width changes the display outline, while the physical wall thickness follows grid cell size.

Wall editing is limited to 512 items and 2,048 points/segments. Freehand scene walls are simplified at a fraction of a preview pixel; outer freehand outlines allow at most 128 vertices. Spatial bins keep GPU collision checks local; extreme layouts that exceed the wall texture budget report an error while preserving the current simulation.

## Reflection model

Reflected waves use specular image sources: mirroring a source across a wall gives the reflected path length. Each candidate path must intersect the finite wall segment; multi-bounce paths must intersect every unfolded wall segment in the correct order. Maximum reflections defaults to 2 and accepts 0–8 for polygons (including the 64-facet Circle) or 0–256 for Binary Split. Every unfolded wall crossing is checked in order; parallel walls need only their first and last crossings because intermediate walls are equally spaced. A shared budget of 8,192 total paths includes every wave source and its direct wave. Before generating paths, the app chooses the deepest complete reflection level that fits the budget for every wave source; the sidebar reports both requested and effective depths when capped. Older saved settings retain their former depth of 2, or 1 for Circle and Custom boundaries above 12 sides. None has no image sources or clipping.

The direct wave and valid reflections are folded left with the chosen `+`, `-`, `*`, or `/`, in wave-source-list order, with each source's direct contribution followed by its reflections. Reflections retain the source's waveform, amplitude, and phase. Near-zero divisors and extreme products are bounded so rendering remains finite. A source should be placed inside the boundary for an enclosed-source pattern.

This is a finite geometric wave-interference model for art, rather than a full vibrating-plate, diffraction, or infinite-reverberation solver. See the [Princeton image-source discussion](https://www.cs.princeton.edu/techreports/2009/853.pdf) for the geometric reflection method.

## Source layout and checks

- `src/index.html`: one shared sidebar, main view, dialogs, and inline style.
- `src/js/app.js`: shared nanostores controller, mode sessions, animation, source editing, navigation, and file/export flows.
- `src/js/settings.js`: unified document schema and migration from both former apps.
- `src/js/sources.js`: single, circle, and line generation with atomic source-budget validation.
- `src/js/geometry.js`: shared boundary geometry, world/camera transforms, crop and export sizing.
- `src/js/cymatics.js` and `cymatics_glsl.js`: continuous equations, reflected paths, CPU reference and WebGL renderer.
- `src/js/rules.js`, `rules_editor.js` and `cellular_presets.js`: validated rule settings, draft editing, responses, value handling, and complete automaton examples.
- `src/js/cellular.js` and `cellular_glsl.js`: cellular rules, square/hexagonal lattices, CPU reference, GPU simulation, and snapshots.
- `src/js/scene.js`, `scene_editor.js`, `scene_grid.js` and `shapes.js`: shared shape generation, particle scene drafts, drawing tools, cell overlays and previews.
- `src/js/walls.js` and `walls_glsl.js`: wall validation, spatial indexing, finite collision geometry, CPU/GPU reflections, and source occlusion.
- `src/js/loops.js` and `cellular_analysis.js`: bounded particle loop search, GPU reductions/checkpoints, full-state and rendered verification.
- `src/js/boundary_glsl.js`: shared antialiased inward border and transparent boundary coverage.
- `src/js/ga_color.js`, `png.js`, and `video.js`: one copy of color data, PNG metadata, and MP4/WebM encoding for both modes.

Run `npm test` for numerical, migration, source-generation, reflection-budget, and video timing checks. `npm run build` verifies that the output embeds every script and style.

Browser checks use an existing Playwright installation and Chromium. Serve the repository root so GPU reference modules are accessible:

```sh
python3 -m http.server 8173 --bind 127.0.0.1
PLAYWRIGHT_MODULE=/absolute/path/to/playwright APP_URL=http://127.0.0.1:8173/dist/index.html node tests/unified.cjs
```

Optionally set `CHROMIUM_PATH`, `FFPROBE_PATH`, and `FFMPEG_PATH`. Browser suites write screenshots and downloads into temporary directories. `cloudflare.test.mjs` verifies SQL migrations, link deduplication, private metadata and request validation using Node’s SQLite API. `short-links.cjs` checks the frontend with the real Worker and SQLite over HTTP, redirects/replay, cancellation, fallbacks, mobile layout and HTML downloads. These checks require Node 22.13 or newer. `pwa.cjs` verifies browser installability, offline shared URLs, subdirectory scopes, cache updates without scene resets, and offline downloads. `pwa.test.mjs` checks cache isolation and request routing. `editor-ui.cjs` verifies Scene entry buttons, tabs/keyboard navigation, pending-edit Undo, draft cancellation, kernel persistence and narrow-screen layouts. `rules.cjs` verifies Advanced-only controls, both automaton presets, fixed-grid navigation, exact CPU/GPU generations, large neighbor-count rules, Share/HTML replay, mobile layout and Direct video frames. Unit tests in `rules.test.mjs` compare the Python preset with its exactly-one rule and check Game of Life blinkers, blocks and gliders. `scene.cjs` covers the v3.5 particle Scene workflow, all drawing categories, shape roles, draft cancellation/Undo, Basic/Advanced speed controls, mobile layout, offline persistence and square/hex-cell CPU/GPU parity. `scene-cells.cjs` checks square/hex cell placement, repeated updates, Undo/Cancel/Apply, pan, dense grids and mobile taps. `scene-grid.test.mjs` verifies exact lattice geometry, active cells, assignment limits and visible-cell rendering. `save-html.cjs` checks configured HTML saving, offline restoration/re-saving, filenames, control visibility and disabled validation fields. `unified.cjs` checks mode switching, both-mode state, all source arrangements, older files, Share, and offline operation. `browser.cjs`, `reflections.cjs`, `video.cjs`, `crop-margin.cjs`, `export-controls.cjs`, `dialogs-icons.cjs`, `fullscreen.cjs`, and `preview-aspect.cjs` cover the continuous renderer and shared UI. `particles-browser.cjs`, `particles-hex.cjs`, `particles-stars.cjs`, and `particles-video-start.cjs` preserve the particle-specific GPU, lattice, boundary, large-grid, and frame-selection checks. `walls.cjs` covers the wall editor, mobile drawing, persistence, CPU/GPU wall reflection parity and rendering; `loops.cjs` also checks loop finding and video export with interior walls.

≈ Built by [Caleb Madrigal](https://gods.art) ≈

New-scene defaults: a 512 × 512 particle grid, a hexagon of radius 9 rotated 90°, six sources on a radius-3 circle rotated 0° (amplitude 1, frequency 1), and one central source (amplitude 3, frequency 0.5). Playback speed defaults to 60 steps per second and particle smoothing defaults to 75. The boundary and source layout defaults apply to both modes. A Wave Sources: On/Off indicator above the particle step counter shows the current source gate, including the master switch and pulsing. Pulse durations are explicit step counts and retain their values when playback speed changes.
