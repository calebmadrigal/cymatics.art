// Serve the repository root and set APP_URL to its /dist/index.html.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
    const url=process.env.APP_URL||'http://127.0.0.1:8173/dist/index.html';
    const output=await fs.mkdtemp(path.join(os.tmpdir(),'cymatics-unified-'));
    const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try {
        const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true}),errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        async function field(id,value){await page.locator('#'+id).fill(String(value));await page.locator('#'+id).press('Tab');}
        async function close(id){await page.locator('#'+id+' .close-modal').click();}
        async function settle(){await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
        async function mode(name){if(await page.locator('#modeLabel').textContent()!==name)await page.locator('#modeToggle').click();await settle();assert.equal(await page.locator('#modeLabel').textContent(),name);assert.equal(await page.locator('#boundary').isVisible(),true);}
        async function download(button){const pending=page.waitForEvent('download');await page.locator('#'+button).click();const item=await pending,file=path.join(output,Date.now()+'-'+item.suggestedFilename());await item.saveAs(file);return {item,file};}
        async function snapshot(){await page.locator('#showSaveButton').click();await page.locator('#saveType').selectOption('image');const {file}=await download('saveJsonButton');await close('saveModal');return JSON.parse(await fs.readFile(file,'utf8'));}
        async function add(pattern,values){await page.locator('#addResonatorButton').click();await page.locator('#sourcePattern').selectOption(pattern);for(const [key,value]of Object.entries(values))await field(key,value);await page.locator('#resonatorForm .primary').click();assert.equal(await page.locator('#resonatorModal').isVisible(),false);}
        const {default_document}=await import('../src/js/settings.js'),fixture=default_document();fixture.mode='continuous';
        for(const key of ['continuous','particles']){fixture[key].waves_list=[1,-1].map(side=>({x:side*1.5,y:0,amplitude:1,frequency:2,phase_multiplier:-1,phase_offset:0,waveform:key==='particles'?'sine':'sinc'}));fixture[key].resonatorRotationDegrees=0;fixture[key].boundary='Binary Split';fixture[key].boundaryRotationDegrees=0;}fixture.particles.boundary='Circle';fixture.particles.gridWidth=48;fixture.particles.gridHeight=48;fixture.particles.sourcePulsing=false;
        await page.goto(url+'?config='+encodeURIComponent(JSON.stringify(fixture)));await page.waitForFunction(()=>document.getElementById('renderStatus').textContent.includes('reflected paths'));
        assert.equal(await page.locator('#modeLabel').textContent(),'Continuous');assert.equal(await page.locator('#basicResonators').count(),0);assert.equal(await page.locator('#resonatorsList option').count(),2);
        await page.locator('#advancedModeToggle').click();
        await page.locator('#speed').focus();await page.locator('#speed').fill('25');assert.equal(await page.locator('#speed').evaluate(input=>input===document.activeElement),true);await page.locator('#playPauseButton').click();await field('phase',.7);
        await add('single',{edit_x:.2,edit_y:-.3,edit_amplitude:2,edit_frequency:1.25});
        await add('circle',{sourceCount:4,edit_x:1,edit_y:-2,sourceCircleRadius:2,sourceCircleRotation:90,edit_amplitude:3,edit_frequency:.75,edit_phase_multiplier:0,edit_phase_offset:1.2});
        await add('line',{sourceCount:3,sourceStartX:-4,sourceStartY:2,sourceEndX:2,sourceEndY:-1,edit_amplitude:1.5});
        const initial=await snapshot(),sources=initial.continuous.waves_list;
        assert.equal(sources.length,10);assert.ok(Math.abs(sources[3].x-1)<1e-10);assert.equal(sources[3].y,0);assert.equal(sources[3].amplitude,3);
        assert.deepEqual(sources.slice(7).map(({x,y})=>({x,y})),[{x:-4,y:2},{x:-1,y:.5},{x:2,y:-1}]);
        assert.equal(initial.version,2);assert.equal(initial.mode,'continuous');assert.equal(Object.hasOwn(initial.continuous,'advanced'),false);
        await page.locator('#colorMap').selectOption('viridis');await field('resonatorRotationDegrees',17);
        const continuous=(await snapshot()).continuous;
        await mode('Particles');assert.equal(await page.locator('#phaseControls').isVisible(),false);assert.equal(await page.locator('#combineOperator').isVisible(),false);assert.equal(await page.locator('#resonatorsList option').count(),2);
        await page.locator('#playPauseButton').click();await field('gridWidth',32);await field('gridHeight',32);
        await page.locator('#cellShapeToggle').click();await page.locator('#cellRule').selectOption('Custom');await page.locator('#editKernelButton').click();assert.equal(await page.locator('#kernelGrid input').count(),7);await page.locator('#kernelGrid input').first().fill('.6');await page.locator('#kernelForm .primary').click();
        await add('line',{sourceCount:3,sourceStartX:-2,sourceStartY:0,sourceEndX:2,sourceEndY:0,edit_amplitude:2});
        for(let i=1;i<=4;i++){await page.locator('#stepButton').click();await page.waitForFunction(n=>document.getElementById('renderStatus').textContent==='Step: '+n,i);}
        await page.locator('#sourcesPlaying').click();await page.locator('#stepButton').click();await settle();
        const particle=(await snapshot()).particles;assert.equal(particle.step,5);assert.equal(particle.sourceStep,4);assert.equal(particle.sourcesPlaying,false);
        await mode('Continuous');assert.equal(await page.locator('#resonatorsList option').count(),10);assert.equal(await page.locator('#colorMap').inputValue(),'viridis');
        let current=await snapshot();assert.deepEqual(current.continuous,continuous);assert.deepEqual(current.particles,particle);
        await page.screenshot({path:path.join(output,'continuous-desktop.png')});
        // Saves made with the particle mode inactive must still preserve its GPU snapshot.
        await page.locator('#showSaveButton').click();const {file:json}=await download('saveJsonButton');await close('saveModal');
        await mode('Particles');await page.locator('#stepButton').click();await settle();
        await page.locator('#showOpenButton').click();await page.locator('#openFileInput').setInputFiles(json);await page.waitForFunction(()=>!document.getElementById('openModal').open);await settle();
        assert.equal(await page.locator('#modeLabel').textContent(),'Continuous');await mode('Particles');current=await snapshot();assert.deepEqual(current.particles,particle);assert.deepEqual(current.continuous,continuous);
        // Sharing stores no grid; both settings collections and source-clock history survive replay.
        await page.locator('#showShareButton').click();const shared=new URL(await page.locator('#shareURL').inputValue()),doc=JSON.parse(shared.searchParams.get('config'));await close('shareModal');
        assert.equal(shared.origin,'https://cymatics.art');assert.equal(shared.pathname,'/');assert.equal(Object.hasOwn(doc.particles,'snapshot'),false);assert.equal(doc.particles.step,5);
        await page.goto(url+'?config='+encodeURIComponent(JSON.stringify(doc)));await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 5');current=await snapshot();assert.deepEqual(current.particles.snapshot,particle.snapshot);assert.equal(current.particles.sourceStep,4);
        await mode('Continuous');const {item,file:html}=await download('downloadAppButton');assert.equal(item.suggestedFilename(),'Cymatics.art_3.4.0.html');
        const offline=await browser.newPage({acceptDownloads:true});await offline.context().setOffline(true);await offline.goto(pathToFileURL(html).href);await offline.waitForFunction(()=>document.getElementById('renderStatus').textContent.includes('reflected paths'));await offline.locator('#modeToggle').click();await offline.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 5');assert.equal(await offline.locator('#cellShapeToggle').getAttribute('aria-checked'),'true');assert.equal(await offline.locator('#errorBanner').isVisible(),false);await offline.close();await page.context().setOffline(false);
        await mode('Particles');await page.screenshot({path:path.join(output,'particles-desktop.png')});
        // A manual step interrupts URL replay; a subsequent share must use the actual step.
        const replayFixture={...particle,app:'Cymatics.art/Particles',version:1,step:100000};delete replayFixture.snapshot;
        await page.goto(url+'?config='+encodeURIComponent(JSON.stringify(replayFixture)));await page.waitForFunction(()=>document.getElementById('currentPhase').textContent.includes('restoring'));
        await page.locator('#stepButton').click();await settle();const interrupted=Number((await page.locator('#renderStatus').textContent()).replace('Step: ',''));assert.ok(interrupted<100000);
        await page.locator('#showShareButton').click();const interruptedShare=JSON.parse(new URL(await page.locator('#shareURL').inputValue()).searchParams.get('config'));assert.equal(interruptedShare.particles.step,interrupted);await close('shareModal');

        await page.setViewportSize({width:390,height:844});await page.locator('#addResonatorButton').click();await page.locator('#sourcePattern').selectOption('line');await page.screenshot({path:path.join(output,'source-line-mobile.png')});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);await close('resonatorModal');
        if(await page.locator('#advancedModeToggle').getAttribute('aria-checked')==='false')await page.locator('#advancedModeToggle').click();
        await page.locator('#cellRule').scrollIntoViewIfNeeded();await page.locator('#editKernelButton').click();await page.screenshot({path:path.join(output,'kernel-mobile.png')});await close('kernelModal');
        await mode('Continuous');assert.equal(await page.locator('#phaseControls').isVisible(),true);assert.equal(await page.locator('#startingHeading').isVisible(),false);
        await page.locator('#mobileMenuButton').click();await page.locator('#showHelpButton').click();assert.equal(await page.locator('#appVersion').textContent(),'3.4.0');await page.screenshot({path:path.join(output,'help-mobile.png')});await close('helpModal');
        assert.deepEqual(errors,[]);console.log('PASS mode switch state/camera/colors, all source arrangements, two-mode JSON, deterministic Share, offline mode switching, mobile dialogs and v3.4.0');console.log('Artifacts:',output);
    }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
