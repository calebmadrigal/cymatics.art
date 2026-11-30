const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
    const url=process.env.APP_URL||'http://127.0.0.1:8173/dist/index.html',origin=new URL(url).origin,output=await fs.mkdtemp(path.join(os.tmpdir(),'cymatics-borders-'));
    const {default_config}=await import('../src/js/cymatics.js'),{default_config:particle_defaults}=await import('../src/js/cellular.js');
    const {read_png_config}=await import('../src/js/png.js');
    const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try{
        const page=await browser.newPage({viewport:{width:1100,height:850},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
        await page.goto(url);await page.waitForFunction(()=>!!document.getElementById('renderStatus').textContent);assert.equal(await page.locator('#boundaryBorderColor').inputValue(),'#000000');assert.equal(await page.locator('#boundaryBorderWidth').inputValue(),'2');
        assert.deepEqual(await page.locator('section[aria-labelledby=boundaryHeading] [data-config]').evaluateAll(fields=>fields.slice(-2).map(field=>field.id)),['boundaryBorderColor','boundaryBorderWidth']);
        assert.equal(await page.locator('section[aria-labelledby=colorHeading] #boundaryBorderColor').count(),0);
        const cases=await page.evaluate(async origin=>{
            const {default_config,build_sources}=await import(origin+'/src/js/cymatics.js'),{default_config:particle_defaults}=await import(origin+'/src/js/cellular.js'),{create_renderer}=await import(origin+'/src/js/cymatics_glsl.js'),{create_system}=await import(origin+'/src/js/cellular_glsl.js');const results=[];
            for(const mode of ['continuous','particles'])for(const boundary of ['None','Binary Split','Circle','Ellipse','Triangle','Square','Rectangle','Pentagon','Hexagon','Septagon','Octagon','9-sides','10-sides','11-sides','12-sides','Custom',...(mode==='particles'?['Pentagram','Hexagram']:[])]){
                const c=document.createElement('canvas');c.width=c.height=128;const cfg={...(mode==='continuous'?default_config():particle_defaults()),boundary,boundaryWidth:7,boundaryHeight:3,radius:3.5,boundaryRotationDegrees:17,yHeight:10,gridWidth:32,gridHeight:32,defaultValue:1,smoothing:0,waves_list:[],minOverride:0,maxOverride:1,colorMap:'gray',reverseColor:mode==='continuous',backgroundColor:'#2c5678',boundaryBorderColor:'#000000'};
                const renderer=mode==='continuous'?create_renderer(c,{transparentOutside:true}):create_system(c,{transparentOutside:true});
                try{
                    const scene=mode==='continuous'?build_sources(cfg):null;if(mode==='particles')renderer.reset(cfg);renderer.draw(cfg,scene);const gl=renderer.gl,data=new Uint8Array(128*128*4);gl.readPixels(0,0,128,128,gl.RGBA,gl.UNSIGNED_BYTE,data);let partial=0,black=0;
                    for(let i=0;i<data.length;i+=4){if(data[i+3]>0&&data[i+3]<255)partial++;if(data[i+3]>16&&Math.max(data[i],data[i+1],data[i+2])<20)black++;}
                    renderer.draw({...cfg,boundaryBorderColor:'#ef2345'},scene);gl.readPixels(0,0,128,128,gl.RGBA,gl.UNSIGNED_BYTE,data);let colored=0;for(let i=0;i<data.length;i+=4)if(data[i+3]>16&&data[i]-data[i+1]>80&&data[i]-data[i+2]>60)colored++;
                    let hidden=0,thick=0;
                    for(const width of [0,8]){
                        renderer.draw({...cfg,boundaryBorderColor:'#ef2345',boundaryBorderWidth:width},scene);gl.readPixels(0,0,128,128,gl.RGBA,gl.UNSIGNED_BYTE,data);let count=0;
                        for(let i=0;i<data.length;i+=4)if(data[i+3]>16&&data[i]-data[i+1]>80&&data[i]-data[i+2]>60)count++;
                        if(width===0)hidden=count;else thick=count;
                    }
                    results.push({mode,boundary,partial,black,colored,hidden,thick,error:gl.getError()});
                }finally{renderer.dispose();}
            }
            return results;
        },origin);
        for(const c of cases){assert.equal(c.error,0,JSON.stringify(c));assert.equal(c.hidden,0,JSON.stringify(c));if(c.boundary==='None'){assert.equal(c.partial,0);assert.equal(c.colored,0);}else{assert.ok(c.partial>0,JSON.stringify(c));assert.ok(c.black>0,JSON.stringify(c));assert.ok(c.colored>0,JSON.stringify(c));assert.ok(c.thick>c.colored,JSON.stringify(c));}}
        console.log('PASS smooth black and configurable-color borders on every boundary in both renderers, including zero/hidden and thicker widths, star notches and transparent edges');
        for(const [mode,base]of [['continuous',default_config()],['particles',particle_defaults()]]){
            const cfg={...base,boundary:'Ellipse',boundaryWidth:7,boundaryHeight:3,phaseMode:'fixed',playing:false,gridWidth:32,gridHeight:32,yHeight:10};delete cfg.boundaryBorderColor;delete cfg.boundaryBorderWidth;
            await page.goto(url+'?config='+encodeURIComponent(JSON.stringify(cfg)));await page.waitForFunction(()=>!!document.getElementById('renderStatus').textContent);assert.equal(await page.locator('#boundaryBorderColor').inputValue(),'#000000');
            if(mode==='particles'){await page.locator('#stepButton').click();await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 1');}
            await page.locator('#boundaryBorderColor').evaluate(input=>{input.value='#ef2345';input.dispatchEvent(new Event('input',{bubbles:true}));});
            if(mode==='particles')assert.equal(await page.locator('#renderStatus').textContent(),'Step: 1');
            await page.locator('#boundaryBorderWidth').fill('0');await page.locator('#boundaryBorderWidth').press('Tab');
            await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
            const redPreview=await page.locator('#resonatorCanvas').evaluate(c=>{const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let count=0;for(let i=0;i<data.length;i+=4)if(data[i]-data[i+1]>70&&data[i]-data[i+2]>60)count++;return count;});assert.equal(redPreview,0);
            if(mode==='particles')assert.equal(await page.locator('#renderStatus').textContent(),'Step: 1');
            await page.locator('#showShareButton').click();const shared=JSON.parse(new URL(await page.locator('#shareURL').inputValue()).searchParams.get('config'));assert.equal(shared[mode].boundaryBorderColor,'#ef2345');assert.equal(shared[mode].boundaryBorderWidth,0);await page.locator('#shareModal .close-modal').click();
            await page.locator('#showSaveButton').click();await page.locator('#saveWidth').fill('240');await page.locator('#saveWidth').press('Tab');const pending=page.waitForEvent('download');await page.locator('#saveImageButton').click();const file=path.join(output,mode+'-border.png');await(await pending).saveAs(file);const saved=await read_png_config(new Blob([await fs.readFile(file)]));assert.equal(saved[mode].boundaryBorderColor,'#ef2345');assert.equal(saved[mode].boundaryBorderWidth,0);
            const alpha=await page.evaluate(async bytes=>{const image=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'})),c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);const data=ctx.getImageData(0,0,c.width,c.height).data;let partial=0;for(let i=3;i<data.length;i+=4)if(data[i]>0&&data[i]<255)partial++;return {partial,corner:data[3]};},[...await fs.readFile(file)]);assert.ok(alpha.partial>0);assert.equal(alpha.corner,0);
            await page.screenshot({path:path.join(output,mode+'-border.png-screen.png')});
        }
        assert.deepEqual(errors,[]);console.log('PASS Boundary control placement, legacy defaults, zero-width preview, view-only edits, Share/PNG width persistence and exported antialiasing');console.log('Artifacts:',output);
    }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
