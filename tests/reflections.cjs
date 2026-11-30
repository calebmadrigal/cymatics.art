// Optional Playwright checks for real GLSL rendering, reflection controls and saved settings.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
    const root = path.resolve(__dirname, '..');
    const { default_config, generate_resonators, build_sources, evaluate_field, sample_range, screen_to_world } = await import(pathToFileURL(root + '/src/js/cymatics.js'));
    const { getMatplotlibColormap } = await import(pathToFileURL(root + '/src/js/ga_color.js'));
    const { read_png_config } = await import(pathToFileURL(root + '/src/js/png.js'));
    const { version } = require(root + '/package.json');
    const output = await fs.mkdtemp(path.join(os.tmpdir(), 'cymatics-reflections-'));
    const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1050, height: 800 }, acceptDownloads: true });
    page.setDefaultTimeout(60000); page.setDefaultNavigationTimeout(90000);
    // Keep actual pixel rendering small so deep-path checks also run on a software GPU.
    await page.addInitScript(() => Object.defineProperty(window, 'devicePixelRatio', { value: .125 }));
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    function makeConfig(patch = {}) {
        const cfg = { ...default_config(), phaseMode: 'fixed', phase: .7, radius: 4, boundaryWidth: 6, boundaryHeight: 4,
            resonatorRotationDegrees: 23, boundaryRotationDegrees: 17, yHeight: 6, waveform: 'sine', frequency: .137, amplitude: .9,
            colorMap: 'viridis', reverseColor: false, minOverride: null, maxOverride: null, ...patch };
        cfg.waves_list = generate_resonators(cfg); return cfg;
    }
    async function load(cfg) {
        const url = new URL(process.env.APP_URL || pathToFileURL(root + '/dist/index.html').href);
        url.searchParams.set('config', JSON.stringify(cfg)); await page.goto(url.href);
        const count = build_sources(cfg).sources.length - cfg.waves_list.length;
        await page.waitForFunction(count => document.getElementById('renderStatus').textContent.includes(`${count} reflected paths`), count);
        assert.equal(await page.locator('#errorBanner').isVisible(), false);
    }
    async function compareGpu(cfg) {
        await load(cfg);
        const pixels = await page.locator('#mainCanvas').evaluate(c => {
            const gl = c.getContext('webgl2'), result = { width: c.width, height: c.height, samples: [] };
            for (const [fx, fy] of [[.473, .463], [.537, .553], [.583, .433]]) {
                const x = Math.floor(c.width * fx), y = Math.floor(c.height * fy), rgb = new Uint8Array(4);
                gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgb); result.samples.push({ x, y, rgb: [...rgb] });
            }
            result.error = gl.getError(); return result;
        });
        assert.equal(pixels.error, 0);
        const scene = build_sources(cfg), range = sample_range(scene, cfg, pixels.width, pixels.height), transfer = v => (v + 1e-6) ** (.01 * cfg.fuzzyLevel);
        const lo = transfer(cfg.minOverride ?? range.min), hi = transfer(cfg.maxOverride ?? range.max);
        const color = getMatplotlibColormap(0, 1, cfg.colorMap, cfg.reverseColor, false);
        for (const pixel of pixels.samples) {
            const p = screen_to_world(pixel.x + .5, pixels.height - pixel.y - .5, pixels.width, pixels.height, cfg);
            const value = evaluate_field(p, scene, cfg); assert.notEqual(value, null);
            const t = Math.max(0, Math.min(1, (transfer(Math.abs(value)) - lo) / Math.max(1e-6, hi - lo)));
            const rgb = color(t);
            assert.ok(rgb.every((v, i) => Math.abs(v - pixel.rgb[i]) <= 8), `${cfg.boundary}, depth ${cfg.maxReflections}, ${cfg.combineOperator}: GPU ${pixel.rgb}, CPU ${rgb}`);
        }
        console.log(`PASS GPU/CPU parity: ${cfg.boundary}, requested ${cfg.maxReflections}, effective ${scene.effectiveDepth}, ${scene.sources.length} paths, ${cfg.combineOperator}`);
    }
    try {
        for (const combineOperator of ['+', '-', '*', '/']) await compareGpu(makeConfig({ boundary: 'Rectangle', maxReflections: 3, combineOperator }));
        await compareGpu(makeConfig({ boundary: 'Triangle', maxReflections: 8 }));
        await compareGpu(makeConfig({ boundary: 'Circle', numResonators: 1, maxReflections: 2 }));
        await compareGpu(makeConfig({ boundary: 'Hexagon', maxReflections: 8 }));
        await compareGpu(makeConfig({ boundary: 'Binary Split', maxReflections: 256, frequency: .025 }));
        await compareGpu(makeConfig({ boundary: 'Square', maxReflections: 0 }));
        console.log('PASS deep wall validation and tiled source textures in the actual GLSL renderer');

        const cfg = makeConfig({ boundary: 'Triangle', maxReflections: 8, minOverride: 0, maxOverride: 8 });
        await load(cfg);
        assert.equal(await page.locator('#maxReflections').inputValue(), '8'); assert.equal(await page.locator('#maxReflections').getAttribute('max'), '8');
        await page.locator('#maxReflections').fill('0'); await page.locator('#maxReflections').press('Tab');
        await page.waitForFunction(() => document.getElementById('renderStatus').textContent.includes('0 reflected paths'));
        await page.locator('#boundary').selectOption('Binary Split'); assert.equal(await page.locator('#maxReflections').getAttribute('max'), '256');
        await page.locator('#maxReflections').fill('64'); await page.locator('#maxReflections').press('Tab');
        await page.waitForFunction(() => document.getElementById('renderStatus').textContent.includes('256 reflected paths'));
        await page.locator('#boundary').selectOption('Hexagon');
        assert.equal(await page.locator('#maxReflections').inputValue(), '8');
        assert.match(await page.locator('#reflectionBudgetHint').textContent(), /Using 4 of 8 reflections/);
        assert.match(await page.locator('#reflectionBudgetHint').textContent(), /8,192/);
        assert.equal(await page.locator('#maxOverride').inputValue(), '8'); assert.equal(await page.locator('#maxOverride').isDisabled(), false);
        await page.locator('#maxReflections').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(output, 'reflection-budget.png') });
        await page.locator('#showShareButton').click();
        const shared = JSON.parse(new URL(await page.locator('#shareURL').inputValue()).searchParams.get('config'));
        assert.equal(shared.continuous.maxReflections, 8); await page.locator('#shareModal .close-modal').click();

        await page.locator('#showSaveButton').click(); await page.locator('#saveWidth').fill('80'); await page.locator('#saveHeight').fill('60');
        const pngPending = page.waitForEvent('download'); await page.locator('#saveImageButton').click(); const png = await pngPending;
        const pngPath = path.join(output, 'depth.png'); await png.saveAs(pngPath);
        assert.equal((await read_png_config(new Blob([await fs.readFile(pngPath)]))).continuous.maxReflections, 8);
        await page.locator('#maxReflections').fill('0'); await page.locator('#maxReflections').press('Tab');
        await page.locator('#showOpenButton').click(); await page.locator('#openFileInput').setInputFiles(pngPath);
        await page.waitForFunction(() => !document.getElementById('openModal').open); assert.equal(await page.locator('#maxReflections').inputValue(), '8');
        assert.equal(await page.locator('#appVersion').textContent(), version);
        const appPending = page.waitForEvent('download'); await page.locator('#downloadAppButton').click(); const app = await appPending;
        assert.equal(app.suggestedFilename(), `Cymatics.art_${version}.html`);
        const appPath = path.join(output, app.suggestedFilename()); await app.saveAs(appPath);
        await page.context().setOffline(true); await page.goto(pathToFileURL(appPath).href);
        await page.waitForFunction(() => document.getElementById('renderStatus').textContent.includes('reflected paths'));
        assert.equal(await page.locator('#maxReflections').inputValue(), '8'); assert.equal(await page.locator('#errorBanner').isVisible(), false);
        await page.locator('#boundary').selectOption('None'); assert.equal(await page.locator('#maxReflections').isDisabled(), true);
        await page.setViewportSize({ width: 390, height: 844 }); await page.locator('#boundary').selectOption('Binary Split');
        assert.equal(await page.locator('#maxReflections').isDisabled(), false);
        await page.locator('#maxReflections').scrollIntoViewIfNeeded(); const box = await page.locator('#maxReflections').boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= 390);
        assert.deepEqual(errors, []);
        console.log('PASS reflection controls, budget feedback, share links, PNG restore, versioned offline download and mobile layout');
        console.log('Artifacts:', output);
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
