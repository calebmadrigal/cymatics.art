import test from 'node:test';
import assert from 'node:assert/strict';
import { freehand_points, add_sources } from '../src/js/sources.js';
const source={x:0,y:0,amplitude:2,frequency:3,phase_multiplier:-1,phase_offset:.4,waveform:'sine'};
const point=(x,y=0)=>({x,y});
const close=(a,b)=>{assert.equal(a.length,b.length);a.forEach((p,i)=>{assert.ok(Math.abs(p.x-b[i].x)<1e-9);assert.ok(Math.abs(p.y-b[i].y)<1e-9);});};
test('freehand spacing follows arc length across corners and ignores duplicate pointer points',()=>{
    const sampled=freehand_points([[point(0),point(0),point(1.5),point(1.5,2)]],1);
    close(sampled.points,[point(0),point(1),point(1.5,.5),point(1.5,1.5)]);assert.equal(sampled.overflow,false);
});
test('freehand placement is independent of input event density and never bridges separate strokes',()=>{
    const sparse=[point(0),point(5)],dense=Array.from({length:101},(_,i)=>point(i/20));
    close(freehand_points([sparse],.4).points,freehand_points([dense],.4).points);
    assert.deepEqual(freehand_points([[point(-4)], [point(3),point(5)]],1).points,[point(-4),point(3),point(4),point(5)]);
    assert.deepEqual(freehand_points([],1),{points:[],overflow:false});
});
test('freehand sampling bounds work and memory even with tiny spacing or huge strokes',()=>{
    assert.deepEqual(freehand_points([[point(0),point(2)]],1,3),{points:[point(0),point(1),point(2)],overflow:false});
    assert.deepEqual(freehand_points([[point(0),point(3)]],1,3),{points:[point(0),point(1),point(2)],overflow:true});
    const tiny=freehand_points([[point(0),point(1e9)]],1e-30,2);assert.equal(tiny.points.length,2);assert.equal(tiny.overflow,true);
    assert.deepEqual(freehand_points([[point(0)]],1,0),{points:[],overflow:true});
    for(const spacing of [0,-1,NaN,Infinity])assert.throws(()=>freehand_points([[point(0)]],spacing));
    for(const strokes of [null,[[]],[[point(NaN)]],[[null]]])assert.throws(()=>freehand_points(strokes,1));
});
test('freehand appends ordinary particle sources with shared settings and rejects invalid batches atomically',()=>{
    const existing=[{...source,x:9}],before=JSON.stringify(existing),options={spacing:1,strokes:[[point(-1),point(1)],[point(4,3)]]};
    const result=add_sources(existing,'particles','freehand',source,options);
    assert.equal(result.length,5);close(result.slice(1),[point(-1),point(0),point(1),point(4,3)]);
    for(const r of result.slice(1))for(const key of ['amplitude','frequency','phase_multiplier','phase_offset','waveform'])assert.equal(r[key],source[key]);
    assert.equal(JSON.stringify(existing),before);

    assert.throws(()=>add_sources(existing,'particles','freehand',source,{...options,strokes:[]}),/Draw/);
    assert.throws(()=>add_sources(Array(30).fill(source),'particles','freehand',source,options),/2 available/);
    assert.throws(()=>add_sources(existing,'particles','freehand',{...source,amplitude:NaN},options));
    assert.equal(JSON.stringify(existing),before);
});

test('continuous freehand sources preserve every waveform and reject invalid batches without changing existing sources',()=>{
    const options={spacing:1,strokes:[[point(-1),point(1)]]};
    for(const waveform of ['sinc','sine','square','sawtooth','triangle']) {
        const settings={...source,waveform},existing=[{...settings,x:4}],before=JSON.stringify(existing);
        const result=add_sources(existing,'continuous','freehand',settings,options);
        close(result.slice(1),[point(-1),point(0),point(1)]);
        for(const r of result.slice(1))assert.deepEqual(r,{...settings,x:r.x,y:r.y});
        assert.throws(()=>add_sources(existing,'continuous','freehand',{...settings,waveform:'unknown'},options));
        assert.throws(()=>add_sources(Array(30).fill(settings),'continuous','freehand',settings,options),/2 available/);
        assert.throws(()=>add_sources(existing,'continuous','freehand',settings,{...options,strokes:[]}),/Draw/);
        assert.equal(JSON.stringify(existing),before);
    }
});
