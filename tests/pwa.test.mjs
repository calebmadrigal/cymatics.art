import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../src/service-worker.js',import.meta.url),'utf8');
function worker(scope='https://example.test/',stores=new Map(),fetcher=async()=>new Response('online')){
    const handlers={},state={claimed:false,skipped:false},key=request=>typeof request==='string'?request:request.url;
    const caches={async keys(){return [...stores.keys()];},async delete(name){return stores.delete(name);},async open(name){
        if(!stores.has(name))stores.set(name,new Map());const data=stores.get(name);
        return {async addAll(requests){for(const request of requests)data.set(key(request),new Response(request.url.endsWith('index.html')?'clean shell':'asset'));},async match(request){return data.get(key(request))?.clone();}};
    }};
    vm.runInNewContext(source.replace('__BUILD_REVISION__','test-build'),{URL,Request,caches,fetch:request=>fetcher(request),self:{registration:{scope},addEventListener:(name,handler)=>handlers[name]=handler,skipWaiting:async()=>{state.skipped=true;},clients:{claim:async()=>{state.claimed=true;}}}});
    return {stores,state,async event(name){let done;handlers[name]({waitUntil:value=>{done=value;}});await done;},fetch(url,mode='navigate',method='GET'){
        let response;handlers.fetch({request:{url,mode,method},respondWith:value=>{response=value;}});return response;
    }};
}
test('PWA installation caches only clean, scope-relative app assets and activation keeps other apps',async()=>{
    const stores=new Map([['another-app',new Map()],['cymatics-art-pwa:https://example.test/nested/:old',new Map()],['cymatics-art-pwa:https://example.test/:old',new Map()]]),w=worker('https://example.test/nested/',stores);
    await w.event('install');const entries=stores.get('cymatics-art-pwa:https://example.test/nested/:test-build');assert.equal(entries.size,5);
    assert.ok([...entries.keys()].every(url=>url.startsWith('https://example.test/nested/')&&!url.includes('?')));assert.equal(w.state.skipped,true);
    await w.event('activate');assert.equal(w.state.claimed,true);assert.equal(stores.has('cymatics-art-pwa:https://example.test/nested/:old'),false);assert.equal(stores.has('cymatics-art-pwa:https://example.test/:old'),true);assert.equal(stores.has('another-app'),true);
});
test('offline entry pages preserve URL configs while returning the same clean shell',async()=>{
    const w=worker(undefined,undefined,async()=>{throw new Error('offline');});await w.event('install');
    for(const path of ['/?config=one','/index.html?config=two','/Cymatics.art.html?config=three','/Cymatics.art?config=four'])assert.equal(await(await w.fetch('https://example.test'+path)).text(),'clean shell');
    assert.equal([...w.stores.values()][0].size,5);
});
test('online navigation is fresh, server errors fall back, and genuine missing pages remain missing',async()=>{
    for(const status of [200,404,503]){
        const w=worker(undefined,undefined,async()=>new Response('network',{status}));await w.event('install');const response=await w.fetch('https://example.test/?config=custom');
        assert.equal(await response.text(),status===503?'clean shell':'network');assert.equal(response.status,status===503?200:status);
    }
});
test('worker leaves saved files, other routes, other origins and non-GET requests alone',()=>{
    const w=worker();
    for(const [url,mode,method]of [['https://example.test/My-scene.html','navigate','GET'],['https://example.test/api/shares/x','navigate','GET'],['https://elsewhere.test/','navigate','GET'],['https://example.test/','navigate','POST']])assert.equal(w.fetch(url,mode,method),undefined);
});
test('installation assets are available offline without caching arbitrary requests',async()=>{
    const w=worker(undefined,undefined,async()=>{throw new Error('offline');});await w.event('install');assert.equal(await(await w.fetch('https://example.test/manifest.webmanifest','cors')).text(),'asset');assert.equal(w.fetch('https://example.test/random.png','cors'),undefined);
});
