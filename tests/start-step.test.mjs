import test from 'node:test';
import assert from 'node:assert/strict';
import { start_step, particle_at_step, document_at_step } from '../src/js/start_step.js';
import { default_config, validate_config } from '../src/js/cellular.js';
import { default_document, read_document } from '../src/js/settings.js';
import { view_domain } from '../src/js/domain.js';

test('optional start step distinguishes zero from blank and rejects invalid steps',()=>{
    for(const empty of ['',null,undefined])assert.equal(start_step(empty,17),17);
    assert.equal(start_step('0',17),0);assert.equal(start_step('1000000000',17),1e9);
    for(const invalid of [-1,'-1','1.5',Infinity,NaN,'abc',1e9+1])assert.throws(()=>start_step(invalid,17),/whole number/);
});
test('retargeting reconstructs both clocks and source playback as of the selected step',()=>{
    const original={...default_config(),step:20,sourceStep:10,sourcesPlaying:true,snapshot:{data:'original'},source_history:[{step:0,playing:true},{step:4,playing:false},{step:14,playing:true}]};
    const copy=structuredClone(original);
    for(const [step,sourceStep,playing,length]of [[0,0,true,1],[4,4,false,2],[10,4,false,2],[16,6,true,3],[25,15,true,3]]){
        const cfg=particle_at_step(original,step);assert.equal(cfg.step,step);assert.equal(cfg.sourceStep,sourceStep);assert.equal(cfg.sourcesPlaying,playing);assert.equal(cfg.source_history.length,length);assert.equal('snapshot'in cfg,false);validate_config(cfg);
    }
    assert.deepEqual(original,copy);assert.deepEqual(particle_at_step(original,20),original);
});
test('source pulses use simulation steps without subtracting off intervals from phase',()=>{
    const cfg={...default_config(),step:10,sourceStep:10,sourcePulsing:true,pulseOnSteps:2,pulseOffSteps:3};
    assert.equal(particle_at_step(cfg,7).sourceStep,7);
    assert.equal(particle_at_step({...cfg,sourcesPlaying:false},0).sourceStep,0);
    assert.equal(particle_at_step({...cfg,sourcesPlaying:false},12).sourceStep,0);
});
test('open Wave grids retain current framing with valid history when rewound to zero or an earlier step',()=>{
    const base=default_config(),first=view_domain(base,2),last=view_domain({...base,xCenter:2,yHeight:8},.5);
    const cfg={...base,boundary:'None',step:10,sourceStep:10,domain_view:last,domain_history:[{step:0,view:first},{step:8,view:last}]};
    for(const step of [0,3,8,15]){
        const result=particle_at_step(cfg,step);validate_config(result);assert.deepEqual(result.domain_view,last);assert.deepEqual(result.domain_history.at(-1).view,last);assert.ok(result.domain_history.every(event=>event.step<=step));assert.equal(result.domain_history[0].step,0);
    }
    assert.deepEqual(particle_at_step(cfg,0).domain_history,[{step:0,view:last}]);
    const direct={...cfg,updateModel:'direct',domain_history:[]};assert.deepEqual(particle_at_step(direct,0).domain_history,[]);
});
test('documents preserve inactive mode settings and keep Continuous mode independent of steps',()=>{
    const doc=default_document();doc.particles.step=12;doc.particles.sourceStep=12;const before=structuredClone(doc);
    const result=document_at_step(doc,0);assert.equal(result.particles.step,0);assert.deepEqual(result.continuous,doc.continuous);read_document(result);assert.deepEqual(doc,before);
    doc.mode='continuous';assert.deepEqual(document_at_step(doc,0),doc);
});
