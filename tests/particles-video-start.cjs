// Browser regression for absolute starting steps. Serve the project root first.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {execFileSync}=require('node:child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
(async()=>{
    const root=path.resolve(__dirname,'..'),{default_config}=await import(pathToFileURL(root+'/src/js/cellular.js'));
    const cfg={...default_config(),cellShape:process.env.CELL_SHAPE||'square',playing:false,step:5,sourceStep:3,sourcesPlaying:false,source_history:[{step:0,playing:true},{step:1,playing:false},{step:3,playing:true},{step:5,playing:false}],advanced:true,pulseOnSteps:2,pulseOffSteps:3,boundary:'Rectangle',boundaryWidth:16,boundaryHeight:16,radius:8,gridWidth:32,gridHeight:32,sourceRadius:0,coupling:0,damping:0,smoothing:0,colorMap:'gray',reverseColor:false,yHeight:25.6,waves_list:[{x:0,y:0,amplitude:1,frequency:0,phase_multiplier:0,phase_offset:Math.PI/2,waveform:'sine'}]};
    // Give each cell enough pixels that codec quantization cannot erase the first small impulse.
    const videoSize=256;
    const output=await fs.mkdtemp(path.join(os.tmpdir(),'particle-start-frame-'));
    const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
    try {
        const page=await browser.newPage({viewport:{width:1280,height:900},acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
        if(process.env.FORCE_WEBM==='1')await page.addInitScript(()=>{const original=VideoEncoder.isConfigSupported.bind(VideoEncoder);VideoEncoder.isConfigSupported=cfg=>cfg.codec.startsWith('avc')?Promise.resolve({supported:false,config:cfg}):original(cfg);});
        await page.goto((process.env.APP_URL||'http://127.0.0.1:8173/dist/index.html')+'?config='+encodeURIComponent(JSON.stringify(cfg)));
        await page.waitForFunction(()=>document.getElementById('renderStatus').textContent==='Step: 5');
        let downloaded=0;page.on('download',()=>downloaded++);
        for(const start of [4,1,6]) {
            await page.locator('#showSaveButton').click();await page.locator('#saveType').selectOption('video');await page.locator('#videoResolution').selectOption('custom');
            for(const[id,value]of [['saveWidth',videoSize],['saveHeight',videoSize],['videoFps',10],['videoFrames',4],['saveStartStep',start-1]]){await page.locator('#'+id).fill(String(value));await page.locator('#'+id).press('Tab');}
            await page.waitForFunction(()=>!document.getElementById('saveImageButton').disabled);
            const pending=page.waitForEvent('download');await page.locator('#saveImageButton').click();const download=await pending;
            if(process.env.FORCE_WEBM==='1')assert.ok(download.suggestedFilename().endsWith('.webm'));
            const file=path.join(output,`start-${start}-${download.suggestedFilename()}`);await download.saveAs(file);
            const meta=JSON.parse(execFileSync(process.env.FFPROBE_PATH||'/opt/homebrew/bin/ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',file],{encoding:'utf8'}));
            assert.equal(Number(meta.streams[0].nb_read_frames),4);assert.ok(Math.abs(Number(meta.streams[0].duration||meta.format.duration)-.4)<.1);
            const frames=execFileSync(process.env.FFMPEG_PATH||'/opt/homebrew/bin/ffmpeg',['-v','error','-i',file,'-frames:v','4','-f','rawvideo','-pix_fmt','rgb24','pipe:1']);
            const center=videoSize/2,offset=cfg.cellShape==='hexagon'?(center*videoSize+center)*3:((center-4)*videoSize+center+4)*3;
            for(let frame=0;frame<4;frame++){
                const step=start-1+frame,accumulated=Array.from({length:step},(_,n)=>n%5<2&&(n<1||n>=3&&n<5)?step-n:0).reduce((a,b)=>a+b,0),value=Math.min(1,.8*.8*.12*accumulated),expected=Math.round(value*255),i=frame*videoSize*videoSize*3+offset;
                assert.ok(Math.abs(frames[i]-expected)<=12,`Start at Step ${start-1}, output ${frame}: got ${frames[i]}, expected ${expected} at Step ${step}`);
            }
            assert.equal(await page.locator('#renderStatus').textContent(),'Step: 5');
            console.log(`PASS ${download.suggestedFilename().split('.').at(-1).toUpperCase()} Start at Step ${start-1}: decoded pixels match Steps ${start-1}–${start+2}, live Step 5 preserved`);
        }
        await page.locator('#showSaveButton').click();await page.locator('#saveStartStep').fill('1000000');await page.locator('#saveStartStep').press('Tab');await page.waitForFunction(()=>!document.getElementById('saveImageButton').disabled);
        await page.locator('#saveImageButton').click();await page.waitForFunction(()=>document.getElementById('videoProgressText').textContent.startsWith('Preparing Step'));
        await page.locator('#cancelVideoButton').click();await page.waitForFunction(()=>document.getElementById('saveForm').getAttribute('aria-busy')==='false');
        assert.equal(downloaded,3);assert.equal(await page.locator('#renderStatus').textContent(),'Step: 5');assert.deepEqual(errors,[]);
        console.log('PASS starting-frame preparation can be cancelled without changing the live state or downloading a partial video');console.log('Artifacts:',output);
    }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
