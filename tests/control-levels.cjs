// Verify Basic/Advanced visibility and header layout against the built app.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const url=process.env.APP_URL||'http://127.0.0.1:8173/dist/index.html',output=await fs.mkdtemp(path.join(os.tmpdir(),'cymatics-controls-'));
 const {default_document}=await import('../src/js/settings.js'),doc=default_document();doc.mode='continuous';
 Object.assign(doc.continuous,{phaseMode:'fixed',phase:.7,combineOperator:'*',maxReflections:4,colorStart:31,colorCycles:2,hueShiftDegrees:35,saturationPercent:12,luminosityPercent:-8});
 Object.assign(doc.particles,{playing:false,gridWidth:32,gridHeight:32,steps:47,sourceRadius:2.25,cellRule:'Cardinal waves',starting_points:[{x:0,y:0,value:1}],colorStart:72,colorCycles:3,hueShiftDegrees:-17,saturationPercent:8,luminosityPercent:15});
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const color=['colorStart','colorCycles','hueShiftDegrees','saturationPercent','luminosityPercent'],particle=['steps','sourceRadius','startingHeading','rulesHeading'],continuous=['combineOperator','maxReflections'];
  async function visible(ids,expected){for(const id of ids)assert.equal(await page.locator('#'+id).isVisible(),expected,id);}
  async function advanced(value){if((await page.locator('#advancedModeToggle').getAttribute('aria-checked')==='true')!==value)await page.locator('#advancedModeToggle').click();assert.equal(await page.locator('#controlsModeLabel').textContent(),value?'Advanced':'Basic');}
  async function action(id){if(!await page.locator('#'+id).isVisible())await page.locator('#mobileMenuButton').click();await page.locator('#'+id).click();}
  async function snapshot(){await action('showSaveButton');const pending=page.waitForEvent('download');await page.locator('#saveJsonButton').click();const item=await pending,file=path.join(output,'state-'+Date.now()+'.json');await item.saveAs(file);await page.locator('#saveModal .close-modal').click();return JSON.parse(await fs.readFile(file,'utf8'));}
  async function layout(width){await page.setViewportSize({width,height:900});assert.equal(await page.locator('#modeToggle').isVisible(),true);assert.equal(await page.locator('#advancedModeToggle').isVisible(),true);
   const ids=['downloadAppButton','modeToggle',width<768?'mobileMenuButton':'navigation'],boxes=[];for(const id of ids)boxes.push(await page.locator('#'+id).boundingBox());
   assert.ok(boxes[0].x+boxes[0].width<=boxes[1].x,JSON.stringify({width,boxes}));assert.ok(boxes[1].x+boxes[1].width<=boxes[2].x,JSON.stringify({width,boxes}));
   for(const b of boxes)assert.ok(b.x>=0&&b.x+b.width<=width&&b.y>=0&&b.y+b.height<=64,JSON.stringify({width,b}));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);assert.equal(await page.locator('#modeToggle').evaluate(b=>!!b.closest('header')),true);assert.equal(await page.locator('#advancedModeToggle').evaluate(b=>!!b.closest('#controlPanel')),true);
  }
  await page.goto(url+'?config='+encodeURIComponent(JSON.stringify(doc)));await page.waitForFunction(()=>!!document.getElementById('renderStatus').textContent);
  assert.equal(await page.locator('#advancedModeToggle').getAttribute('aria-checked'),'false');await visible([...color,...continuous,...particle],false);await visible(['resonatorsList','resonatorRotationDegrees','fuzzyLevel','minOverride','maxOverride','colorMap','reverseColor','invertColor','backgroundColor','boundaryBorderColor','boundaryBorderWidth'],true);
  const before=await snapshot();await advanced(true);await visible([...color,...continuous],true);await visible(['startingHeading','rulesHeading'],false);assert.deepEqual(await snapshot(),before);
  await advanced(false);await page.locator('input[name=phaseMode][value=animated]').check();await visible(['steps','speed'],true);await page.locator('input[name=phaseMode][value=fixed]').check();await page.locator('#phase').fill('.7');await page.locator('#phase').press('Tab');
  for(const width of [1280,1024,900,768,767,390,360,320])await layout(width);await page.screenshot({path:path.join(output,'continuous-basic-mobile.png')});
  await page.locator('#modeToggle').click();assert.equal(await page.locator('#modeLabel').textContent(),'Particles');await visible([...color,...particle,...continuous],false);await visible(['speed','sourcesPlaying','reflectionPower','gridWidth','gridHeight','wallsButton','smoothing','resonatorsList','colorMap','reverseColor','invertColor','backgroundColor'],true);
  await page.setViewportSize({width:1280,height:900});for(let n=1;n<=3;n++){await page.locator('#stepButton').click();await page.waitForFunction(n=>document.getElementById('renderStatus').textContent==='Step: '+n,n);}
  const particles=await snapshot();await advanced(true);await visible([...color,...particle],true);await visible(continuous,false);assert.deepEqual(await snapshot(),particles);assert.equal(await page.locator('#steps').inputValue(),'47');assert.equal(await page.locator('#sourceRadius').inputValue(),'2.25');assert.equal(await page.locator('#cellRule').inputValue(),'Cardinal waves');
  await page.locator('#cellRule').selectOption('Custom');await page.locator('#editKernelButton').click();await page.locator('#kernelModal [data-close]').click();
  // Capture fresh state after the explicit rule change, then show that Basic never changes it.
  const afterRule=await snapshot();await advanced(false);assert.deepEqual(await snapshot(),afterRule);await visible([...color,...particle],false);
  await page.locator('#modeToggle').click();await visible([...color,...continuous],false);assert.equal(await page.locator('#combineOperator').inputValue(),'*');assert.equal(await page.locator('#maxReflections').inputValue(),'4');await advanced(true);await page.locator('#modeToggle').click();await visible([...color,...particle],true);
  await page.setViewportSize({width:390,height:844});await page.locator('#advancedModeToggle').click();await visible([...color,...particle],false);await page.screenshot({path:path.join(output,'particles-basic-mobile.png')});await page.locator('#advancedModeToggle').click();await visible([...color,...particle],true);
  await page.locator('#hideControlPanelButton').click();assert.equal(await page.locator('#modeToggle').isVisible(),true);await page.locator('#modeToggle').click();await page.locator('#openControlPanelButton').click();assert.equal(await page.locator('#controlsModeLabel').textContent(),'Advanced');
  await action('showSaveButton');assert.equal(await page.locator('#saveModal').isVisible(),true);await page.locator('#saveModal .close-modal').click();await action('showHelpButton');assert.equal(await page.locator('#appVersion').textContent(),'3.4.1');await page.locator('#helpModal .close-modal').click();
  await page.locator('#fullscreenButton').click();assert.equal(await page.locator('#modeToggle').isVisible(),false);await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.body.classList.contains('fullscreen-mode'));assert.equal(await page.locator('#modeToggle').isVisible(),true);
  assert.deepEqual(errors,[]);console.log('PASS Basic/Advanced visibility, retained settings and particle snapshot, both modes, responsive header from 320–1280px, mobile menu, sidebar, fullscreen, and v3.4.1.');console.log('Artifacts:',output);
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
