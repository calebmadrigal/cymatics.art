async function scene_tool(page,value){if(['pan','point','line','freehand'].includes(value))return page.locator(`[data-scene-tool="${value}"]`).click();await page.locator('[data-scene-tool="shape"]').click();await page.locator('#sceneShape').selectOption(value);}
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const root=path.resolve(__dirname,'..'),url=process.env.APP_URL||'http://127.0.0.1:8173/dist/index.html',output=await fs.mkdtemp(path.join(os.tmpdir(),'cymatics-scene-'));
 const {default_document}=await import('../src/js/settings.js'),{version}=require('../package.json');
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const errors=[];
 try{
  const page=await browser.newPage({viewport:{width:1250,height:950},acceptDownloads:true});page.on('pageerror',e=>errors.push(e.message));
  const doc=default_document();Object.assign(doc.particles,{gridWidth:48,gridHeight:48,playing:false,boundary:'Hexagon',boundaryWidth:8,boundaryHeight:6,boundaryRotationDegrees:90,waves_list:[...Array.from({length:6},(_,i)=>({...doc.particles.waves_list[0],x:3*Math.cos(i*Math.PI/3),y:3*Math.sin(i*Math.PI/3)})),{...doc.particles.waves_list[0],amplitude:3,frequency:.5}]});Object.assign(doc.continuous,{phaseMode:'fixed',boundary:'None'});
  await page.goto(url+'?config='+encodeURIComponent(JSON.stringify(doc)));await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 0');
  const visible=async(id,value)=>assert.equal(await page.locator('#'+id).isVisible(),value,id);
  const fill=async(id,value)=>page.locator('#'+id).fill(String(value));
  const change=async(id,value)=>{await fill(id,value);await page.locator('#'+id).dispatchEvent('change');};
  const category=async(value)=>page.locator(`[data-scene-category="${value}"]`).click(),tool=async(value)=>scene_tool(page,value);
  const items=async()=>page.locator('#sceneItems button').count();
  const canvasBounds=async()=>{await page.locator('#sceneCanvas').scrollIntoViewIfNeeded();return page.locator('#sceneCanvas').boundingBox();};
  async function json(){await page.locator('#showSaveButton').click();await page.locator('#saveType').selectOption('image');const event=page.waitForEvent('download');await page.locator('#saveJsonButton').click();const download=await event,file=path.join(output,'scene.json');await download.saveAs(file);await page.locator('#saveModal .close-modal').click();return JSON.parse(await fs.readFile(file,'utf8'));}
  await visible('sceneThumbnail',true);await visible('resonatorCanvas',false);await visible('boundary',false);await visible('startingPointsList',false);await visible('resonatorRotationDegrees',false);await visible('speed',true);await visible('steps',false);
  await change('speed',83);assert.equal(await page.locator('#speedDisplay').textContent(),'83');await page.locator('#advancedModeToggle').click();await visible('speed',true);await visible('steps',true);assert.equal(await page.locator('#speed').inputValue(),'83');
  await page.locator('#advancedModeToggle').click();await page.locator('#sceneThumbnail').click();assert.equal(await page.locator('#sceneStartingTab').isHidden(),true);assert.equal(await items(),7);
  await tool('point');await fill('sceneX',1);await fill('sceneY',2);await page.locator('#sceneAdd').click();assert.equal(await items(),8);await page.keyboard.press('Escape');assert.match(await page.locator('#sceneSummary').textContent(),/^7 wave sources/);
  await page.locator('#advancedModeToggle').click();await page.locator('#sceneThumbnail').click();assert.equal(await page.locator('#sceneStartingTab').isHidden(),false);
  await page.locator('#sceneClear').click();assert.equal(await items(),0);await page.locator('#sceneUndo').click();assert.equal(await items(),7);await page.locator('#sceneClear').click();
  await tool('Circle');await fill('sceneCount',6);await fill('sceneX',0);await fill('sceneY',0);await fill('sceneRadius',3);await fill('sceneRotation',90);await fill('sceneAmplitude',2);await fill('sceneFrequency',.75);await page.locator('#sceneAdd').click();assert.equal(await items(),6);
  await tool('line');await fill('sceneCount',3);await fill('sceneX',-2);await fill('sceneY',-1);await fill('sceneEndX',2);await fill('sceneEndY',-1);await page.locator('#sceneAdd').click();assert.equal(await items(),9);
  await page.locator('#sceneItems button').nth(8).click();assert.equal(await page.locator('#scenePlacementTitle').textContent(),'Selected source');await fill('sceneAmplitude',3);await page.locator('#sceneUpdate').click();
  await change('scene_resonatorRotationDegrees',20);await tool('freehand');await fill('sceneSpacing',1);
  let bounds=await canvasBounds();await page.mouse.move(bounds.x+bounds.width*.45,bounds.y+bounds.height*.46);await page.mouse.down();await page.mouse.move(bounds.x+bounds.width*.55,bounds.y+bounds.height*.46,{steps:8});await page.mouse.up();assert.ok(await items()>9,await page.locator('#sceneError').textContent());
  await category('walls');assert.equal(await items(),1);await tool('Pentagram');await fill('sceneRadius',2);await fill('sceneX',0);await fill('sceneY',0);await fill('sceneRotation',0);await page.locator('#sceneAdd').click();assert.equal(await items(),2);
  await tool('Heart');await fill('sceneRadius',7);await page.locator('#sceneOuterField').evaluate(el=>el.open=true);await page.locator('#sceneOuter').check();await page.locator('#sceneAdd').click();assert.equal(await items(),3);assert.match(await page.locator('#sceneItems button').nth(0).textContent(),/Hexagon$/);assert.match(await page.locator('#sceneItems button').nth(2).textContent(),/Heart.*Limits simulation/);
  await page.locator('#sceneUndo').click();assert.equal(await items(),2);assert.match(await page.locator('#sceneItems button').nth(0).textContent(),/Hexagon.*Limits simulation/);
  await tool('Heart');await fill('sceneRadius',1);await fill('sceneX',3);await page.locator('#sceneOuterField').evaluate(el=>el.open=true);await page.locator('#sceneOuter').uncheck();await page.locator('#sceneAdd').click();
  await page.locator('#sceneItems button').nth(2).click();await fill('sceneRotation',25);await page.locator('#sceneUpdate').click();
  await tool('freehand');bounds=await canvasBounds();await page.mouse.move(bounds.x+bounds.width*.35,bounds.y+bounds.height*.65);await page.mouse.down();await page.mouse.move(bounds.x+bounds.width*.42,bounds.y+bounds.height*.68,{steps:8});await page.mouse.move(bounds.x+bounds.width*.44,bounds.y+bounds.height*.63,{steps:8});await page.mouse.up();assert.equal(await items(),4);
  await tool('point');await fill('sceneX',-3);await fill('sceneY',2);await page.locator('#sceneAdd').click();assert.equal(await items(),5);
  await tool('line');await fill('sceneX',-3);await fill('sceneY',-3);await fill('sceneEndX',-3);await fill('sceneEndY',-1);await page.locator('#sceneAdd').click();assert.equal(await items(),6);
  await change('scene_reflectionPower',110);await change('scene_boundaryBorderColor','#081020');await change('scene_boundaryBorderWidth',3);
  await category('starting');await tool('line');await fill('sceneCount',4);await fill('sceneValue',-2);await fill('sceneX',-1);await fill('sceneY',1);await fill('sceneEndX',1);await fill('sceneEndY',1);await page.locator('#sceneAdd').click();assert.equal(await items(),4);
  await tool('Heart');await fill('sceneCount',10);await fill('sceneRadius',3);await fill('sceneX',0);await fill('sceneY',0);await fill('sceneValue',1);await page.locator('#sceneAdd').click();assert.equal(await items(),14);
  await tool('freehand');await fill('sceneSpacing',1);bounds=await canvasBounds();await page.mouse.move(bounds.x+bounds.width*.45,bounds.y+bounds.height*.5);await page.mouse.down();await page.mouse.move(bounds.x+bounds.width*.55,bounds.y+bounds.height*.5,{steps:8});await page.mouse.up();assert.ok(await items()>14);
  await change('scene_defaultValue',.01);await page.locator('#sceneApply').click();await visible('sceneModal',false);assert.equal(await page.locator('#errorBanner').isVisible(),false);
  const saved=await json();assert.equal(saved.particles.boundary,'Hexagon');assert.equal(saved.particles.walls_list.length,5);assert.equal(saved.particles.walls_list[0].shape,'Pentagram');assert.equal(saved.particles.walls_list[1].shape,'Heart');assert.equal(saved.particles.walls_list[1].rotation,25);assert.equal(saved.particles.reflectionPower,110);assert.equal(saved.particles.resonatorRotationDegrees,20);assert.equal(saved.particles.defaultValue,.01);assert.ok(saved.particles.starting_points.some(p=>p.value===-2));assert.equal(saved.particles.waves_list[8].amplitude,3);assert.equal(saved.particles.step,0);
  await page.locator('#sceneThumbnail').click();await category('walls');await page.locator('#sceneClear').click();await page.locator('#sceneModal [data-close]').click();assert.deepEqual((await json()).particles,saved.particles);
  await page.locator('#sceneThumbnail').click();await category('walls');await page.locator('#sceneItems').focus();await page.keyboard.press('End');await page.keyboard.press('Delete');assert.equal(await items(),5);await page.locator('#sceneUndo').click();assert.equal(await items(),6);await page.keyboard.press('Escape');
  // A freehand enclosure keeps its closing edge when a new shape becomes outer.
  await page.locator('#sceneThumbnail').click();await category('walls');await tool('freehand');await page.locator('#sceneOuterField').evaluate(el=>el.open=true);await page.locator('#sceneOuter').check();bounds=await canvasBounds();
  await page.mouse.move(bounds.x+bounds.width*.3,bounds.y+bounds.height*.3);await page.mouse.down();
  for(const [x,y]of [[.7,.3],[.7,.7],[.3,.7],[.3,.3]])await page.mouse.move(bounds.x+bounds.width*x,bounds.y+bounds.height*y,{steps:8});
  await page.mouse.up();assert.equal(await page.locator('#sceneError').textContent(),'');assert.equal(await items(),7);
  await tool('Heart');await fill('sceneX',0);await fill('sceneY',0);await fill('sceneRadius',8);await page.locator('#sceneOuterField').evaluate(el=>el.open=true);await page.locator('#sceneOuter').check();await page.locator('#sceneAdd').click();assert.equal(await items(),8);await page.locator('#sceneApply').click();
  const heart=await json();assert.equal(heart.particles.boundary,'Heart');const closed=heart.particles.walls_list.at(-1);assert.equal(closed.type,'stroke');assert.deepEqual(closed.points[0],closed.points.at(-1));
  await page.goto(url+'?config='+encodeURIComponent(JSON.stringify(saved)));await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 0');
  await page.locator('#modeToggle').click();await visible('sceneThumbnail',false);await visible('resonatorCanvas',true);await visible('boundary',true);await visible('resonatorRotationDegrees',true);assert.equal(await page.locator('#boundary option[value=Heart]').count(),0);await visible('speed',false); // continuous Fixed phase hides timing
  await page.locator('#modeToggle').click();assert.match(await page.locator('#sceneSummary').textContent(),/walls/);
  await page.locator('#showSaveButton').click();await page.locator('#saveType').selectOption('html');const pending=page.waitForEvent('download');await page.locator('#saveImageButton').click();const html=await pending,file=path.join(output,'scene.html');await html.saveAs(file);if(await page.locator('#saveModal').isVisible())await page.locator('#saveModal .close-modal').click();
  const offline=await browser.newPage({viewport:{width:1000,height:850}});offline.on('pageerror',e=>errors.push(e.message));await offline.goto(pathToFileURL(file).href);await offline.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 0');await offline.locator('#sceneThumbnail').click();await offline.locator(`[data-scene-category="walls"]`).click();assert.equal(await offline.locator('#sceneItems button').count(),6);await offline.close();
  await page.locator('#showHelpButton').click();assert.equal(await page.locator('#appVersion').textContent(),version);await page.locator('#helpModal .close-modal').click();
  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});mobile.on('pageerror',e=>errors.push(e.message));await mobile.goto(url+'?config='+encodeURIComponent(JSON.stringify(saved)));await mobile.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 0');
  for(const width of [320,390,767]){
   await mobile.setViewportSize({width,height:844});await mobile.locator('#sceneThumbnail').click();await mobile.locator(`[data-scene-category="walls"]`).click();await mobile.locator('#sceneItems button').nth(1).click();
   assert.ok(await mobile.locator('#sceneModal').evaluate(el=>el.scrollWidth<=el.clientWidth+1));assert.ok(await mobile.locator('#sceneForm').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   assert.equal(await mobile.locator('#sceneItems button').first().evaluate(el=>el.getBoundingClientRect().height),32);
   if(width===390){await mobile.locator('#sceneCanvas').scrollIntoViewIfNeeded();await mobile.screenshot({path:path.join(output,'scene-mobile.png')});}
   await mobile.keyboard.press('Escape');
  }
  await mobile.close();await page.locator('#sceneThumbnail').click();await category('walls');await page.locator('#sceneCanvas').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'scene-desktop.png')});await page.keyboard.press('Escape');
  // Direct module checks exercise the same WebGL solver against its CPU reference.
  const gpu=await browser.newPage();await gpu.goto('http://127.0.0.1:8173/README.md');
  const comparisons=await gpu.evaluate(async()=>{
   const {create_system}=await import('/src/js/cellular_glsl.js'),{default_config,validate_config,grid_domain,initial_state,step_cpu}=await import('/src/js/cellular.js');
   const results=[];
   for(const cellShape of ['square','hexagon'])for(const boundary of ['None','Binary Split','Rectangle','Pentagram','Hexagon','Heart','Freehand']){
    const surface=document.createElement('canvas');surface.width=64;surface.height=64;const system=create_system(surface);
    const cfg=validate_config({...default_config(),playing:false,cellShape,gridWidth:40,gridHeight:40,boundary,radius:5,boundaryRotationDegrees:17,boundaryPoints:boundary==='Freehand'?[{x:-4,y:-3},{x:4,y:-3},{x:3,y:3},{x:0,y:1},{x:-3,y:3}]:[],walls_list:[{type:'shape',shape:'Pentagram',radius:1.4,x:0,y:0,rotation:13,width:3,height:3,sides:5}],sourcePulsing:false,waves_list:[{x:0,y:0,amplitude:.3,frequency:.5,phase_multiplier:1,phase_offset:1,waveform:'sine'}],starting_points:[{x:2,y:1,value:.2},{x:-2,y:-2,value:-.3}],coupling:.8});
    const domain=grid_domain(cfg);let cpu=initial_state(cfg,domain);for(let step=0;step<10;step++)cpu=step_cpu(cpu,step,cfg,domain);system.reset(cfg);system.advance(10);system.draw(cfg);const actual=system.read_state();let error=0;for(let i=0;i<actual.length;i++)error=Math.max(error,Math.abs(actual[i]-cpu[i]));
    const gl=surface.getContext('webgl2');results.push({cellShape,boundary,error,glError:gl.getError()});system.dispose();
   }return results;
  });
  for(const result of comparisons){assert.equal(result.glError,0,JSON.stringify(result));assert.ok(result.error<.002,JSON.stringify(result));}
  console.log('GPU parity:',JSON.stringify(comparisons));assert.deepEqual(errors,[]);console.log('PASS Scene drawing, shapes, roles, editing, cancellation/undo, speed modes, save/offline, mobile and CPU/GPU reflections');console.log('Artifacts:',output);
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
