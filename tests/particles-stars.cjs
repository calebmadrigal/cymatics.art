// Serve the particle project root, including its source modules.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
    const root=path.resolve(__dirname,'..'),url=process.env.APP_URL||'http://127.0.0.1:8173/dist/index.html',origin=new URL(url).origin;
    const {default_config}=await import(pathToFileURL(root+'/src/js/cellular.js'));
    const {boundary_geometry}=await import(pathToFileURL(root+'/src/js/geometry.js'));
    const {read_png_config}=await import(pathToFileURL(root+'/src/js/png.js'));
    const output=await fs.mkdtemp(path.join(os.tmpdir(),'particle-stars-'));
    const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try {
        const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
        const base={...default_config(),playing:false,advanced:true,waves_list:[],defaultValue:.5,colorMap:'gray',reverseColor:false,smoothing:0,gridWidth:96,gridHeight:96,radius:4,yHeight:10,backgroundColor:'#123456',boundaryRotationDegrees:23};
        for(const [shape,count] of [['Pentagram',5],['Hexagram',6]]) {
            const cfg={...base,boundary:shape},geometry=boundary_geometry(cfg);
            await page.goto(url+'?config='+encodeURIComponent(JSON.stringify(cfg)));await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 0');
            assert.equal(await page.locator('#boundary').inputValue(),shape);assert.equal(await page.locator('#gridWidth').getAttribute('max'),null);assert.equal(await page.locator('#gridHeight').getAttribute('max'),null);
            const points=[{x:0,y:0,inside:true}];
            for(let i=0;i<count;i++){
                const tip=geometry.vertices[i*2],angle=Math.PI/2+23*Math.PI/180+Math.PI*(i*2+1)/count;
                points.push({x:tip.x*.8,y:tip.y*.8,inside:true},{x:cfg.radius*.8*Math.cos(angle),y:cfg.radius*.8*Math.sin(angle),inside:false});
            }
            const pixels=await page.locator('#mainCanvas').evaluate((canvas,{points,cfg})=>{
                const gl=canvas.getContext('webgl2');return points.map(p=>{const pixel=new Uint8Array(4),x=Math.floor(canvas.width/2+p.x*canvas.height/cfg.yHeight),y=Math.floor(canvas.height/2+p.y*canvas.height/cfg.yHeight);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);return [...pixel];});
            },{points,cfg});
            pixels.forEach((pixel,i)=>{const expected=points[i].inside?[128,128,128]:[18,52,86];assert.ok(expected.every((v,j)=>Math.abs(v-pixel[j])<=3),shape+': '+JSON.stringify({point:points[i],pixel}));});
            await page.screenshot({path:path.join(output,shape+'-desktop.png')});
            await page.locator('#showSaveButton').click();assert.equal(await page.locator('#cropBoundary').isChecked(),true);
            await page.locator('#cropMargin').fill('8');await page.locator('#cropMargin').press('Tab');await page.locator('#saveWidth').fill('240');await page.locator('#saveWidth').press('Tab');
            const pending=page.waitForEvent('download');await page.locator('#saveImageButton').click();const file=path.join(output,shape+'.png');await(await pending).saveAs(file);
            const pngCfg=(await read_png_config(new Blob([await fs.readFile(file)]))).particles;assert.equal(pngCfg.boundary,shape);
            const alpha=await page.evaluate(async({bytes,points,cfg})=>{
                const image=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'})),canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
                return points.map(p=>{const x=Math.floor(canvas.width/2+(p.x-cfg.xCenter)*canvas.height/cfg.yHeight),y=Math.floor(canvas.height/2-(p.y-cfg.yCenter)*canvas.height/cfg.yHeight);return ctx.getImageData(x,y,1,1).data[3];});
            },{bytes:[...await fs.readFile(file)],points,cfg:pngCfg});
            alpha.forEach((a,i)=>assert.equal(a,points[i].inside?255:0,shape+': alpha at '+JSON.stringify(points[i])));
            await page.locator('#boundary').selectOption('None');await page.locator('#showOpenButton').click();await page.locator('#openFileInput').setInputFiles(file);await page.waitForFunction(()=>!document.getElementById('openModal').open);assert.equal(await page.locator('#boundary').inputValue(),shape);
            await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);await page.screenshot({path:path.join(output,shape+'-mobile.png')});await page.setViewportSize({width:1280,height:900});
            console.log('PASS '+shape+': center/arms/notches render correctly, crop transparency follows outline, PNG restoration and mobile layout');
        }
        const allocation=await page.evaluate(async({url,cfg})=>{
            const {create_system}=await import(url),canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;const system=create_system(canvas);
            try {
                system.reset(cfg);system.advance(3);const before=[...system.read_state()],maximum=system.gl.getParameter(system.gl.MAX_TEXTURE_SIZE);let error='';
                try{system.reset({...cfg,gridWidth:maximum+1});}catch(e){error=e.message;}
                if(!error.includes('maximum'))throw new Error('Expected hardware limit error');
                if(system.step!==3||JSON.stringify([...system.read_state()])!==JSON.stringify(before))throw new Error('Rejected resize changed the simulation');
                const original=system.gl.texImage2D.bind(system.gl);system.gl.texImage2D=()=>{throw new RangeError('Injected allocation failure');};let memoryError='';
                try{system.reset({...cfg,gridWidth:128});}catch(e){memoryError=e.message;}finally{system.gl.texImage2D=original;}
                if(!memoryError.includes('memory'))throw new Error('Expected allocation error');
                if(system.step!==3||JSON.stringify([...system.read_state()])!==JSON.stringify(before))throw new Error('Allocation failure changed the simulation');
                system.reset({...cfg,gridWidth:2048,gridHeight:32});system.advance();if(system.domain.width!==2048||system.step!==1||system.gl.getError())throw new Error('Large-side grid failed');
                return {maximum,error,memoryError};
            }finally{system.dispose();}
        },{url:origin+'/src/js/cellular_glsl.js',cfg:{...base,gridWidth:32,gridHeight:32,boundary:'Pentagram'}});
        // The real form must reject an unsupported dimension without clearing state.
        const oldWidth=await page.locator('#gridWidth').inputValue();await page.locator('#stepButton').click();await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 1');
        await page.locator('#gridWidth').fill(String(allocation.maximum+1));await page.locator('#gridWidth').press('Tab');assert.equal(await page.locator('#gridWidth').inputValue(),oldWidth);assert.equal(await page.locator('#renderStatus').textContent(),'Step: 1');assert.equal(await page.locator('#errorBanner').isVisible(),false);
        assert.deepEqual(errors,[]);console.log('PASS no fixed grid cap, 2048-cell side, hardware-limit rejection and allocation-failure rollback');console.log('Artifacts:',output);
    }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
