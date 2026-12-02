// Serve the repository root, then run against its built single-file app.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const url=process.env.APP_URL||'http://127.0.0.1:8173/dist/index.html',output=await fs.mkdtemp(path.join(os.tmpdir(),'cymatics-freehand-'));
 const {default_config}=await import('../src/js/cellular.js'),{default_config:continuous_defaults}=await import('../src/js/cymatics.js');
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1100,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const cfg={...default_config(),playing:false,waves_list:default_config().waves_list.slice(0,2),gridWidth:48,gridHeight:48,boundary:'Square',radius:6,resonatorRotationDegrees:90,walls_list:[{type:'line',x1:0,y1:-2,x2:0,y2:2}]};
  async function load(config){await page.goto(url+(config?'?config='+encodeURIComponent(JSON.stringify(config)):''));await page.waitForFunction(()=>!!document.getElementById('renderStatus').textContent);}
  async function state(){await page.locator('#showShareButton').click();const doc=JSON.parse(new URL(await page.locator('#shareURL').inputValue()).searchParams.get('config'));await page.locator('#shareModal .close-modal').click();return doc;}
  async function open(){await page.locator('#addResonatorButton').click();await page.locator('#sourcePattern').selectOption('freehand');await page.locator('#sourceDrawCanvas').scrollIntoViewIfNeeded();assert.equal(await page.locator('#sourceCountField').isVisible(),false);assert.equal(await page.locator('#sourceCenter').isVisible(),false);}
  async function box(){await page.locator('#sourceDrawCanvas').scrollIntoViewIfNeeded();return page.locator('#sourceDrawCanvas').boundingBox();}
  async function stroke(){const b=await box();await page.mouse.move(b.x+b.width*.3,b.y+b.height*.55);await page.mouse.down();await page.mouse.move(b.x+b.width*.7,b.y+b.height*.55,{steps:30});await page.mouse.up();}
  async function count(){const text=await page.locator('#sourceDrawBudget').textContent();assert.match(text,/new sources/);return Number(text.match(/^\d+/)[0]);}
  async function preview(){return page.locator('#sourceDrawCanvas').evaluate(c=>{let n=0;const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=0;i<d.length;i++)n=(n+d[i]*(i%17+1))%1000000007;return n;});}
  // Continuous freehand shares the editor while preserving waveforms, phase, and particle settings.
  const continuous={...continuous_defaults(),phaseMode:'fixed',waves_list:continuous_defaults().waves_list.slice(0,2),phase:.7,boundary:'Binary Split',radius:6,resonatorRotationDegrees:37};
  await load(continuous);const continuousBefore=await state();await open();assert.equal(await page.locator('#sourceFreehandOption').evaluate(o=>!o.hidden&&!o.disabled),true);assert.equal(await page.locator('#edit_waveform').isVisible(),true);
  await page.locator('#sourceSpacing').fill('1');await stroke();assert.ok(await count()>1);await page.locator('#resonatorModal [data-close]').click();assert.deepEqual((await state()).continuous,continuousBefore.continuous);
  await open();await stroke();let continuousBox=await box();const clickX=continuousBox.x+continuousBox.width*.55,clickY=continuousBox.y+continuousBox.height*.3;
  await page.mouse.click(clickX,clickY);const continuousCount=await count();
  const continuousScale=(continuousBox.height-2)/(2*continuous.radius*1.2),expectedWorld={x:(clickX-continuousBox.x-continuousBox.width/2)/continuousScale,y:(continuousBox.y+continuousBox.height/2-clickY)/continuousScale};
  for(const [key,value]of Object.entries({edit_amplitude:2.5,edit_frequency:1.25,edit_phase_multiplier:-.5,edit_phase_offset:1.2}))await page.locator('#'+key).fill(String(value));await page.locator('#edit_waveform').selectOption('square');
  await page.locator('#sourceDrawCanvas').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'drawing-continuous-desktop.png')});await page.locator('#sourceApplyButton').click();assert.equal(await page.locator('#resonatorModal').isVisible(),false);
  const continuousSaved=await state(),continuousSources=continuousSaved.continuous.waves_list;assert.equal(continuousSources.length,continuous.waves_list.length+continuousCount);assert.deepEqual(continuousSources.slice(0,2),continuous.waves_list);assert.deepEqual(continuousSaved.particles,continuousBefore.particles);
  assert.equal(continuousSaved.continuous.phase,.7);assert.equal(continuousSaved.continuous.boundary,'Binary Split');
  for(const r of continuousSources.slice(2)){assert.equal(r.waveform,'square');assert.equal(r.amplitude,2.5);assert.equal(r.frequency,1.25);assert.equal(r.phase_multiplier,-.5);assert.equal(r.phase_offset,1.2);}
  const lastContinuous=continuousSources.at(-1),angle=continuous.resonatorRotationDegrees*Math.PI/180;
  assert.ok(Math.abs(lastContinuous.x*Math.cos(angle)-lastContinuous.y*Math.sin(angle)-expectedWorld.x)<1e-5);assert.ok(Math.abs(lastContinuous.x*Math.sin(angle)+lastContinuous.y*Math.cos(angle)-expectedWorld.y)<1e-5);
  await load(continuousSaved);assert.equal(await page.locator('#resonatorsList option').count(),continuousSources.length);await page.locator('#modeToggle').click();await page.locator('#modeToggle').click();assert.deepEqual((await state()).continuous.waves_list,continuousSources);
  await open();await page.locator('#sourceDrawCanvas').click();await page.keyboard.press('Escape');assert.deepEqual((await state()).continuous.waves_list,continuousSources);

  await load(cfg);for(let i=0;i<3;i++){await page.locator('#stepButton').click();await page.waitForFunction(n=>document.getElementById('renderStatus').textContent==='Step: '+n,i+1);}assert.equal(await page.locator('#renderStatus').textContent(),'Step: 3');const before=await state();
  await open();assert.equal(await page.locator('#sourceApplyButton').isDisabled(),true);const emptyPreview=await preview();await page.locator('#sourceSpacing').fill('1');await stroke();const drawn=await count();assert.ok(drawn>=6&&drawn<=15);assert.notEqual(await preview(),emptyPreview);
  await page.locator('#sourceSpacing').fill('2');assert.ok(await count()<drawn);await page.locator('#sourceSpacing').fill('1');assert.equal(await count(),drawn);
  let b=await box();await page.mouse.click(b.x+b.width*.55,b.y+b.height*.3);assert.equal(await count(),drawn+1);await page.locator('#sourceDrawUndo').click();assert.equal(await count(),drawn);
  await page.locator('#sourceDrawClear').click();assert.equal(await count(),0);assert.equal(await page.locator('#sourceApplyButton').isDisabled(),true);
  // A cancelled pointer gesture never creates a source.
  b=await box();await page.locator('#sourceDrawCanvas').evaluate(c=>c.addEventListener('pointerdown',e=>window.testPointerId=e.pointerId,{once:true}));await page.mouse.move(b.x+b.width*.4,b.y+b.height*.4);await page.mouse.down();await page.locator('#sourceDrawCanvas').evaluate(c=>c.dispatchEvent(new PointerEvent('pointercancel',{pointerId:window.testPointerId})));await page.mouse.up();assert.equal(await count(),0);
  await stroke();b=await box();const click={x:b.x+b.width*.55,y:b.y+b.height*.3};await page.mouse.click(click.x,click.y);const total=await count();
  const extent=cfg.radius*1.2,scale=(b.height-2)/(2*extent),world={x:(click.x-b.x-b.width/2)/scale,y:(b.y+b.height/2-click.y)/scale};
  await page.locator('#sourceSpacing').fill('.01');assert.match(await page.locator('#sourceDrawBudget').textContent(),/exceeds/);assert.equal(await page.locator('#sourceApplyButton').isDisabled(),true);
  // Switching arrangements restores normal validation; switching back retains the sketch.
  await page.locator('#sourcePattern').selectOption('single');assert.equal(await page.locator('#sourceApplyButton').isDisabled(),false);assert.equal(await page.locator('#sourceSpacing').isDisabled(),true);await page.locator('#sourcePattern').selectOption('freehand');await page.locator('#sourceSpacing').fill('1');assert.equal(await count(),total);
  for(const [key,value]of Object.entries({edit_amplitude:2.25,edit_frequency:1.5,edit_phase_multiplier:.75,edit_phase_offset:.9}))await page.locator('#'+key).fill(String(value));
  await page.locator('#sourceDrawCanvas').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'drawing-desktop.png')});await page.locator('#sourceApplyButton').click();assert.equal(await page.locator('#resonatorModal').isVisible(),false);assert.equal(await page.locator('#renderStatus').textContent(),'Step: 0');
  const saved=await state(),sources=saved.particles.waves_list;assert.equal(sources.length,cfg.waves_list.length+total);assert.deepEqual(sources.slice(0,2),cfg.waves_list);
  const last=sources.at(-1);assert.ok(Math.abs(last.x-world.y)<1e-5);assert.ok(Math.abs(last.y+world.x)<1e-5,JSON.stringify({last,world,b,click}));
  for(const r of sources.slice(2)){assert.equal(r.amplitude,2.25);assert.equal(r.frequency,1.5);assert.equal(r.phase_multiplier,.75);assert.equal(r.phase_offset,.9);assert.equal(r.waveform,'sine');}
  assert.deepEqual(saved.particles.walls_list,cfg.walls_list);assert.deepEqual(saved.continuous,before.continuous);
  await load(saved);assert.equal(await page.locator('#resonatorsList option').count(),sources.length);for(let i=0;i<3;i++){await page.locator('#stepButton').click();await page.waitForFunction(n=>document.getElementById('renderStatus').textContent==='Step: '+n,i+1);}
  await open();assert.equal(await count(),0);b=await box();await page.mouse.click(b.x+b.width*.4,b.y+b.height*.4);await page.locator('#resonatorModal [data-close]').click();assert.equal(await page.locator('#renderStatus').textContent(),'Step: 3');assert.deepEqual((await state()).particles.waves_list,sources);
  // Captured strokes leaving the canvas do not close the modal; Escape discards them.
  await open();b=await box();await page.mouse.move(b.x+b.width*.4,b.y+b.height*.4);await page.mouse.down();await page.mouse.move(b.x-20,b.y+b.height*.4,{steps:5});await page.mouse.up();assert.equal(await page.locator('#resonatorModal').isVisible(),true);await page.keyboard.press('Escape');assert.deepEqual((await state()).particles.waves_list,sources);
  // Touch drawing on a narrow screen places sources without scrolling the drawing surface.
  for(const fixture of [cfg,continuous]) {
  const mobile=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});mobile.on('pageerror',e=>errors.push(e.message));await mobile.goto(url+'?config='+encodeURIComponent(JSON.stringify(fixture)));await mobile.waitForFunction(()=>!!document.getElementById('renderStatus').textContent);await mobile.locator('#addResonatorButton').click();await mobile.locator('#sourcePattern').selectOption('freehand');await mobile.locator('#sourceSpacing').fill('1');await mobile.locator('#sourceDrawCanvas').scrollIntoViewIfNeeded();b=await mobile.locator('#sourceDrawCanvas').boundingBox();
  const cdp=await mobile.context().newCDPSession(mobile),scroll=await mobile.locator('#resonatorModal').evaluate(d=>d.scrollTop),touch=(x,y)=>({x,y,id:1});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch(b.x+b.width*.3,b.y+b.height*.5)]});for(let i=1;i<=12;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[touch(b.x+b.width*(.3+.4*i/12),b.y+b.height*.5)]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.match(await mobile.locator('#sourceDrawBudget').textContent(),/^[1-9]\d* new sources/);assert.equal(await mobile.locator('#resonatorModal').evaluate(d=>d.scrollTop),scroll);assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth),390);await mobile.screenshot({path:path.join(output,fixture.phaseMode?'drawing-continuous-mobile.png':'drawing-particles-mobile.png')});await mobile.locator('#sourceApplyButton').click();assert.ok(await mobile.locator('#resonatorsList option').count()>2);await mobile.close();
  }
  // Only one slot remains: over-budget strokes must be corrected, never silently truncated.
  for(const fixture of [cfg,continuous]) {
  await load({...fixture,waves_list:Array.from({length:31},(_,i)=>({...fixture.waves_list[0],x:i/20}))});await open();await stroke();assert.match(await page.locator('#sourceDrawBudget').textContent(),/1 available source/);assert.equal(await page.locator('#sourceApplyButton').isDisabled(),true);await page.locator('#sourceDrawUndo').click();b=await box();await page.mouse.click(b.x+b.width*.5,b.y+b.height*.5);assert.equal(await count(),1);await page.locator('#sourceApplyButton').click();assert.equal(await page.locator('#resonatorsList option').count(),32);assert.equal(await page.locator('#addResonatorButton').isDisabled(),true);
  }
  assert.deepEqual(errors,[]);console.log('PASS both-mode freehand sampling, density, draft/undo/clear/cancel, rotation, budget, source settings, Share reload, existing walls, and mobile touch drawing.');console.log('Artifacts:',output);
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
