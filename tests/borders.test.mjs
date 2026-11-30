import test from 'node:test';
import assert from 'node:assert/strict';
import {default_config,validate_config} from '../src/js/cymatics.js';
import {default_config as particle_defaults,validate_config as validate_particles} from '../src/js/cellular.js';
import {read_document,serialize_document,default_document} from '../src/js/settings.js';
test('border defaults migrate older files and validate both mode color settings',()=>{
    for(const [defaults,validate]of [[default_config,validate_config],[particle_defaults,validate_particles]]){
        const cfg=defaults();assert.equal(cfg.boundaryBorderColor,'#000000');delete cfg.boundaryBorderColor;assert.equal(validate(cfg).boundaryBorderColor,'#000000');
        assert.equal(validate({...cfg,boundaryBorderColor:'#df33e0'}).boundaryBorderColor,'#df33e0');
        for(const color of ['red','#fff','#00000000',null,1])assert.throws(()=>validate({...cfg,boundaryBorderColor:color}));
    }
    const doc=default_document();doc.continuous.boundaryBorderColor='#123456';doc.particles.boundaryBorderColor='#abcdef';const saved=read_document(serialize_document('particles',doc));assert.equal(saved.continuous.boundaryBorderColor,'#123456');assert.equal(saved.particles.boundaryBorderColor,'#abcdef');
});

test('border widths default to two pixels, accept zero and fractions, and round trip in both modes',()=>{
    for(const [defaults,validate]of [[default_config,validate_config],[particle_defaults,validate_particles]]){
        const cfg=defaults();assert.equal(cfg.boundaryBorderWidth,2);delete cfg.boundaryBorderWidth;assert.equal(validate(cfg).boundaryBorderWidth,2);
        for(const width of [0,.5,2,8,10000000])assert.equal(validate({...cfg,boundaryBorderWidth:width}).boundaryBorderWidth,width);
        for(const width of [-1,NaN,Infinity,null,'2'])assert.throws(()=>validate({...cfg,boundaryBorderWidth:width}));
    }
    const doc=default_document();doc.continuous.boundaryBorderWidth=0;doc.particles.boundaryBorderWidth=5.5;
    const saved=read_document(JSON.parse(JSON.stringify(serialize_document('continuous',doc))));assert.equal(saved.continuous.boundaryBorderWidth,0);assert.equal(saved.particles.boundaryBorderWidth,5.5);
});
