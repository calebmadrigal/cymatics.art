import test from 'node:test';
import assert from 'node:assert/strict';
import { default_config } from '../src/js/cellular.js';
import { source_period, loop_errors, matches_loop, pixel_errors, find_particle_loop } from '../src/js/loops.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test('source periods include frequency and phase multiplier, multiple clocks, aliases and paused sources',()=>{
    const cfg={...default_config(),sourcePulsing:false,waves_list:default_config().waves_list.slice(0,2).map(s=>({...s,frequency:2}))};assert.equal(source_period(cfg,300),30);
    cfg.waves_list=cfg.waves_list.map((s,i)=>({...s,frequency:i?1.5:1,phase_multiplier:1}));assert.equal(source_period(cfg,300),120);assert.equal(source_period(cfg,100),null);
    cfg.waves_list=[{...cfg.waves_list[0],frequency:1.5,phase_multiplier:-2,phase_offset:1.2}];assert.equal(source_period(cfg,300),20);
    assert.equal(source_period({...cfg,sourcesPlaying:false},300),0);
    assert.equal(source_period({...cfg,waves_list:[]},300),0);
    assert.equal(source_period({...cfg,waves_list:[{...cfg.waves_list[0],frequency:60,phase_multiplier:1}]},300),0);
    assert.equal(source_period({...cfg,waves_list:[{...cfg.waves_list[0],frequency:Math.SQRT2}]},300),null);
});
test('both displacement and velocity, with RMS and peak error limits, must repeat',()=>{
    const m={displacementRmsError:.0001,velocityRmsError:.0002,rmsDisplacement:1,rmsVelocity:1,displacementMaxError:.001,velocityMaxError:.002,peakDisplacement:1,peakVelocity:1};
    assert.equal(matches_loop(m),true);near(loop_errors(m).rms,.0002);
    assert.equal(matches_loop({...m,rmsDisplacement:1e6,rmsVelocity:.0001}),false);
    assert.equal(matches_loop({...m,velocityMaxError:.1}),false);
    assert.equal(matches_loop({...m,displacementRmsError:NaN}),false);
    assert.equal(matches_loop({displacementRmsError:0,velocityRmsError:0,rmsDisplacement:0,rmsVelocity:0,displacementMaxError:0,velocityMaxError:0,peakDisplacement:0,peakVelocity:0}),true);
});
test('render comparisons measure color errors and ignore alpha',()=>{
    assert.deepEqual(pixel_errors(new Uint8Array([1,2,3,0]),new Uint8Array([1,2,3,255])),{rms:0,peak:0});
    const e=pixel_errors(new Uint8Array([0,0,0,255]),new Uint8Array([255,0,0,255]));near(e.rms,Math.sqrt(1/3));assert.equal(e.peak,1);
});
// A small deterministic oscillator exercises search bookkeeping and cleanup;
// browser checks separately compare the real GLSL engine with the CPU update.
class Oscillator {
    constructor(kind='periodic'){this.kind=kind;this.points=new Set();this.domain={width:1,height:1,cellSize:1,rowStep:1,minX:-.5,minY:-.5,mask:new Uint8Array([1]),active:1};this.gl={canvas:{width:1,height:1},RGBA:1,UNSIGNED_BYTE:2,readPixels:(_x,_y,_w,_h,_f,_t,data)=>data.set([this.pixel,this.pixel,this.pixel,255])};}
    reset(){this.step=this.sourceStep=0;}
    value(n){return this.kind==='static'?[0,0]:this.kind==='drift'?[n,1]:[Math.cos(n*Math.PI/2),-Math.sin(n*Math.PI/2)];}
    advance(n=1){this.step+=n;this.sourceStep+=n;}
    checkpoint(){const p={step:this.step,sourceStep:this.sourceStep};this.points.add(p);return p;}
    restore_checkpoint(p){this.step=p.step;this.sourceStep=p.sourceStep;}
    release_checkpoint(p){this.points.delete(p);}
    measure(p=null){const [u,v]=this.value(this.step),[a,b]=this.value(p?.step??this.step);return {displacementRmsError:Math.abs(u-a),velocityRmsError:Math.abs(v-b),rmsDisplacement:Math.max(Math.abs(u),Math.abs(a)),rmsVelocity:Math.max(Math.abs(v),Math.abs(b)),displacementMaxError:Math.abs(u-a),velocityMaxError:Math.abs(v-b),peakDisplacement:Math.max(Math.abs(u),Math.abs(a)),peakVelocity:Math.max(Math.abs(v),Math.abs(b))};}
    draw(){this.pixel=Math.round((this.value(this.step)[0]+1)*127.5);}
    snapshot(){return {step:this.step};}
}
const cfg=()=>({...default_config(),sourcePulsing:false,steps:4,waves_list:[{...default_config().waves_list[0],x:0,y:0,frequency:1,phase_multiplier:1}]});
test('a verified loop uses absolute frame numbering and excludes the repeated endpoint',async()=>{
    const system=new Oscillator(),result=await find_particle_loop(system,cfg(),{maxPeriod:16,maxSteps:300});
    assert.equal(result.frames,4);assert.equal(result.startFrame,result.startStep+1);assert.equal(system.step,result.startStep);assert.equal(system.points.size,1);
    system.advance(result.frames);assert.equal(matches_loop(system.measure(result.checkpoint)),true);system.release_checkpoint(result.checkpoint);assert.equal(system.points.size,0);
});
test('static motion, insufficient search budgets and nonperiodic source clocks return clear failures',async()=>{
    for(const [kind,patch,options,pattern]of [['static',{waves_list:[]},{maxSteps:128},/static/],['drift',{waves_list:[]},{maxSteps:32},/search limit/],['periodic',{waves_list:[{...cfg().waves_list[0],frequency:Math.SQRT2}]},{maxPeriod:16},/common source period/]]){
        const system=new Oscillator(kind);await assert.rejects(find_particle_loop(system,{...cfg(),...patch},{maxPeriod:16,maxSteps:128,...options}),pattern);assert.equal(system.points.size,0);
    }
});
test('cancellation releases all verification checkpoints',async()=>{
    const controller=new AbortController(),system=new Oscillator();await assert.rejects(find_particle_loop(system,cfg(),{maxPeriod:16,maxSteps:300,signal:controller.signal,onProgress:p=>{if(p.workSteps>=8)controller.abort();}}),error=>error.name==='AbortError');assert.equal(system.points.size,0);
});
test('search limits are validated before allocating a simulation',async()=>{
    for(const patch of [{maxPeriod:1},{maxPeriod:18001},{maxSteps:0},{maxMilliseconds:0},{tolerance:0}])await assert.rejects(find_particle_loop({},cfg(),patch));
});
