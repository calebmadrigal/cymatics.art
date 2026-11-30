// Serve the repository root, then point APP_URL at /dist/index.html.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
    const url=process.env.APP_URL||'http://127.0.0.1:8173/dist/index.html',origin=new URL(url).origin;
    const {version}=require('../package.json');
    const {default_config,build_sources,evaluate_field,sample_range,screen_to_world}=await import('../src/js/cymatics.js');
    const {default_config:particle_defaults,grid_domain,initial_state,step_cpu}=await import('../src/js/cellular.js');
    const {getMatplotlibColormap}=await import('../src/js/ga_color.js');
    const {read_png_config}=await import('../src/js/png.js');
    const output=await fs.mkdtemp(path.join(os.tmpdir(),'cymatics-ellipse-'));
    const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try {
        const page=await browser.newPage({viewport:{width:1100,height:800},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
        async function settle(){await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
        async function field(id,value){await page.locator('#'+id).fill(String(value));await page.locator('#'+id).press('Tab');}
        async function close(id){await page.locator('#'+id+' .close-modal').click();}
        async function load(cfg){await page.goto(url+'?config='+encodeURIComponent(JSON.stringify(cfg)));await page.waitForFunction(()=>!!document.getElementById('renderStatus').textContent);await settle();assert.equal(await page.locator('#errorBanner').isVisible(),false);}
        async function download(id,name){const pending=page.waitForEvent('download');await page.locator('#'+id).click();const item=await pending,file=path.join(output,name||item.suggestedFilename());await item.saveAs(file);return {file,item};}
        async function snapshot(){await page.locator('#showSaveButton').click();await page.locator('#saveType').selectOption('image');const {file}=await download('saveJsonButton','state-'+Date.now()+'.json');await close('saveModal');return JSON.parse(await fs.readFile(file,'utf8'));}
        const base={...default_config(),phaseMode:'fixed',maxReflections:1};await load(base);
        for(let count=2;count>0;count--){assert.equal(await page.locator('#removeResonatorButton').isEnabled(),true);await page.locator('#removeResonatorButton').click();}
        await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='0 wave sources · 0 reflected paths');assert.equal(await page.locator('#resonatorsList option').count(),0);assert.equal(await page.locator('#editResonatorButton').isEnabled(),false);assert.equal(await page.locator('#removeResonatorButton').isEnabled(),false);assert.equal(await page.locator('#addResonatorButton').isEnabled(),true);
        let doc=await snapshot();assert.deepEqual(doc.continuous.waves_list,[]);await load(doc);assert.equal(await page.locator('#resonatorsList option').count(),0);
        await page.locator('#addResonatorButton').click();await page.locator('#sourcePattern').selectOption('circle');await field('sourceCount',4);await page.locator('#resonatorForm .primary').click();assert.equal(await page.locator('#resonatorsList option').count(),4);
        for(let i=0;i<4;i++)await page.locator('#removeResonatorButton').click();
        await page.locator('#addResonatorButton').click();await page.locator('#sourcePattern').selectOption('line');await field('sourceCount',3);await field('sourceStartX',-2);await field('sourceStartY',-1);await field('sourceEndX',2);await field('sourceEndY',1);await page.locator('#resonatorForm .primary').click();doc=await snapshot();assert.deepEqual(doc.continuous.waves_list.map(({x,y})=>({x,y})),[{x:-2,y:-1},{x:0,y:0},{x:2,y:1}]);
        await page.locator('#boundary').selectOption('Ellipse');assert.equal(await page.locator('#rectangleDimensions').isVisible(),true);assert.equal(await page.locator('#radiusField').isVisible(),false);await field('boundaryWidth',6);await field('boundaryHeight',3);await field('boundaryRotationDegrees',0);await page.locator('#homeButton').click();
        await page.locator('#showSaveButton').click();assert.equal(await page.locator('#cropBoundary').isChecked(),true);await field('cropMargin',8);await field('saveWidth',416);assert.equal(await page.locator('#saveHeight').inputValue(),'216');
        const {file:png}=await download('saveImageButton','ellipse.png'),pngCfg=await read_png_config(new Blob([await fs.readFile(png)]));assert.equal(pngCfg.continuous.boundary,'Ellipse');assert.equal(pngCfg.continuous.boundaryWidth,6);
        const alpha=await page.evaluate(async bytes=>{const image=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'})),c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);return [ctx.getImageData(0,0,1,1).data[3],ctx.getImageData(208,108,1,1).data[3]];},[...await fs.readFile(png)]);assert.deepEqual(alpha,[0,255]);
        await field('boundaryRotationDegrees',90);await page.locator('#showSaveButton').click();await field('saveWidth',216);assert.equal(await page.locator('#saveHeight').inputValue(),'416');await close('saveModal');
        await page.locator('#boundary').selectOption('Square');await page.locator('#showOpenButton').click();await page.locator('#openFileInput').setInputFiles(png);await page.waitForFunction(()=>!document.getElementById('openModal').open);assert.equal(await page.locator('#boundary').inputValue(),'Ellipse');
        // Check actual reflected ellipse pixels against the independent CPU field evaluation.
        const cfg={...base,boundary:'Ellipse',boundaryWidth:8,boundaryHeight:4,boundaryRotationDegrees:23,phase:.7,colorMap:'viridis',reverseColor:false,minOverride:null,maxOverride:null,fuzzyLevel:24,yHeight:8,waves_list:base.waves_list.map(r=>({...r,waveform:'sine',frequency:.23}))};await load(cfg);
        const pixels=await page.locator('#mainCanvas').evaluate(c=>{const gl=c.getContext('webgl2'),samples=[];for(const [fx,fy]of [[.47,.46],[.53,.55],[.58,.43]]){const x=Math.floor(c.width*fx),y=Math.floor(c.height*fy),rgb=new Uint8Array(4);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgb);samples.push({x,y,rgb:[...rgb]});}return {width:c.width,height:c.height,samples,error:gl.getError()};});assert.equal(pixels.error,0);
        const scene=build_sources(cfg),range=sample_range(scene,cfg,pixels.width,pixels.height),transfer=v=>(v+1e-6)**(.01*cfg.fuzzyLevel),lo=transfer(range.min),hi=transfer(range.max),color=getMatplotlibColormap(0,1,cfg.colorMap,false,false);
        for(const pixel of pixels.samples){const p=screen_to_world(pixel.x+.5,pixels.height-pixel.y-.5,pixels.width,pixels.height,cfg),t=Math.max(0,Math.min(1,(transfer(Math.abs(evaluate_field(p,scene,cfg)))-lo)/Math.max(1e-6,hi-lo))),expected=color(t);assert.ok(expected.every((v,i)=>Math.abs(v-pixel.rgb[i])<=5));}
        await page.screenshot({path:path.join(output,'continuous-ellipse.png')});
        for(const cellShape of ['square','hexagon']) {
            const particle={...particle_defaults(),playing:false,boundary:'Ellipse',boundaryWidth:8,boundaryHeight:3,boundaryRotationDegrees:31,gridWidth:40,gridHeight:32,cellShape,starting_points:[{x:.2,y:.1,value:2}]};await load(particle);assert.equal(await page.locator('#boundary').inputValue(),'Ellipse');assert.equal(await page.locator('#rectangleDimensions').isVisible(),true);
            const d=grid_domain(particle);let expected=initial_state(particle,d);for(let n=0;n<4;n++)expected=step_cpu(expected,n,particle,d);
            const actual=await page.evaluate(async({cfg,url})=>{const {create_system}=await import(url),c=document.createElement('canvas'),system=create_system(c);try{system.reset(cfg);system.advance(4);return [...system.read_state()];}finally{system.dispose();}},{cfg:particle,url:origin+'/src/js/cellular_glsl.js'});assert.ok(expected.every((v,i)=>Math.abs(v-actual[i])<.002),cellShape+' ellipse GPU/CPU mismatch');
            await page.locator('#stepButton').click();await settle();await page.screenshot({path:path.join(output,cellShape+'-ellipse.png')});
        }
        await page.setViewportSize({width:390,height:844});await page.locator('#boundaryWidth').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'ellipse-mobile.png')});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
        await page.setViewportSize({width:1100,height:800});await page.locator('#showHelpButton').click();assert.equal(await page.locator('#appVersion').textContent(),version);await close('helpModal');const offline=await download('downloadAppButton');assert.equal(offline.item.suggestedFilename(),`Cymatics.art_${version}.html`);
        assert.deepEqual(errors,[]);console.log('PASS last-source removal and empty JSON reload, circle/line additions, ellipse controls and reflections in both modes, square/hex GPU agreement, rotated PNG crop/margin and restore, mobile layout and versioned download');console.log('Artifacts:',output);
    }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
