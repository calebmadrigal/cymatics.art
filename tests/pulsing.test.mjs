import test from 'node:test';
import assert from 'node:assert/strict';
import { default_config, validate_config, source_force_at, source_playing_at, source_step_at, record_source_toggle, grid_domain, initial_state, step_cpu, cell_index, world_cell, encode_snapshot, decode_snapshot } from '../src/js/cellular.js';
import { default_document, read_document, serialize_document } from '../src/js/settings.js';
import { source_period } from '../src/js/loops.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
const fixture=(patch={})=>validate_config({...default_config(),playing:false,gridWidth:32,gridHeight:32,boundary:'None',resonatorRotationDegrees:0,sourceRadius:0,coupling:0,damping:0,pulseOnSteps:2,pulseOffSteps:3,waves_list:[{x:0,y:0,amplitude:1,frequency:0,phase_multiplier:1,phase_offset:Math.PI/2,waveform:'sine'}],...patch});
test('new scenes start in particles with the requested hexagon, grid, and seven-source arrangement',()=>{
 const doc=default_document();assert.equal(doc.mode,'particles');const p=doc.particles;
 assert.equal(p.smoothing,75);assert.equal(p.gridWidth,512);assert.equal(p.gridHeight,512);assert.equal(p.sourcePulsing,true);assert.equal(p.sourcesPlaying,true);assert.equal(p.pulseOnSteps,p.speed);assert.equal(p.pulseOffSteps,2*p.speed);
 for(const cfg of [doc.continuous,p]){assert.equal(cfg.speed,60);assert.equal(cfg.boundary,'Hexagon');assert.equal(cfg.radius,9);assert.equal(cfg.boundaryRotationDegrees,90);assert.equal(cfg.resonatorRotationDegrees,0);assert.equal(cfg.waves_list.length,7);cfg.waves_list.slice(0,6).forEach((r,i)=>{near(r.x,3*Math.cos(i*Math.PI/3));near(r.y,3*Math.sin(i*Math.PI/3));assert.equal(r.frequency,1);assert.equal(r.amplitude,1);});assert.equal(cfg.waves_list[6].x,0);assert.equal(cfg.waves_list[6].y,0);assert.equal(cfg.waves_list[6].amplitude,3);assert.equal(cfg.waves_list[6].frequency,.5);}
 assert.equal(Object.hasOwn(doc.continuous,'sourcePulsing'),false);
});
test('pulsing has exact step intervals and never freezes phase or changes the master switch',()=>{
 const cfg=fixture();assert.deepEqual(Array.from({length:12},(_,i)=>source_force_at(cfg,i)),[true,true,false,false,false,true,true,false,false,false,true,true]);
 for(let n=0;n<20;n++){assert.equal(source_step_at(cfg,n),n);assert.equal(source_playing_at(cfg,n),true);}assert.equal(cfg.sourcesPlaying,true);
 for(let n=0;n<20;n++)assert.equal(source_force_at({...cfg,sourcePulsing:false},n),true);
 const paused={...cfg,sourcesPlaying:false};for(let n=0;n<20;n++)assert.equal(source_force_at(paused,n),false);
 const stopped={...cfg,sourcesPlaying:false,source_history:record_source_toggle(cfg,1,false)},resumed={...cfg,source_history:record_source_toggle(stopped,4,true)};
 assert.equal(source_step_at(resumed,7),4);assert.deepEqual(Array.from({length:7},(_,i)=>source_force_at(resumed,i)),[true,false,false,false,false,true,true]);
});
test('automatic off intervals remove force while existing displacement and velocity continue',()=>{
 const cfg=fixture(),d=grid_domain(cfg),c=world_cell({x:0,y:0},d),i=cell_index(c.x,c.y,d);let state=initial_state(cfg,d),previousVelocity=0;
 for(let n=0;n<12;n++){const next=step_cpu(state,n,cfg,d);if(source_force_at(cfg,n))assert.ok(next[i*4+1]>previousVelocity);else near(next[i*4+1],previousVelocity);assert.ok(next[i*4]>=state[i*4]);previousVelocity=next[i*4+1];state=next;}
});
test('legacy files retain continuous forcing and new pulse durations validate as positive integers',()=>{
 const legacy=fixture();delete legacy.sourcePulsing;delete legacy.pulseOnSteps;delete legacy.pulseOffSteps;legacy.speed=45;
 const restored=validate_config(legacy);assert.equal(restored.sourcePulsing,false);assert.equal(restored.pulseOnSteps,45);assert.equal(restored.pulseOffSteps,90);
 for(const key of ['pulseOnSteps','pulseOffSteps'])for(const value of [0,-1,1.5,NaN,Infinity,1e9+1])assert.throws(()=>fixture({[key]:value}));assert.throws(()=>fixture({sourcePulsing:'true'}));
});
test('pulse schedules survive saved state and replay with a frozen manual-source clock',()=>{
 let cfg=fixture({sourcesPlaying:false,source_history:[{step:0,playing:true},{step:3,playing:false}]}),d=grid_domain(cfg),state=initial_state(cfg,d);for(let n=0;n<8;n++)state=step_cpu(state,n,cfg,d);
 cfg={...cfg,step:8,sourceStep:3,snapshot:encode_snapshot(state,32,32)};const doc=default_document();doc.particles=cfg;const restored=read_document(JSON.parse(JSON.stringify(serialize_document('particles',doc)))).particles;
 assert.equal(restored.sourcePulsing,true);assert.equal(restored.pulseOnSteps,2);assert.equal(restored.pulseOffSteps,3);assert.equal(restored.sourceStep,3);assert.deepEqual(decode_snapshot(restored.snapshot),state);
 let replay=initial_state(restored,d);for(let n=0;n<8;n++)replay=step_cpu(replay,n,restored,d);assert.deepEqual(replay,state);
});
test('seamless-loop periods include pulsing, including constant forces and empty/disabled sources',()=>{
 const cfg=default_config();assert.equal(source_period(cfg,400),360);assert.equal(source_period(cfg,300),null);assert.equal(source_period({...cfg,sourcePulsing:false},400),120);
 const constant=fixture();assert.equal(source_period(constant,20),5);assert.equal(source_period({...constant,sourcePulsing:false},20),0);assert.equal(source_period({...cfg,sourcesPlaying:false},400),0);assert.equal(source_period({...cfg,waves_list:[]},400),0);
 assert.equal(source_period({...constant,pulseOnSteps:1e9,pulseOffSteps:1e9},20),null);
});
