// Serve the project root, then set APP_URL=http://127.0.0.1:8173/dist/index.html.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
    const root=path.resolve(__dirname,'..'),origin=process.env.APP_URL||'http://127.0.0.1:8173/dist/index.html',base=new URL(origin).origin;
    const {default_config,grid_domain,initial_state,step_cpu,decode_snapshot}=await import(pathToFileURL(root+'/src/js/cellular.js'));
    const {read_png_config}=await import(pathToFileURL(root+'/src/js/png.js'));
    const output=await fs.mkdtemp(path.join(os.tmpdir(),'cymatics-particles-qa-'));
    const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    const errors=[];
    try {
        const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true});page.on('pageerror',e=>errors.push(e.message));
        const goto=cfg=>page.goto(origin+(cfg?'?config='+encodeURIComponent(JSON.stringify(cfg)):''));
        const waitStep=number=>page.waitForFunction(number=>document.getElementById('renderStatus').textContent==='Step: '+number,number);
        const step=async()=>Number((await page.locator('#renderStatus').textContent()).replace('Step: ',''));
        async function load(cfg=default_config()) {await goto(cfg);await page.waitForFunction(()=>document.getElementById('renderStatus').textContent.startsWith('Step: '));assert.equal(await page.locator('#errorBanner').isVisible(),false);await page.locator('#advancedModeToggle').click();}
        async function close(id) {await page.locator('#'+id+' .close-modal').click();}
        async function field(id,value) {await page.locator('#'+id).fill(String(value));await page.locator('#'+id).press('Tab');}
        async function snapshot() {
            await page.locator('#showSaveButton').click();await page.locator('#saveType').selectOption('image');const pending=page.waitForEvent('download');await page.locator('#saveJsonButton').click();const download=await pending,file=path.join(output,'state-'+Date.now()+'.json');await download.saveAs(file);await close('saveModal');return JSON.parse(await fs.readFile(file,'utf8')).particles;
        }
        await load();assert.equal(await page.locator('#modeToggle').count(),1);assert.equal(await page.locator('#modeToggle').getAttribute('aria-checked'),'false');assert.equal(await page.locator('#phaseHeading').isVisible(),false);assert.equal(await page.locator('#combineOperator').isVisible(),false);assert.equal(await page.locator('#waveform').count(),0);
        await page.waitForFunction(()=>Number(document.getElementById('renderStatus').textContent.split(': ')[1])>2);
        await page.locator('#playPauseButton').click();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));let paused=await step();await page.waitForTimeout(150);assert.equal(await step(),paused);assert.equal(await page.locator('#playPauseButton').getAttribute('aria-label'),'Play');
        await page.locator('#stepButton').click();await waitStep(paused+1);assert.equal(await step(),paused+1);await page.locator('#restartButton').click();await waitStep(0);assert.equal(await step(),0);
        console.log('PASS default particle playback, pause, single-step, restart and removed controls');
        assert.equal(await page.locator('#boundary').inputValue(),'Hexagon');assert.equal(await page.locator('#boundary option').filter({hasText:'Binary Split'}).count(),0);
        assert.equal(await page.locator('#basicResonators').count(),0);assert.equal(await page.locator('#advancedResonators').isVisible(),true);
        await page.locator('#addResonatorButton').click();await page.locator('#sourcePattern').selectOption('circle');await field('sourceCount',6);await field('sourceCircleRadius',2);await field('edit_amplitude',3);await field('edit_frequency',4);await field('edit_phase_multiplier',-2);await page.locator('#resonatorForm .primary').click();
        const circular=await snapshot();assert.equal(circular.waves_list.length,13);for(const source of circular.waves_list.slice(7)){assert.ok(Math.abs(Math.hypot(source.x,source.y)-2)<1e-6);assert.equal(source.amplitude,3);assert.equal(source.frequency,4);assert.equal(source.phase_multiplier,-2);}
        console.log('PASS always-visible source list and circle additions');
        const fixture={...default_config(),gridWidth:32,gridHeight:32,playing:false,advanced:true};await load(fixture);
        for(let n=1;n<=3;n++){await page.locator('#stepButton').click();await waitStep(n);}
        const beforeSourcePause=await snapshot();await page.locator('#sourcesPlaying').click();const phaseBefore=await page.locator('#currentPhase').textContent();
        await page.locator('#playPauseButton').click();await page.waitForFunction(()=>Number(document.getElementById('renderStatus').textContent.split(': ')[1])>=7);await page.locator('#playPauseButton').click();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const pausedSources=await snapshot();assert.ok(pausedSources.step>3);assert.equal(pausedSources.sourceStep,3);assert.equal(pausedSources.sourcesPlaying,false);assert.equal(await page.locator('#currentPhase').textContent(),phaseBefore);assert.notDeepEqual(pausedSources.snapshot,beforeSourcePause.snapshot);
        let expectedPaused=decode_snapshot(beforeSourcePause.snapshot);const pausedDomain=grid_domain(pausedSources);for(let n=3;n<pausedSources.step;n++)expectedPaused=step_cpu(expectedPaused,n,pausedSources,pausedDomain);
        const actualPaused=decode_snapshot(pausedSources.snapshot);assert.ok(expectedPaused.every((v,i)=>Math.abs(v-actualPaused[i])<.002));
        await page.locator('#sourcesPlaying').click();await page.locator('#stepButton').click();await waitStep(pausedSources.step+1);const resumed=await snapshot();assert.equal(resumed.sourceStep,4);
        const {snapshot:ignoredSnapshot,...resumedShare}=resumed;await load({...resumedShare,app:'Cymatics.art/Particles',version:1});await waitStep(resumed.step);const replayPaused=await snapshot();assert.deepEqual(replayPaused.snapshot,resumed.snapshot);assert.equal(replayPaused.sourceStep,resumed.sourceStep);
        console.log('PASS source-only pause keeps CA moving, freezes phase, resumes correctly and replays through Share');
        await load(fixture);
        // Compare actual GPU simulation buffers with the independent CPU update.
        const cases=[
            {...fixture,boundary:'None'},
            {...fixture,boundary:'Rectangle',boundaryWidth:5,boundaryHeight:3,boundaryRotationDegrees:17,reflectionPower:50},
            {...fixture,boundary:'Triangle',boundaryRotationDegrees:23},
            {...fixture,boundary:'Binary Split',boundaryRotationDegrees:31,reflectionPower:200},
            {...fixture,boundary:'Circle',cellRule:'Gaussian diffusion'},
            {...fixture,boundary:'Pentagram',boundaryRotationDegrees:17},
            {...fixture,boundary:'Hexagram',boundaryRotationDegrees:23,reflectionPower:50},
            {...fixture,cellShape:'hexagon',boundary:'None'},
            {...fixture,cellShape:'hexagon',boundary:'Pentagram',boundaryRotationDegrees:19},
            {...fixture,boundary:'Square',cellRule:'Custom',kernelWidth:9,kernelHeight:3,custom_kernel:[0,0,0,0,0,0,0,0,0,0,0,0,1,-2,1,0,0,0,0,0,0,0,0,0,0,0,0]}
        ];
        for(const cfg of cases) {
            cfg.starting_points=[{x:.37,y:.21,value:2}];cfg.waves_list=cfg.waves_list.map((r,i)=>({...r,phase_offset:.4+i*.3}));
            const d=grid_domain(cfg);let expected=initial_state(cfg,d);for(let n=0;n<4;n++)expected=step_cpu(expected,n,cfg,d);
            const actual=await page.evaluate(async({cfg,url})=>{
                const {create_system}=await import(url);const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;const system=create_system(canvas);
                try{system.reset(cfg);system.advance(4);const data=[...system.read_state()];if(system.gl.getError())throw new Error('WebGL error');return data;}finally{system.dispose();}
            },{cfg,url:base+'/src/js/cellular_glsl.js'});
            let difference=0;for(let i=0;i<expected.length;i++)difference=Math.max(difference,Math.abs(expected[i]-actual[i]));
            assert.ok(difference<.002,`${cfg.boundary}/${cfg.cellRule}: GPU/CPU mismatch ${difference}`);
        }
        console.log('PASS GPU/CPU parity for radial, diffusion and rectangular Custom kernels across reflecting boundaries');
        assert.equal(await page.locator('#gridWidth').getAttribute('max'),null);assert.equal(await page.locator('#gridHeight').getAttribute('max'),null);
        await load({...fixture,waves_list:[],cellRule:'Cardinal waves',kernelWidth:3,kernelHeight:3,custom_kernel:[0,1,0,1,-4,1,0,1,0],starting_points:[{x:.1,y:.1,value:1}]});
        await field('gridWidth',1024);await field('gridHeight',1024);await page.locator('#stepButton').click();await waitStep(1);assert.equal(await page.locator('#errorBanner').isVisible(),false);assert.match(await page.locator('#gridHint').textContent(),/1024 × 1024/);
        console.log('PASS actual 1024×1024 GPU grid allocation, simulation step and rendering');
        await load({...fixture,gridWidth:2048,gridHeight:32,waves_list:[]});await page.locator('#stepButton').click();await waitStep(1);assert.equal(await page.locator('#errorBanner').isVisible(),false);console.log('PASS a 2048-cell grid side beyond the former application cap');
        await load({...fixture,gridWidth:64,gridHeight:48,boundary:'Rectangle',boundaryWidth:8,boundaryHeight:4});
        await page.locator('#addResonatorButton').click();for(const[key,value]of Object.entries({x:1.2,y:-.8,amplitude:2.2,frequency:1.7,phase_multiplier:0,phase_offset:1.571}))await field('edit_'+key,value);
        assert.equal(await page.locator('#edit_waveform').isVisible(),false);await page.locator('#resonatorForm .primary').click();assert.equal(await page.locator('#resonatorsList option').count(),3);
        await page.locator('#editResonatorButton').click();await field('edit_y',.9);await page.locator('#resonatorForm .primary').click();
        await page.locator('#removeResonatorButton').click();assert.equal(await page.locator('#resonatorsList option').count(),2);
        await field('reflectionPower',200);assert.equal(await page.locator('#reflectionPower').inputValue(),'200');
        const order=await page.evaluate(()=>document.getElementById('boundaryWidth').compareDocumentPosition(document.getElementById('boundaryRotationDegrees'))&Node.DOCUMENT_POSITION_FOLLOWING);assert.ok(order);
        await page.locator('#addPointButton').click();await field('pointX',.4);await field('pointY',-.3);await field('pointValue',-2);await page.locator('#pointForm .primary').click();assert.equal(await page.locator('#startingPointsList option').count(),1);
        await page.locator('#editPointButton').click();await field('pointValue',-1.5);await page.locator('#pointForm .primary').click();
        await page.locator('#addCircleButton').click();await field('circleCount',12);await field('circleRadius',1.5);await field('circleValue',.75);await page.locator('#circleForm .primary').click();assert.equal(await page.locator('#startingPointsList option').count(),13);
        await page.locator('#removePointButton').click();assert.equal(await page.locator('#startingPointsList option').count(),12);
        assert.equal(await page.locator('#cellRule option').last().textContent(),'Custom');await page.locator('#cellRule').selectOption('Custom');await field('kernelWidth',9);await field('kernelHeight',3);
        await page.locator('#editKernelButton').click();assert.equal(await page.locator('#kernelGrid input').count(),27);const coefficient=page.locator('#kernelGrid input').first();await coefficient.fill('.25');await coefficient.press('Tab');await page.locator('#kernelForm .primary').click();
        let state=await snapshot();assert.equal(state.custom_kernel[18],.25);assert.equal(state.starting_points.length,12);assert.equal(state.step,0);assert.equal(state.waves_list[0].waveform,'sine');
        await page.locator('#cellRule').selectOption('Circular ripples');await field('kernelWidth',5);await field('kernelHeight',5);await field('reflectionPower',100);
        for(let i=0;i<5;i++){await page.locator('#stepButton').click();await waitStep(i+1);}assert.equal(await step(),5);
        const beforeView=await snapshot();await field('smoothing',70);await page.locator('#colorMap').selectOption('viridis');await page.locator('#zoomInButton').click();const afterView=await snapshot();assert.equal(afterView.step,5);assert.deepEqual(afterView.snapshot,beforeView.snapshot);
        await page.locator('#homeButton').click();
        console.log('PASS source/starting-point CRUD, circle generator, custom rectangular kernel editing, reflection gain and view-only state preservation');
        // A shared setup replays deterministically; stateful files restore without replay.
        await page.locator('#showShareButton').click();const share=new URL(await page.locator('#shareURL').inputValue());assert.equal(share.pathname,'/');const sharedDocument=JSON.parse(share.searchParams.get('config')),shared=sharedDocument.particles;assert.equal(shared.step,5);assert.equal(Object.hasOwn(shared,'snapshot'),false);await close('shareModal');
        const current=await snapshot();await load(sharedDocument);await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 5');const replay=await snapshot();assert.deepEqual(replay.snapshot,current.snapshot);
        const pendingHtml=page.waitForEvent('download');await page.locator('#downloadAppButton').click();const html=await pendingHtml;assert.equal(html.suggestedFilename(),'Cymatics.art_3.4.4.html');const htmlPath=path.join(output,html.suggestedFilename());await html.saveAs(htmlPath);
        const offline=await browser.newPage();await offline.context().setOffline(true);await offline.goto(pathToFileURL(htmlPath).href);await offline.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 5');assert.equal(await offline.locator('#errorBanner').isVisible(),false);await offline.close();
        // Separate context since setOffline applies to its context, never to the live page.
        await page.context().setOffline(false);
        await page.locator('#showSaveButton').click();assert.equal(await page.locator('#cropBoundary').isChecked(),true);await field('cropMargin',8);await field('saveWidth',240);
        const pendingPng=page.waitForEvent('download');await page.locator('#saveImageButton').click();const png=await pendingPng,pngPath=path.join(output,'state.png');await png.saveAs(pngPath);
        const pngConfig=(await read_png_config(new Blob([await fs.readFile(pngPath)]))).particles;assert.equal(pngConfig.step,5);assert.deepEqual(pngConfig.snapshot,current.snapshot);
        const pixel=await page.evaluate(async bytes=>{const image=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'})),canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);return [...ctx.getImageData(0,0,1,1).data];},[...await fs.readFile(pngPath)]);assert.equal(pixel[3],0);
        await page.locator('#stepButton').click();await page.locator('#showOpenButton').click();await page.locator('#openFileInput').setInputFiles(pngPath);await page.waitForFunction(()=>!document.getElementById('openModal').open);assert.equal(await step(),5);const restored=await snapshot();assert.deepEqual(restored.snapshot,current.snapshot);
        console.log('PASS deterministic Share replay, complete PNG state, transparent crop margin, PNG restore and self-contained offline download');
        // Video advances its private simulation exactly one step per saved frame.
        await page.locator('#showSaveButton').click();await page.locator('#saveType').selectOption('video');await page.locator('#videoResolution').selectOption('custom');await field('saveWidth',240);await field('videoFps',12);await field('videoFrames',9);assert.equal(await page.locator('#saveStartStep').inputValue(),'5');await field('saveStartStep',0);
        await page.waitForFunction(()=>!document.getElementById('saveImageButton').disabled);assert.equal(await page.locator('#showSaveButton').count(),1);assert.equal(await page.locator('#videoCycles').isVisible(),false);
        const pendingVideo=page.waitForEvent('download',{timeout:60000});await page.locator('#saveImageButton').click();const video=await pendingVideo,videoPath=path.join(output,video.suggestedFilename());await video.saveAs(videoPath);
        const ffprobe=process.env.FFPROBE_PATH||'/opt/homebrew/bin/ffprobe';
        const meta=JSON.parse(execFileSync(ffprobe,['-v','error','-count_frames','-show_streams','-show_format','-of','json',videoPath],{encoding:'utf8'}));
        assert.equal(Number(meta.streams[0].nb_read_frames),9);assert.ok(Math.abs(Number(meta.streams[0].duration||meta.format.duration)-.75)<.1);assert.match(JSON.stringify(meta),/cymatics.art/);
        assert.equal(await step(),5);const afterVideo=await snapshot();assert.deepEqual(afterVideo.snapshot,restored.snapshot);
        await page.locator('#showSaveButton').click();await page.locator('#saveType').selectOption('video');await page.locator('#videoResolution').selectOption('custom');await field('saveWidth',240);await field('videoFrames',300);await page.waitForFunction(()=>!document.getElementById('saveImageButton').disabled);await page.locator('#saveImageButton').click();await page.waitForFunction(()=>!document.getElementById('videoProgress').hidden);await page.locator('#cancelVideoButton').click();await page.waitForFunction(()=>document.getElementById('saveForm').getAttribute('aria-busy')==='false');await close('saveModal');assert.equal(await step(),5);
        console.log('PASS exact video frame count/duration/source metadata, MP4 or WebM output, cancellation and unchanged live simulation');
        await page.locator('#fullscreenButton').click();assert.equal(await page.locator('header').isVisible(),false);assert.equal(await page.locator('#controlPanel').isVisible(),false);await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.body.classList.contains('fullscreen-mode'));
        await page.locator('#showHelpButton').click();assert.equal(await page.locator('#helpTitle').textContent(),'Cymatics.art');assert.equal(await page.locator('#appVersion').textContent(),'3.4.4');assert.equal(await page.locator('#helpModal a[href="https://cymatics.art"]').count(),1);await page.screenshot({path:path.join(output,'help-desktop.png')});await close('helpModal');
        await page.locator('#cellRule').selectOption('Custom');
        await page.setViewportSize({width:390,height:844});await page.locator('#editKernelButton').click();await page.locator('#kernelGrid').scrollIntoViewIfNeeded();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);await page.screenshot({path:path.join(output,'mobile-kernel.png')});await close('kernelModal');
        await page.locator('#hideControlPanelButton').click();await page.waitForFunction(()=>getComputedStyle(document.getElementById('controlPanel')).visibility==='hidden');await page.locator('#openControlPanelButton').click();await page.locator('#mobileMenuButton').click();await page.locator('#showHelpButton').click();await page.screenshot({path:path.join(output,'help-mobile.png')});await close('helpModal');
        await page.setViewportSize({width:1280,height:900});await page.locator('#resonatorCanvas').scrollIntoViewIfNeeded();await page.locator('#playPauseButton').click();await page.waitForFunction(()=>Number(document.getElementById('renderStatus').textContent.split(': ')[1])>30);await page.locator('#playPauseButton').click();await page.screenshot({path:path.join(output,'particles-desktop.png')});
        assert.deepEqual(errors,[]);console.log('PASS fullscreen/Escape, mobile sidebar, scrollable custom kernel and rewritten Help');console.log('Artifacts:',output);
    } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
