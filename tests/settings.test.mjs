import test from 'node:test';
import assert from 'node:assert/strict';
import { default_document, read_document, serialize_document } from '../src/js/settings.js';
import { default_config as continuous_defaults } from '../src/js/cymatics.js';
import { default_config as particle_defaults, encode_snapshot, decode_snapshot } from '../src/js/cellular.js';
import { add_sources } from '../src/js/sources.js';
const source={x:1,y:-2,amplitude:2,frequency:3,phase_multiplier:-1,phase_offset:.4,waveform:'sinc'};
test('legacy continuous and particle files select the correct mode without losing source lists',()=>{
    for(const [mode,cfg] of [['continuous',continuous_defaults()],['particles',particle_defaults()]]) {
        cfg.waves_list[0].phase_offset=.3;
        const doc=read_document(cfg);assert.equal(doc.mode,mode);assert.deepEqual(doc[mode].waves_list,cfg.waves_list);
        const legacy={...cfg,resonators_list:cfg.waves_list};delete legacy.waves_list;
        if(mode==='continuous')assert.deepEqual(read_document(legacy)[mode].waves_list,cfg.waves_list);
    }
});
test('unified document round trips both modes and state without former Basic controls',()=>{
    const doc=default_document();doc.particles.cellShape='hexagon';doc.particles.step=4;doc.particles.sourceStep=4;
    doc.particles.snapshot=encode_snapshot(new Float32Array(doc.particles.gridWidth*doc.particles.gridHeight*4),doc.particles.gridWidth,doc.particles.gridHeight);
    const saved=serialize_document('particles',doc),round=read_document(JSON.parse(JSON.stringify(saved)));
    assert.equal(round.mode,'particles');assert.equal(round.particles.step,4);assert.equal(round.particles.cellShape,'hexagon');
    assert.deepEqual(decode_snapshot(round.particles.snapshot),decode_snapshot(doc.particles.snapshot));
    assert.deepEqual(round.continuous.waves_list,doc.continuous.waves_list);
    for(const mode of ['continuous','particles'])for(const key of ['advanced','numResonators','waveform','app','version'])assert.equal(Object.hasOwn(saved[mode],key),false);
    assert.throws(()=>read_document({...saved,mode:'unknown'}));assert.throws(()=>read_document({...saved,particles:null}));assert.throws(()=>read_document({...saved,particles:'invalid'}));
    for(const invalid of [false,0,'',[]])assert.throws(()=>read_document(invalid));
    assert.throws(()=>read_document({...saved,continuous:{...saved.continuous,boundary:'Pentagram'}}));
});
test('negative color minimum overrides round trip in both modes',()=>{
    const doc=default_document();
    for(const mode of ['continuous','particles'])doc[mode].minOverride=-2.5;
    const restored=read_document(JSON.parse(JSON.stringify(serialize_document('particles',doc))));
    for(const mode of ['continuous','particles']){
        assert.equal(restored[mode].minOverride,-2.5);
        assert.throws(()=>read_document({...doc,[mode]:{...doc[mode],minOverride:-Infinity}}));
        assert.throws(()=>read_document({...doc,[mode]:{...doc[mode],minOverride:1}}));
        assert.throws(()=>read_document({...doc,[mode]:{...doc[mode],maxOverride:-1}}));
    }
});
test('single, circular and line batches preserve wave parameters and use exact endpoints',()=>{
    const single=add_sources([], 'continuous','single',source);assert.deepEqual(single,[source]);
    const circle=add_sources(single,'continuous','circle',source,{count:4,radius:2,rotation:90});
    assert.equal(circle.length,5);assert.ok(Math.abs(circle[1].x-1)<1e-12);assert.equal(circle[1].y,0);
    for(const p of circle.slice(1)){assert.ok(Math.abs(Math.hypot(p.x-1,p.y+2)-2)<1e-12);assert.equal(p.phase_offset,.4);assert.equal(p.waveform,'sinc');}
    assert.deepEqual(add_sources([],'continuous','circle',source,{count:1,radius:100,rotation:37}),[source]);
    const line=add_sources([],'particles','line',source,{count:3,startX:-3,startY:2,endX:5,endY:-2});
    assert.deepEqual(line.map(({x,y})=>({x,y})),[{x:-3,y:2},{x:1,y:0},{x:5,y:-2}]);assert.ok(line.every(p=>p.waveform==='sine'));
    assert.deepEqual(add_sources([],'continuous','line',source,{count:1,startX:-3,startY:2,endX:5,endY:-2}).map(({x,y})=>({x,y})),[{x:-3,y:2}]);
});
test('source batches reject overflow and invalid coordinates atomically',()=>{
    const existing=Array(30).fill(source),before=JSON.stringify(existing);
    assert.throws(()=>add_sources(existing,'continuous','circle',source,{count:3,radius:2,rotation:0}),/32/);
    assert.equal(JSON.stringify(existing),before);
    for(const count of [0,-1,1.5,NaN])assert.throws(()=>add_sources([],'particles','line',source,{count,startX:0,startY:0,endX:1,endY:1}));
    assert.throws(()=>add_sources([],'continuous','circle',source,{count:3,radius:-1,rotation:0}));
    assert.throws(()=>add_sources([],'continuous','line',source,{count:3,startX:0,startY:0,endX:Infinity,endY:1}));
});
