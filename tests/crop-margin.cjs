// Optional Playwright regression: verify transparent PNG and decoded MP4/WebM margins.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
    const root = path.resolve(__dirname, '..');
    const { default_config } = await import(pathToFileURL(root + '/src/js/cymatics.js'));
    const { default_config:particle_defaults,initial_state,grid_domain,encode_snapshot } = await import(pathToFileURL(root + '/src/js/cellular.js'));
    const { read_png_config } = await import(pathToFileURL(root + '/src/js/png.js'));
    const { version } = require(root + '/package.json');
    const cfg = { ...default_config(), boundary: 'Rectangle', boundaryWidth: 4, boundaryHeight: 2, boundaryRotationDegrees: 0, yHeight: 6,
        phaseMode: 'fixed', steps: 10, speed: 10, minOverride: 0, maxOverride: 1, colorMap: 'viridis', reverseColor: false, backgroundColor: '#123456',
        waves_list: [{ x: 0, y: 0, amplitude: 1, frequency: 0, phase_multiplier: 0, phase_offset: Math.PI / 2, waveform: 'sine' }] };
    const base = new URL(process.env.APP_URL || pathToFileURL(root + '/dist/index.html').href);
    const output = await fs.mkdtemp(path.join(os.tmpdir(), 'cymatics-margin-'));
    const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
        if (new URL(location.href).searchParams.has('webmOnly')) {
            const check = VideoEncoder.isConfigSupported.bind(VideoEncoder);
            VideoEncoder.isConfigSupported = config => /^(avc|hvc|hev)/.test(config.codec) ? Promise.resolve({ supported: false, config }) : check(config);
            const supports = MediaRecorder.isTypeSupported.bind(MediaRecorder);
            MediaRecorder.isTypeSupported = type => !type.startsWith('video/mp4') && supports(type);
        }
    });
    async function load(patch = {}, webm = false) {
        const url = new URL(base); url.searchParams.set('config', JSON.stringify({ ...cfg, ...patch }));
        if (webm) url.searchParams.set('webmOnly', '1');
        await page.goto(url.href); await page.waitForFunction(() => !!document.getElementById('renderStatus').textContent);
    }
    async function field(id,value){await page.locator('#'+id).fill(String(value));await page.locator('#'+id).press('Tab');}
    async function openVideo(width=296) {
        await page.locator('#showSaveButton').click();await page.locator('#saveType').selectOption('video');
        await page.locator('#videoResolution').selectOption('custom');await field('saveWidth',width);await field('saveHeight',160);await field('cropMargin',12);await page.locator('#cropBoundary').click();await field('videoFps',10);await field('videoCycles',1);
        await page.waitForFunction(()=>!document.getElementById('saveImageButton').disabled);
    }
    async function savePngAndInspect(width, height, margin) {
        const wait = page.waitForEvent('download'); await page.locator('#saveImageButton').click();
        const download = await wait; assert.ok(download.suggestedFilename().endsWith('.png'));
        const file = path.join(output, `margin-${margin}-${width}x${height}.png`); await download.saveAs(file);
        const bytes = await fs.readFile(file);
        const image = await page.evaluate(async data => {
            const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/png' }));
            const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
            const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0);
            const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
            let minX = canvas.width, minY = canvas.height, maxX = -1, maxY = -1;
            for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
                if (pixels[(y * canvas.width + x) * 4 + 3] > 0) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
            }
            const border = [], center = pixels[(Math.floor(canvas.height / 2) * canvas.width + Math.floor(canvas.width / 2)) * 4 + 3];
            for (let x = 0; x < canvas.width; x++) border.push(pixels[x * 4 + 3], pixels[((canvas.height - 1) * canvas.width + x) * 4 + 3]);
            for (let y = 0; y < canvas.height; y++) border.push(pixels[(y * canvas.width) * 4 + 3], pixels[(y * canvas.width + canvas.width - 1) * 4 + 3]);
            return { width: canvas.width, height: canvas.height, margins: [minX, minY, canvas.width - 1 - maxX, canvas.height - 1 - maxY], border, center };
        }, [...bytes]);
        assert.equal(image.width, width); assert.equal(image.height, height);
        assert.deepEqual(image.margins, [margin, margin, margin, margin]);
        assert.equal(image.center, 255);
        assert.ok(image.border.every(alpha => margin ? alpha === 0 : alpha > 0));
        if(!margin)assert.ok(image.border.some(alpha=>alpha<255),'Boundary pixels should have antialiased coverage');
        const metadata = (await read_png_config(new Blob([bytes]))).continuous;
        assert.equal(metadata.boundary, 'Rectangle'); assert.ok(Math.abs(metadata.yHeight - 2 * height / (height - 2 * margin)) < 1e-8);
        console.log(`PASS PNG: ${width}×${height}, ${margin}px transparent margin on each side and embedded settings`);
    }
    async function saveAndInspect(width, height, margin, extension) {
        const wait = page.waitForEvent('download'); await page.locator('#saveImageButton').click();
        const download = await wait; assert.ok(download.suggestedFilename().endsWith('.' + extension));
        const file = path.join(output, `margin-${margin}-${width}x${height}.${extension}`); await download.saveAs(file);
        if (process.env.FFPROBE_PATH) {
            const info = JSON.parse(execFileSync(process.env.FFPROBE_PATH, ['-v', 'error', '-count_frames', '-show_entries', 'stream=width,height,nb_read_frames:format_tags', '-of', 'json', file], { encoding: 'utf8' }));
            assert.equal(info.streams[0].width, width); assert.equal(info.streams[0].height, height); assert.equal(Number(info.streams[0].nb_read_frames), 10);
            assert.equal(info.format.tags[extension === 'webm' ? 'MOVIE/SOURCE' : 'SOURCE'], 'cymatics.art');
        }
        if (process.env.FFMPEG_PATH) {
            const pixels = execFileSync(process.env.FFMPEG_PATH, ['-v', 'error', '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
            let minX = width, minY = height, maxX = -1, maxY = -1;
            for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
                const i = (y * width + x) * 3;
                if (Math.abs(pixels[i]-18)+Math.abs(pixels[i+1]-52)+Math.abs(pixels[i+2]-86) > 25) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
            }
            const margins = [minX, minY, width - 1 - maxX, height - 1 - maxY];
            for (const actual of margins) assert.ok(Math.abs(actual - margin) <= 1, `${extension}: expected ${margin}px, decoded margins ${margins}`);
            if (margin) for (let channel = 0; channel < 3; channel++) assert.ok(Math.abs(pixels[channel] - [18, 52, 86][channel]) < 8);
            console.log(`PASS ${extension}: ${width}×${height}, decoded margins ${margins}, background color and source metadata`);
        }
    }
    try {
        await load();assert.equal(await page.locator('#appVersion').textContent(),version);
        await page.locator('#showSaveButton').click();assert.equal(await page.locator('#cropBoundary').evaluate(b=>b.tagName),'BUTTON');assert.equal(await page.locator('#cropBoundary').getAttribute('type'),'button');assert.equal(await page.locator('#saveZoom').inputValue(),'125');
        const order=await page.evaluate(()=>document.getElementById('saveDimensions').compareDocumentPosition(document.getElementById('cropOptions'))&Node.DOCUMENT_POSITION_FOLLOWING);assert.ok(order);
        const initialWidth=await page.locator('#saveWidth').inputValue();await field('saveHeight',160);assert.equal(await page.locator('#saveWidth').inputValue(),initialWidth);await field('cropMargin',12);assert.equal(await page.locator('#saveWidth').inputValue(),initialWidth);await page.locator('#cropBoundary').click();assert.equal(await page.locator('#saveWidth').inputValue(),initialWidth);assert.equal(await page.locator('#saveHeight').inputValue(),'160');assert.equal(await page.locator('#saveZoom').inputValue(),'318.75');
        await field('saveWidth',400);assert.equal(await page.locator('#saveHeight').inputValue(),'160');await field('saveHeight',300);assert.equal(await page.locator('#saveWidth').inputValue(),'400');assert.equal(await page.locator('#saveZoom').inputValue(),'318.75');await page.locator('#cropBoundary').click();assert.equal(await page.locator('#saveWidth').inputValue(),'400');assert.equal(await page.locator('#saveHeight').inputValue(),'300');assert.equal(await page.locator('#saveZoom').inputValue(),'235');
        await page.locator('#saveType').selectOption('video');await page.locator('#videoResolution').selectOption('480');assert.equal(await page.locator('#saveWidth').inputValue(),'640');assert.equal(await page.locator('#saveHeight').inputValue(),'480');assert.equal(await page.locator('#saveZoom').inputValue(),'235');await page.locator('#cropBoundary').click();assert.equal(await page.locator('#videoResolution').inputValue(),'480');assert.equal(await page.locator('#saveWidth').inputValue(),'640');assert.equal(await page.locator('#saveHeight').inputValue(),'480');assert.equal(await page.locator('#saveZoom').inputValue(),'240.625');await field('videoFps',24);assert.equal(await page.locator('#saveWidth').inputValue(),'640');
        await page.locator('#videoResolution').selectOption('custom');await field('saveWidth',402);assert.equal(await page.locator('#saveHeight').inputValue(),'480');await field('saveHeight',200);assert.equal(await page.locator('#saveWidth').inputValue(),'402');
        await page.locator('#saveType').selectOption('image');await field('saveWidth',320);await field('saveHeight',160);await field('cropMargin',0);await page.locator('#cropBoundary').click();await savePngAndInspect(320,160,0);
        await page.locator('#showSaveButton').click();await field('saveWidth',296);await field('saveHeight',160);
        for(const invalid of ['90','-1','1.5','']){await page.locator('#cropMargin').fill(invalid);await page.locator('#cropBoundary').click();assert.equal(await page.locator('#cropMarginError').isVisible(),true);}
        await field('cropMargin',12);await page.locator('#cropBoundary').click();assert.equal(await page.locator('#cropMarginError').isVisible(),false);await savePngAndInspect(296,160,12);
        await openVideo();await saveAndInspect(296,160,12,'mp4');
        await load({boundaryRotationDegrees:90},true);await openVideo(92);await saveAndInspect(92,160,12,'webm');
        // A changed ratio after cropping is exported exactly as chosen, without distortion or a hidden dimension lock.
        await load();await openVideo();await field('saveWidth',400);assert.equal(await page.locator('#saveHeight').inputValue(),'160');await field('saveHeight',300);assert.equal(await page.locator('#saveWidth').inputValue(),'400');await page.locator('#cropBoundary').click();assert.equal(await page.locator('#saveWidth').inputValue(),'400');assert.equal(await page.locator('#saveHeight').inputValue(),'300');assert.equal(await page.locator('#saveZoom').inputValue(),'235');await page.waitForFunction(()=>!document.getElementById('saveImageButton').disabled);
        const pendingVideo=page.waitForEvent('download');await page.locator('#saveImageButton').click();const custom=await pendingVideo,customPath=path.join(output,'custom-ratio.mp4');await custom.saveAs(customPath);
        const customInfo=JSON.parse(execFileSync(process.env.FFPROBE_PATH||'/opt/homebrew/bin/ffprobe',['-v','error','-show_entries','stream=width,height','-of','json',customPath],{encoding:'utf8'}));assert.equal(customInfo.streams[0].width,400);assert.equal(customInfo.streams[0].height,300);
        const pixels=execFileSync(process.env.FFMPEG_PATH||'/opt/homebrew/bin/ffmpeg',['-v','error','-i',customPath,'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','pipe:1']);let minX=400,minY=300,maxX=-1,maxY=-1;for(let y=0;y<300;y++)for(let x=0;x<400;x++){const i=(y*400+x)*3;if(Math.abs(pixels[i]-18)+Math.abs(pixels[i+1]-52)+Math.abs(pixels[i+2]-86)>25){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}}assert.ok(Math.abs((maxX-minX+1)/(maxY-minY+1)-2)<.04,'The rectangle retains its physical 2:1 shape in a 4:3 output');
        // Zoom changes the exported camera, with both modes' live camera and particle state preserved.
        const particle={...particle_defaults(),playing:false,gridWidth:32,gridHeight:32,boundary:'Rectangle',boundaryWidth:4,boundaryHeight:2,boundaryRotationDegrees:0,resonatorRotationDegrees:0,yHeight:6,defaultValue:1,waves_list:[],step:4,sourceStep:4};particle.snapshot=encode_snapshot(initial_state(particle,grid_domain(particle)),32,32);
        await load(particle);assert.equal(await page.locator('#renderStatus').textContent(),'Step: 4');await page.locator('#showSaveButton').click();await page.locator('#saveType').selectOption('image');assert.equal(await page.locator('#saveZoom').inputValue(),'300');await field('saveWidth',300);await field('saveHeight',200);await page.locator('#cropBoundary').click();assert.equal(await page.locator('#saveWidth').inputValue(),'300');assert.equal(await page.locator('#saveHeight').inputValue(),'200');assert.equal(await page.locator('#saveZoom').inputValue(),'675');await page.locator('#saveZoom').fill('600');assert.equal(await page.locator('#saveWidth').inputValue(),'300');assert.equal(await page.locator('#saveHeight').inputValue(),'200');
        const pendingPng=page.waitForEvent('download');await page.locator('#saveImageButton').click();const zoomPng=await pendingPng,zoomPath=path.join(output,'particle-zoom.png');await zoomPng.saveAs(zoomPath);const meta=await read_png_config(new Blob([await fs.readFile(zoomPath)]));assert.equal(meta.particles.yHeight,3);assert.equal(meta.particles.step,4);assert.equal(await page.locator('#renderStatus').textContent(),'Step: 4');await page.locator('#showSaveButton').click();assert.equal(await page.locator('#saveZoom').inputValue(),'300');
        // Invalid zoom cannot export an image/video, but it cannot block saving the configured HTML app.
        await page.locator('#saveZoom').fill('0');assert.equal(await page.locator('#saveImageButton').isDisabled(),true);assert.equal(await page.locator('#saveFramingError').isVisible(),true);await page.locator('#saveType').selectOption('html');assert.equal(await page.locator('#saveZoom').isDisabled(),true);assert.equal(await page.locator('#saveFraming').isVisible(),false);assert.equal(await page.locator('#saveImageButton').isDisabled(),false);await page.locator('#saveModal .close-modal').click();
        await load({boundary:'None'});await page.locator('#showSaveButton').click();assert.equal(await page.locator('#cropBoundary').isDisabled(),true);assert.equal(await page.locator('#cropMarginOptions').isVisible(),false);assert.equal(await page.locator('#saveZoom').isEnabled(),true);await page.locator('#saveModal .close-modal').click();
        // Crop also frames a closed boundary that is outside the live camera's current view.
        await load({xCenter:30,yCenter:10,yHeight:1});await page.locator('#showSaveButton').click();assert.equal(await page.locator('#cropBoundary').isEnabled(),true);await page.locator('#cropBoundary').click();assert.equal(await page.locator('#saveImageButton').isDisabled(),false);
        await page.setViewportSize({width:390,height:844});await page.locator('#saveZoom').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'framing-mobile.png')});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
        assert.deepEqual(errors,[]);console.log('PASS zoom-only crop preserves chosen dimensions and presets, independent dimensions, current/export zoom, PNG margins, MP4/WebM margins, custom-ratio video without shape distortion, particle state, HTML validation, closed-boundary framing, mobile, and version '+version);console.log('Artifacts:',output);
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
