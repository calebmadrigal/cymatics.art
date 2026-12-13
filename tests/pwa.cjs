const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),http=require('node:http'),{pathToFileURL}=require('node:url'),{createHash}=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const output=await fs.mkdtemp(path.join(os.tmpdir(),'cymatics-pwa-')),fixture=path.join(output,'site');await fs.cp(path.resolve(__dirname,'../dist'),fixture,{recursive:true});
 const workerPath=path.join(fixture,'service-worker.js'),htmlPath=path.join(fixture,'index.html'),initialWorker=await fs.readFile(workerPath,'utf8'),initialHTML=await fs.readFile(htmlPath,'utf8');
 const server=http.createServer(async(req,res)=>{try{
  let route=new URL(req.url,'http://localhost').pathname;if(route.startsWith('/nested/'))route=route.slice('/nested'.length);if(route==='/')route='/index.html';
  const file=path.resolve(fixture,'.'+route);if(!file.startsWith(fixture+path.sep)){res.writeHead(404);res.end();return;}
  const body=await fs.readFile(file),ext=path.extname(file),mime={'.html':'text/html','.js':'application/javascript','.webmanifest':'application/manifest+json','.png':'image/png','.ico':'image/x-icon'}[ext]||'application/octet-stream';
  res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-cache'});res.end(body);
 }catch{res.writeHead(404);res.end('Not found');}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 const context=await chromium.launchPersistentContext(path.join(output,'profile'),{headless:true,viewport:{width:1120,height:880},acceptDownloads:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});const errors=[];
 try{
  const {default_document}=await import('../src/js/settings.js'),{version}=require('../package.json'),doc=default_document();Object.assign(doc.particles,{playing:false,gridWidth:32,gridHeight:32});doc.continuous.phaseMode='fixed';doc.particles.waves_list[0].amplitude=2;
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/?config='+encodeURIComponent(JSON.stringify(doc)));await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 0');await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  assert.equal(await page.locator('link[rel=manifest]').getAttribute('href'),'./manifest.webmanifest');assert.equal(await page.locator('link[data-pwa-href="./apple-touch-icon.png"]').evaluate(el=>el.href),origin+'/apple-touch-icon.png');
  const cdp=await context.newCDPSession(page);await cdp.send('Page.enable');const manifest=await cdp.send('Page.getAppManifest');assert.deepEqual(manifest.errors,[]);const data=JSON.parse(manifest.data);assert.equal(data.name,'Cymatics.art');assert.equal(data.display,'standalone');assert.equal(data.icons.length,2);assert.equal(data.start_url,'./');
  const installability=await cdp.send('Page.getInstallabilityErrors');assert.deepEqual(installability.installabilityErrors,[]);
  let cacheKeys=await page.evaluate(async()=>{const name=(await caches.keys()).find(n=>n.startsWith('cymatics-art-pwa:'+location.origin+'/:'));return(await(await caches.open(name)).keys()).map(r=>r.url);});assert.equal(cacheKeys.length,5);assert.ok(cacheKeys.every(url=>!url.includes('?')));
  const before=await page.locator('#renderStatus').textContent;await page.evaluate(()=>{window.pwaNoReload='keep-scene';});
  // Subdirectory installations have their own scope and cache; activation cannot delete the root app.
  const nested=await context.newPage();nested.on('pageerror',e=>errors.push(e.message));await nested.goto(origin+'/nested/?config='+encodeURIComponent(JSON.stringify(doc)));await nested.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL===location.origin+'/nested/service-worker.js');assert.equal(await nested.locator('link[rel=manifest]').evaluate(el=>el.href),origin+'/nested/manifest.webmanifest');await nested.close();
  console.log('PASS manifest/installability and nested scope');
  const initialCaches=await page.evaluate(()=>caches.keys());assert.equal(initialCaches.filter(n=>n.startsWith('cymatics-art-pwa:')).length,2);
  // A new worker precaches a new build without reloading or resetting the current scene.
  await page.evaluate(()=>caches.open('unrelated-app-cache'));
  const revision=initialWorker.match(/\$\{cachePrefix\}([a-f0-9]{64})/)[1],nextRevision=createHash('sha256').update(revision+'test-update').digest('hex');
  await fs.writeFile(htmlPath,initialHTML.replace('<title>Cymatics.art</title>','<title>Cymatics.art</title><meta name="pwa-test-revision" content="new">'));await fs.writeFile(workerPath,initialWorker.replace(revision,nextRevision));
  await page.bringToFront();console.log('Requesting updated worker');await page.evaluate(async()=>{const registration=await navigator.serviceWorker.getRegistration();await Promise.race([registration.update(),new Promise((_,reject)=>setTimeout(()=>reject(new Error('Worker update timed out')),15000))]);});console.log('Worker update fetched');await page.waitForFunction(revision=>caches.keys().then(names=>names.some(n=>n==='cymatics-art-pwa:'+location.origin+'/:'+revision)),nextRevision);await page.waitForFunction(()=>caches.keys().then(names=>names.filter(n=>n.startsWith('cymatics-art-pwa:'+location.origin+'/:')).length===1));
  console.log('PASS update activated');
  assert.equal(await page.evaluate(()=>window.pwaNoReload),'keep-scene');assert.equal(await page.locator('#renderStatus').textContent,before);assert.equal(await page.locator('meta[name=pwa-test-revision]').count(),0);
  const remaining=await page.evaluate(()=>caches.keys());assert.ok(remaining.includes('unrelated-app-cache'));assert.ok(remaining.some(n=>n.startsWith('cymatics-art-pwa:'+origin+'/nested/:')));
  // Every shared query gets the clean cached shell, then restores its own configuration offline.
  await context.setOffline(true);const offline=await context.newPage();offline.on('pageerror',e=>errors.push(e.message));const another=structuredClone(doc);another.particles.waves_list[0].amplitude=4;another.particles.xCenter=.75;
  await offline.goto(origin+'/Cymatics.art.html?config='+encodeURIComponent(JSON.stringify(another)));await offline.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 0');await offline.locator('#showShareButton').click();let saved=JSON.parse(new URL(await offline.locator('#shareURL').inputValue()).searchParams.get('config'));assert.equal(saved.particles.waves_list[0].amplitude,4);assert.equal(saved.particles.xCenter,.75);await offline.locator('#shareModal .close-modal').click();await offline.locator('#showHelpButton').click();assert.equal(await offline.locator('#appVersion').textContent(),version);await offline.locator('#helpModal .close-modal').click();await offline.close();await context.setOffline(false);
  console.log('PASS offline shared links');
  await context.setOffline(true);const updated=await context.newPage();updated.on('pageerror',e=>errors.push(e.message));await updated.goto(origin+'/?config='+encodeURIComponent(JSON.stringify(doc)));await updated.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 0');assert.equal(await updated.locator('meta[name=pwa-test-revision]').getAttribute('content'),'new');
  console.log('PASS updated offline shell');
  // Both clean downloads and configured HTML stay single-file, without hosted PWA requests.
  const pending=updated.waitForEvent('download');await updated.locator('#downloadAppButton').click();const download=await pending,file=path.join(output,download.suggestedFilename());assert.equal(download.suggestedFilename(),`Cymatics.art_${version}.html`);await download.saveAs(file);assert.doesNotMatch(await fs.readFile(file,'utf8'),/<link[^>]*data-pwa-href/);
  console.log('PASS single-file downloaded');
  const local=await context.newPage(),localRequests=[];local.on('pageerror',e=>errors.push(e.message));local.on('request',r=>localRequests.push(r.url()));await local.goto(pathToFileURL(file).href);await local.waitForFunction(()=>document.getElementById('renderStatus').textContent.startsWith('Step:'));assert.equal(await local.locator('link[rel=manifest]').count(),0);assert.ok(!localRequests.some(url=>/\/(manifest\.webmanifest|service-worker\.js|apple-touch-icon\.png)(\?|$)/.test(url)));await local.close();await updated.close();
  assert.deepEqual(errors,[]);console.log('PASS browser installability, manifest/icons, offline shared URLs, scoped caches, background updates without scene reload, and offline single-file downloads');console.log('Artifacts:',output);
 }finally{console.log('Closing PWA browser');await context.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
