// Optional Playwright checks for native fullscreen, Escape, fallback and layout restoration.
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
    const root = path.resolve(__dirname, '..');
    const { default_config } = await import(pathToFileURL(root + '/src/js/cymatics.js'));
    const cfg = { ...default_config(), phaseMode: 'fixed', phase: .4 };
    const url = new URL(process.env.APP_URL || pathToFileURL(root + '/dist/index.html').href); url.searchParams.set('config', JSON.stringify(cfg));
    const output = await fs.mkdtemp(path.join(os.tmpdir(), 'cymatics-fullscreen-'));
    const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const errors = [];
    async function load(page) {
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(url.href); await page.waitForFunction(() => document.getElementById('renderStatus').textContent.includes('reflected paths'));
        assert.equal(await page.locator('#fullscreenButton').getAttribute('aria-pressed'), 'false');
        assert.equal(await page.locator('#enterFullscreenIcon').isVisible(), true);
        assert.equal(await page.locator('#exitFullscreenIcon').isVisible(), false);
    }
    async function checkFullscreen(page, native) {
        await page.waitForFunction(() => document.body.classList.contains('fullscreen-mode'));
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const bounds = await page.locator('#mainView').boundingBox();
        const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
        assert.ok(Math.abs(bounds.x) < 1 && Math.abs(bounds.y) < 1);
        assert.ok(Math.abs(bounds.width - viewport.width) < 1 && Math.abs(bounds.height - viewport.height) < 1);
        for (const selector of ['header', '#navigation', '#controlPanel', '#openControlPanelButton']) assert.equal(await page.locator(selector).isVisible(), false, selector);
        assert.equal(await page.locator('#fullscreenButton').getAttribute('aria-pressed'), 'true');
        assert.equal(await page.locator('#fullscreenButton').getAttribute('aria-label'), 'Exit fullscreen');
        assert.equal(await page.locator('#exitFullscreenIcon').isVisible(), true); assert.equal(await page.locator('#enterFullscreenIcon').isVisible(), false);
        const ids = await page.locator('.view-buttons button').evaluateAll(buttons => buttons.map(b => b.id));
        assert.equal(ids.at(-1), 'fullscreenButton'); assert.equal(ids.at(-2), 'gotoButton');
        for (const id of ids) assert.equal(await page.locator('#' + id).isVisible(), !['stepButton','restartButton'].includes(id));
        if (native) assert.equal(await page.evaluate(() => document.fullscreenElement === document.documentElement), true);
        const buffer = await page.locator('#mainCanvas').evaluate(c => ({ width: c.width, height: c.height, expectedWidth: Math.round(c.clientWidth * Math.min(devicePixelRatio || 1, 1.5)), expectedHeight: Math.round(c.clientHeight * Math.min(devicePixelRatio || 1, 1.5)) }));
        assert.equal(buffer.width, buffer.expectedWidth); assert.equal(buffer.height, buffer.expectedHeight);
        assert.equal(await page.locator('#maxOverride').inputValue(), '1');
        assert.equal(await page.locator('#errorBanner').isVisible(), false);
    }
    async function checkRestored(page, sidebarHidden) {
        await page.waitForFunction(() => !document.body.classList.contains('fullscreen-mode'));
        assert.equal(await page.locator('header').isVisible(), true);
        assert.equal(await page.locator('#fullscreenButton').getAttribute('aria-pressed'), 'false');
        assert.equal(await page.locator('#enterFullscreenIcon').isVisible(), true); assert.equal(await page.locator('#exitFullscreenIcon').isVisible(), false);
        assert.equal(await page.evaluate(() => document.body.classList.contains('sidebar-hidden')), sidebarHidden);
        await page.waitForFunction(hidden => { const panel = document.getElementById('controlPanel'); return (getComputedStyle(panel).display === 'none' || getComputedStyle(panel).visibility === 'hidden') === hidden; }, sidebarHidden);
        assert.equal(await page.locator('#openControlPanelButton').isVisible(), sidebarHidden);
        assert.equal(await page.locator('#maxOverride').inputValue(), '1');
    }
    try {
        const initial = await browser.newPage({ javaScriptEnabled: false });
        await initial.goto(url.href);
        assert.equal(await initial.locator('#enterFullscreenIcon').isVisible(), true);
        assert.equal(await initial.locator('#exitFullscreenIcon').isVisible(), false);
        await initial.close();
        console.log('PASS only the expand icon appears on initial paint, before JavaScript runs');
        const native = await browser.newPage({ viewport: { width: 1100, height: 800 } }); await load(native);
        await native.locator('#fullscreenButton').click(); await checkFullscreen(native, true);
        const goto = await native.locator('#gotoButton').boundingBox(), toggle = await native.locator('#fullscreenButton').boundingBox(); assert.ok(toggle.y > goto.y + goto.height);
        await native.screenshot({ path: path.join(output, 'native-fullscreen.png') });
        await native.locator('#gotoButton').click(); assert.equal(await native.locator('#gotoModal').isVisible(), true);
        await native.locator('#gotoModal .close-modal').click(); await checkFullscreen(native, true);
        await native.keyboard.press('Escape'); await checkRestored(native, false);
        assert.equal(await native.evaluate(() => document.fullscreenElement), null);
        await native.locator('#hideControlPanelButton').click();
        await native.locator('#fullscreenButton').click(); await checkFullscreen(native, true);
        await native.evaluate(() => document.exitFullscreen()); await checkRestored(native, true);
        await native.locator('#fullscreenButton').click(); await checkFullscreen(native, true);
        await native.locator('#fullscreenButton').click(); await checkRestored(native, true);
        await native.close(); console.log('PASS native fullscreen, Escape, browser exit, Go To dialog, icons and prior sidebar state');

        for (const mode of ['unsupported', 'rejected']) {
            const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
            await page.addInitScript(mode => { Element.prototype.requestFullscreen = mode === 'unsupported' ? undefined : () => Promise.reject(new DOMException('Unavailable', 'NotAllowedError')); }, mode);
            await load(page); await page.locator('#fullscreenButton').click(); await checkFullscreen(page, false);
            if (mode === 'unsupported') await page.screenshot({ path: path.join(output, 'mobile-fullscreen.png') });
            await page.locator('#gotoButton').click(); assert.equal(await page.locator('#gotoModal').isVisible(), true);
            await page.keyboard.press('Escape'); await checkRestored(page, false); assert.equal(await page.locator('#gotoModal').isVisible(), false);
            await page.locator('#hideControlPanelButton').click();
            await page.locator('#fullscreenButton').click(); await checkFullscreen(page, false);
            await page.locator('#fullscreenButton').click(); await checkRestored(page, true);
            await page.setViewportSize({ width: 640, height: 360 });
            await page.locator('#openControlPanelButton').click();
            await page.locator('#fullscreenButton').click(); await checkFullscreen(page, false);
            await page.keyboard.press('Escape'); await checkRestored(page, false);
            await page.close(); console.log(`PASS ${mode} native API: mobile/short viewport fallback, Escape, dialogs and sidebar restoration`);
        }
        assert.deepEqual(errors, []); console.log('Artifacts:', output);
    } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
