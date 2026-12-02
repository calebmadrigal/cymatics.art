const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const url=process.env.APP_URL||'http://127.0.0.1:8173/dist/index.html',output=await fs.mkdtemp(path.join(os.tmpdir(),'cymatics-html-save-'));
 const {default_document}=await import('../src/js/settings.js'),{version}=require('../package.json'),doc=default_document();
 Object.assign(doc.continuous,{phaseMode:'fixed',phase:.7,boundary:'Rectangle',boundaryWidth:7,boundaryHeight:3,boundaryRotationDegrees:17,xCenter:1.1,yCenter:-.2,yHeight:12,colorMap:'plasma',maxOverride:2});
 Object.assign(doc.particles,{playing:false,gridWidth:32,gridHeight:32,boundary:'Hexagon',radius:4,yHeight:12,cellShape:'hexagon',colorMap:'inferno',walls_list:[{type:'line',x1:0,y1:-2,x2:0,y2:2}]});
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 function embedded(html){const match=html.match(/<script id="savedConfig" type="application\/json">([\s\S]*?)<\/script>/);assert.ok(match);return JSON.parse(match[1]);}
 async function download(page,action,filename){const pending=page.waitForEvent('download');await action();const item=await pending,file=path.join(output,filename||item.suggestedFilename());await item.saveAs(file);return {item,file,html:await fs.readFile(file,'utf8')};}
 const errors=[];
 try{
  const page=await browser.newPage({viewport:{width:1100,height:900},acceptDownloads:true});page.on('pageerror',e=>errors.push(e.message));await page.goto(url+'?config='+encodeURIComponent(JSON.stringify(doc)));await page.waitForFunction(()=>document.getElementById('renderStatus').textContent.includes('reflected paths'));
  for(const [index,mode]of ['continuous','particles','continuous'].entries()){
   if(index>0)await page.locator('#modeToggle').click();
   if(mode==='particles'){
    await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 0');
    for(let n=1;n<=2;n++){await page.locator('#stepButton').click();await page.waitForFunction(n=>document.getElementById('renderStatus').textContent==='Step: '+n,n);}
    await page.locator('#sourcesPlaying').click();
    for(let n=3;n<=4;n++){await page.locator('#stepButton').click();await page.waitForFunction(n=>document.getElementById('renderStatus').textContent==='Step: '+n,n);}
   }
   const baseline=await download(page,()=>page.locator('#downloadAppButton').click(),'baseline-'+index+'.html');assert.equal(baseline.item.suggestedFilename(),`Cymatics.art_${version}.html`);const expected=embedded(baseline.html);assert.equal(expected.mode,mode);
   if(index>0){assert.equal(expected.particles.step,4);assert.equal(expected.particles.sourceStep,2);assert.ok(expected.particles.snapshot);assert.equal(expected.particles.walls_list.length,1);}
   await page.locator('#showSaveButton').click();assert.equal(await page.locator('#saveType option[value=html]').count(),1);
   if(index===0){await page.locator('#saveType').selectOption('image');assert.equal(await page.locator('#cropBoundary').isChecked(),true);await page.locator('#cropMargin').fill('');await page.locator('#saveWidth').fill('');await page.locator('#saveFilename').fill('My pattern.png');assert.equal(await page.locator('#saveImageButton').isDisabled(),true);}
   await page.locator('#saveType').selectOption('html');assert.equal(await page.locator('#saveImageButton').textContent(),'Save HTML');assert.equal(await page.locator('#saveImageButton').isDisabled(),false);
   for(const id of ['cropOptions','saveDimensions','videoOptions','saveJsonButton'])assert.equal(await page.locator('#'+id).isVisible(),false,id);
   for(const id of ['saveWidth','saveHeight','cropBoundary','cropMargin','videoFps','videoCycles','videoFrames','videoStartFrame','videoResolution'])assert.equal(await page.locator('#'+id).isDisabled(),true,id);
   if(index===0)assert.equal(await page.locator('#saveFilename').inputValue(),'My pattern.html');
   const filename='Saved '+mode+' '+index;await page.locator('#saveFilename').fill(filename);const saved=await download(page,()=>page.locator('#saveImageButton').click());assert.equal(saved.item.suggestedFilename(),filename+'.html');assert.deepEqual(embedded(saved.html),expected);assert.equal(saved.html,baseline.html);assert.equal(await page.locator('#saveModal').isVisible(),false);
   assert.equal(/<script[^>]+src\s*=/i.test(saved.html),false);assert.equal(/<link[^>]+(?:stylesheet|modulepreload)/i.test(saved.html),false);
   const ctx=await browser.newContext({offline:true,acceptDownloads:true}),offline=await ctx.newPage();offline.on('pageerror',e=>errors.push(e.message));await offline.goto(pathToFileURL(saved.file).href);await offline.waitForFunction(mode=>mode==='particles'?document.getElementById('renderStatus').textContent==='Step: 4':document.getElementById('renderStatus').textContent.includes('reflected paths'),mode);
   const restored=await download(offline,()=>offline.locator('#downloadAppButton').click(),'restored-'+index+'.html');assert.deepEqual(embedded(restored.html),expected);
   await offline.locator('#colorMap').selectOption('viridis');await offline.locator('#showSaveButton').click();await offline.locator('#saveType').selectOption('html');await offline.locator('#saveFilename').fill('Updated pattern.HTML');const updated=await download(offline,()=>offline.locator('#saveImageButton').click());assert.equal(updated.item.suggestedFilename(),'Updated pattern.html');const updatedCfg=embedded(updated.html);assert.equal(updatedCfg[mode].colorMap,'viridis');assert.notDeepEqual(updatedCfg,expected);await ctx.close();
  }
  console.log('PASS HTML save matches Download app, ignores stale invalid crop/dimensions, and preserves both modes, views, particle grid, walls and source history');
  console.log('PASS offline restoration and re-saving updated settings, including inactive particle state');
  await page.locator('#showSaveButton').click();await page.locator('#saveType').selectOption('html');await page.locator('#saveFilename').fill('Switching.HTML');await page.locator('#saveType').selectOption('image');assert.equal(await page.locator('#saveFilename').inputValue(),'Switching.png');assert.equal(await page.locator('#saveDimensions').isVisible(),true);assert.equal(await page.locator('#saveWidth').isDisabled(),false);assert.equal(await page.locator('#saveJsonButton').isVisible(),true);await page.locator('#cropMargin').fill('0');await page.locator('#saveType').selectOption('video');await page.locator('#saveType').selectOption('html');await page.evaluate(()=>new Promise(r=>setTimeout(r,200)));assert.equal(await page.locator('#saveFilename').inputValue(),'Switching.html');assert.equal(await page.locator('#saveImageButton').isDisabled(),false);await page.locator('#saveModal .close-modal').click();
  await page.setViewportSize({width:390,height:844});await page.locator('#mobileMenuButton').click();await page.locator('[data-action=save]').last().click();await page.locator('#saveType').selectOption('html');await page.screenshot({path:path.join(output,'html-save-mobile.png')});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);await page.locator('#saveModal .close-modal').click();
  const unavailable=await browser.newPage({acceptDownloads:true});unavailable.on('pageerror',e=>errors.push(e.message));await unavailable.addInitScript(()=>{window.VideoEncoder=undefined;window.MediaRecorder=undefined;});await unavailable.goto(url+'?config='+encodeURIComponent(JSON.stringify(doc)));await unavailable.locator('#showSaveButton').click();await unavailable.locator('#saveType').selectOption('html');assert.equal(await unavailable.locator('#saveImageButton').isDisabled(),false);const item=await download(unavailable,()=>unavailable.locator('#saveImageButton').click(),'no-encoder.html');assert.equal(embedded(item.html).mode,'continuous');await unavailable.close();assert.deepEqual(errors,[]);console.log('PASS format switching, filename extensions, stale video-support checks, mobile layout and HTML saving without video encoders');console.log('Artifacts:',output);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
