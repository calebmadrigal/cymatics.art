// Serve the project root and provide Playwright/Chromium as for tests/browser.cjs.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
    const root=path.resolve(__dirname,'..'),url=process.env.APP_URL||'http://127.0.0.1:8173/dist/index.html',origin=new URL(url).origin;
    const {default_config,grid_domain,initial_state,step_cpu,preset_hex_kernel,decode_snapshot}=await import(pathToFileURL(root+'/src/js/cellular.js'));
    const {read_png_config}=await import(pathToFileURL(root+'/src/js/png.js'));
    const output=await fs.mkdtemp(path.join(os.tmpdir(),'particle-hex-'));
    const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try {
        const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
        const base={...default_config(),playing:false,advanced:true,gridWidth:32,gridHeight:32};
        async function load(cfg){await page.goto(url+'?config='+encodeURIComponent(JSON.stringify(cfg)));await page.waitForFunction(()=>document.getElementById('renderStatus').textContent.startsWith('Step: '));assert.equal(await page.locator('#errorBanner').isVisible(),false);}
        async function close(id){await page.locator('#'+id+' .close-modal').click();}
        async function field(id,value){await page.locator('#'+id).fill(String(value));await page.locator('#'+id).press('Tab');}
        async function snapshot(){await page.locator('#showSaveButton').click();const pending=page.waitForEvent('download');await page.locator('#saveJsonButton').click();const file=path.join(output,'state-'+Date.now()+'.json');await(await pending).saveAs(file);await close('saveModal');return JSON.parse(await fs.readFile(file,'utf8')).particles;}
        await load(base);assert.equal(await page.locator('#cellShapeToggle').getAttribute('aria-checked'),'false');assert.equal(await page.locator('#squareKernelDimensions').isVisible(),true);assert.equal(await page.locator('#hexKernelDimensions').isVisible(),false);
        await page.locator('#cellRule').selectOption('Custom');await page.locator('#editKernelButton').click();assert.equal(await page.locator('#kernelGrid input').count(),25);
        await page.locator('#kernelGrid input').first().fill('.31');await page.locator('#kernelForm .primary').click();let cfg=await snapshot();assert.equal(cfg.custom_kernel[20],.31);
        await page.locator('#cellShapeToggle').click();assert.equal(await page.locator('#squareKernelDimensions').isVisible(),false);assert.equal(await page.locator('#hexKernelDimensions').isVisible(),true);assert.equal(await page.locator('#kernelRadius').inputValue(),'1');assert.match(await page.locator('#kernelSummary').textContent(),/7 hexagons/);
        await page.locator('#editKernelButton').click();assert.equal(await page.locator('#kernelGrid input').count(),7);assert.deepEqual(await page.locator('.hex-kernel-row').evaluateAll(rows=>rows.map(row=>row.querySelectorAll('input').length)),[2,3,2]);
        const boxes=await page.locator('#kernelGrid input').evaluateAll(inputs=>inputs.map(input=>{const b=input.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2,center:input.classList.contains('kernel-center')};})),center=boxes.find(p=>p.center),distances=boxes.filter(p=>!p.center).map(p=>Math.hypot(p.x-center.x,p.y-center.y));assert.ok(distances.every(distance=>Math.abs(distance-82)<1));
        await page.screenshot({path:path.join(output,'hex-editor-desktop.png')});await page.locator('#kernelGrid input[data-kernel-index="0"]').fill('.5');await page.locator('#kernelGrid input.kernel-center').fill('-5.5');await page.locator('#kernelForm .primary').click();cfg=await snapshot();assert.equal(cfg.cellShape,'hexagon');assert.equal(cfg.custom_hex_kernel[0],.5);assert.equal(cfg.custom_hex_kernel[3],-5.5);assert.equal(cfg.custom_kernel[20],.31);
        await page.locator('#cellShapeToggle').click();await page.locator('#editKernelButton').click();assert.equal(await page.locator('#kernelGrid input[data-kernel-index="20"]').inputValue(),'.31'.replace(/^\./,'0.'));await close('kernelModal');await page.locator('#cellShapeToggle').click();
        await field('kernelRadius',2);assert.match(await page.locator('#kernelSummary').textContent(),/19 hexagons/);await page.locator('#editKernelButton').click();assert.equal(await page.locator('#kernelGrid input').count(),19);assert.deepEqual(await page.locator('.hex-kernel-row').evaluateAll(rows=>rows.map(row=>row.querySelectorAll('input').length)),[3,4,5,4,3]);await close('kernelModal');
        await page.locator('#stepButton').click();await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 1');const before=await snapshot();
        await page.locator('#editKernelButton').click();await page.locator('#kernelGrid input').first().fill('3');await page.keyboard.press('Escape');const cancelled=await snapshot();assert.deepEqual(cancelled.custom_hex_kernel,before.custom_hex_kernel);assert.deepEqual(cancelled.snapshot,before.snapshot);assert.equal(cancelled.step,1);
        await page.locator('#editKernelButton').click();await page.locator('#kernelGrid input').first().fill('2');await page.locator('#kernelForm .primary').click();await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 0');const applied=await snapshot();assert.equal(applied.custom_hex_kernel[16],2);
        await page.setViewportSize({width:390,height:844});await field('kernelRadius',1);await page.locator('#editKernelButton').click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);await page.screenshot({path:path.join(output,'hex-editor-mobile.png')});
        const input=page.locator('#kernelGrid input.kernel-center');await input.hover();await page.mouse.down();await page.mouse.move(1,1);await page.mouse.up();assert.equal(await page.locator('#kernelModal').isVisible(),true);await close('kernelModal');await page.setViewportSize({width:1280,height:900});
        console.log('PASS Cell Shape switch, 7/19-cell hexagonal editor geometry, separate square/hex values, Apply/Cancel and mobile modal behavior');
        const cases=[['None',1,'Circular ripples'],['Circle',2,'Circular ripples'],['Rectangle',2,'Gaussian diffusion'],['Pentagram',1,'Circular ripples'],['Hexagram',2,'Custom']];
        for(const[boundary,radius,rule]of cases){
            const cfg={...base,cellShape:'hexagon',boundary,boundaryRotationDegrees:19,kernelRadius:radius,cellRule:rule,custom_hex_kernel:preset_hex_kernel('Circular ripples',radius),starting_points:[{x:.37,y:.21,value:1.3}]};cfg.waves_list=cfg.waves_list.map((r,i)=>({...r,phase_offset:.31+i*.4}));
            const d=grid_domain(cfg);let expected=initial_state(cfg,d);for(let n=0;n<5;n++)expected=step_cpu(expected,n,cfg,d);
            const actual=await page.evaluate(async({url,cfg})=>{const{create_system}=await import(url),canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;const system=create_system(canvas);try{system.reset(cfg);system.advance(5);const data=[...system.read_state()];if(system.gl.getError())throw new Error('WebGL error');return data;}finally{system.dispose();}},{url:origin+'/src/js/cellular_glsl.js',cfg});
            let delta=0;for(let i=0;i<expected.length;i++)delta=Math.max(delta,Math.abs(expected[i]-actual[i]));assert.ok(delta<.002,`${boundary}/${rule}/R${radius}: difference ${delta}`);
        }
        console.log('PASS GPU/CPU hexagonal agreement for multiple radii, diffusion, custom kernels and convex/star boundaries');
        const tile=await page.evaluate(async({url,cfg})=>{
            const{create_system}=await import(url),canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;const system=create_system(canvas);
            try{system.reset(cfg);const view={...cfg,yHeight:4*system.domain.cellSize};system.draw(view);const samples=[[0,0,true],[.46,0,true],[0,.53,true],[.55,0,false],[.4,.45,false]];return samples.map(([x,y,inside])=>{const pixel=new Uint8Array(4);system.gl.readPixels(Math.floor(128+x*64),Math.floor(128+y*64),1,1,system.gl.RGBA,system.gl.UNSIGNED_BYTE,pixel);return{pixel:[...pixel],inside};});}finally{system.dispose();}
        },{url:origin+'/src/js/cellular_glsl.js',cfg:{...base,cellShape:'hexagon',boundary:'None',waves_list:[],starting_points:[{x:0,y:0,value:1}],colorMap:'gray',reverseColor:false,smoothing:0}});tile.forEach(({pixel,inside})=>assert.equal(pixel[0],inside?255:0));
        console.log('PASS unsmoothed rendering shows actual hexagonal cell regions');
        await load({...base,cellShape:'hexagon',gridWidth:64,gridHeight:64,boundary:'Pentagram',kernelRadius:2,custom_hex_kernel:preset_hex_kernel('Circular ripples',2)});for(let n=1;n<=3;n++){await page.locator('#stepButton').click();await page.waitForFunction(n=>document.getElementById('renderStatus').textContent==='Step: '+n,n);}
        const saved=await snapshot();await page.locator('#showShareButton').click();const sharedDocument=JSON.parse(new URL(await page.locator('#shareURL').inputValue()).searchParams.get('config')),shared=sharedDocument.particles;assert.equal(shared.cellShape,'hexagon');assert.equal(shared.kernelRadius,2);await close('shareModal');await load(sharedDocument);await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 3');const replay=await snapshot();assert.deepEqual(replay.snapshot,saved.snapshot);
        await page.locator('#showSaveButton').click();await field('saveWidth',160);const pending=page.waitForEvent('download');await page.locator('#saveImageButton').click();const image=path.join(output,'hex-state.png');await(await pending).saveAs(image);const pngCfg=(await read_png_config(new Blob([await fs.readFile(image)]))).particles;assert.equal(pngCfg.cellShape,'hexagon');assert.equal(pngCfg.kernelRadius,2);assert.deepEqual(decode_snapshot(pngCfg.snapshot),decode_snapshot(saved.snapshot));
        await page.locator('#cellShapeToggle').click();await page.locator('#showOpenButton').click();await page.locator('#openFileInput').setInputFiles(image);await page.waitForFunction(()=>!document.getElementById('openModal').open);assert.equal(await page.locator('#cellShapeToggle').getAttribute('aria-checked'),'true');assert.equal(await page.locator('#kernelRadius').inputValue(),'2');
        assert.deepEqual(errors,[]);console.log('PASS hexagonal Share replay and complete PNG topology/state restoration');console.log('Artifacts:',output);
    }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
