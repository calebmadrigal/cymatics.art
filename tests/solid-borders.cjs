const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const url=process.env.APP_URL||'http://127.0.0.1:8173/dist/index.html',output=await fs.mkdtemp(path.join(os.tmpdir(),'cymatics-solid-borders-')),{default_document}=await import('../src/js/settings.js');
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const errors=[];
 try{
  const page=await browser.newPage({viewport:{width:1100,height:850}});page.on('pageerror',e=>errors.push(e.message));
  const doc=default_document();Object.assign(doc.particles,{playing:false,gridWidth:32,gridHeight:32});Object.assign(doc.continuous,{phaseMode:'fixed',boundary:'None'});
  await page.goto(url+'?config='+encodeURIComponent(JSON.stringify(doc)));await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 0');
  for(const width of [1100,390,320]){
   await page.setViewportSize({width,height:850});await page.locator('#backgroundColor').scrollIntoViewIfNeeded();
   const layout=await page.locator('#backgroundColor').evaluate(input=>{const box=input.getBoundingClientRect(),label=document.querySelector('label[for=backgroundColor]').getBoundingClientRect(),toggle=document.getElementById('reverseColor').getBoundingClientRect();return {width:box.width,height:box.height,toggleWidth:toggle.width,toggleHeight:toggle.height,aligned:Math.abs((box.top+box.height/2)-(label.top+label.height/2))<1,left:box.left,labelRight:label.right};});
   assert.equal(layout.width,layout.toggleWidth);assert.equal(layout.height,layout.toggleHeight);assert.equal(layout.aligned,true);assert.ok(layout.left>layout.labelRight);
  }
  await page.setViewportSize({width:1100,height:850});await page.locator('#backgroundColor').evaluate(input=>{input.value='#2c5678';input.dispatchEvent(new Event('input',{bubbles:true}));});assert.equal(await page.locator('#backgroundColor').inputValue(),'#2c5678');
  await page.locator('#editSceneButton').click();await page.locator('#sceneItems button').first().click();assert.equal(await page.locator('#sceneOffset').evaluate(input=>input.parentElement.firstChild.textContent),'Phase offset (rad)');await page.keyboard.press('Escape');
  await page.locator('#modeToggle').click();await page.locator('#addResonatorButton').click();assert.equal(await page.locator('#edit_phase_offset').evaluate(input=>input.parentElement.firstChild.textContent),'Phase Offset (rad)');await page.keyboard.press('Escape');
  // Inspect wall bodies, both stroke edges, alpha and clipping in the real renderer.
  const results=await page.evaluate(async()=>{
   const {create_system}=await import('/src/js/cellular_glsl.js'),{default_config}=await import('/src/js/cellular.js'),{SCENE_SHAPES}=await import('/src/js/shapes.js');
   const items=[{type:'point',x:0,y:0},{type:'line',x1:0,y1:-2,x2:0,y2:2},{type:'stroke',points:[{x:-1,y:-1},{x:0,y:0},{x:1,y:-1}]},...SCENE_SHAPES.map(shape=>({type:'shape',shape,x:0,y:0,radius:2,width:4,height:3,rotation:13,sides:7}))];let results=[];
   for(const transparentOutside of [false,true]){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=320;const system=create_system(canvas,{transparentOutside});
    for(const item of items){
     const cfg={...default_config(),boundary:'Rectangle',boundaryWidth:8,boundaryHeight:8,boundaryRotationDegrees:0,gridWidth:32,gridHeight:32,yHeight:10,waves_list:[],starting_points:[],walls_list:[item],defaultValue:1,colorMap:'gray',reverseColor:false,smoothing:0,minOverride:0,maxOverride:1,backgroundColor:'#2c5678',boundaryBorderColor:'#ef2345'};system.reset(cfg);
     const capsule=system.domain.interior.capsules[0],center={x:(capsule.ax+capsule.bx)/2,y:(capsule.ay+capsule.by)/2};
     const pixel=point=>{const data=new Uint8Array(4);system.gl.readPixels(Math.floor((point.x/10+.5)*320),Math.floor((point.y/10+.5)*320),1,1,system.gl.RGBA,system.gl.UNSIGNED_BYTE,data);return [...data];};
     let counts=[];for(const width of [0,2,6]){
      system.draw({...cfg,boundaryBorderWidth:width});const body=pixel(center),outside=pixel({x:4.5,y:0});let red=0,partial=0;const data=new Uint8Array(320*320*4);system.gl.readPixels(0,0,320,320,system.gl.RGBA,system.gl.UNSIGNED_BYTE,data);for(let i=0;i<data.length;i+=4){if(data[i]-data[i+1]>80&&data[i]-data[i+2]>60)red++;if(data[i+3]>0&&data[i+3]<255)partial++;}
      counts.push({width,body,outside,red,partial});
     }
     results.push({type:item.shape||item.type,transparentOutside,counts,error:system.gl.getError()});
    }
    system.dispose();
   }return results;
  });
  for(const result of results){
   assert.equal(result.error,0,JSON.stringify(result));const [hidden,normal,thick]=result.counts;
   assert.equal(hidden.red,0,JSON.stringify(result));for(const render of [normal,thick]){assert.deepEqual(render.body,[239,35,69,255],JSON.stringify(result));assert.equal(render.outside[3],result.transparentOutside?0:255);if(!result.transparentOutside)assert.deepEqual(render.outside,[44,86,120,255]);}
   if(result.transparentOutside){assert.equal(hidden.body[3],0);assert.ok(normal.partial>0);}else assert.deepEqual(hidden.body,[44,86,120,255]);assert.ok(thick.red>normal.red,JSON.stringify(result));
  }
  assert.deepEqual(errors,[]);console.log(`PASS compact color control on desktop/mobile, shortened phase labels, and solid bodies/edges for ${results.length} opaque/transparent wall cases`);console.log('Artifacts:',output);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
