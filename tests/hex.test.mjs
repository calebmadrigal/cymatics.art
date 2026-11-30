import test from 'node:test';
import assert from 'node:assert/strict';
import { default_config,validate_config,hex_kernel_cells,preset_hex_kernel,resize_hex_kernel,kernel_dimensions,kernel_weights,grid_domain,cell_world,world_cell,kernel_neighbor,initial_state,step_cpu,cell_index,encode_snapshot,decode_snapshot } from '../src/js/cellular.js';
import { add_png_config,read_png_config } from '../src/js/png.js';
const near=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
const hex=(patch={})=>validate_config({...default_config(),cellShape:'hexagon',gridWidth:48,gridHeight:48,...patch});
test('Square remains the default and older square configurations preserve their coefficients',()=>{
    const cfg=default_config(),legacy=structuredClone(cfg);delete legacy.cellShape;delete legacy.kernelRadius;delete legacy.custom_hex_kernel;
    const restored=validate_config(legacy);assert.equal(cfg.cellShape,'square');assert.equal(restored.cellShape,'square');assert.deepEqual(restored.custom_kernel,cfg.custom_kernel);assert.deepEqual(kernel_weights(restored),kernel_weights(cfg));
});
test('hexagonal radius counts complete rings with one center and six neighbors at radius 1',()=>{
    for(let radius=0;radius<=7;radius++){
        const cells=hex_kernel_cells(radius);assert.equal(cells.length,1+3*radius*(radius+1));assert.equal(new Set(cells.map(p=>p.q+','+p.r)).size,cells.length);assert.equal(cells.filter(p=>p.q===0&&p.r===0).length,1);
        for(const p of cells)assert.ok(Math.max(Math.abs(p.q),Math.abs(p.r),Math.abs(p.q+p.r))<=radius);
    }
    const cfg=hex(),weights=kernel_weights(cfg);assert.deepEqual(kernel_dimensions(cfg),{width:3,height:3});assert.equal(hex_kernel_cells(1).length,7);assert.equal(weights.filter(v=>v!==0).length,7);near(weights[4],-1);near(weights.reduce((a,b)=>a+b,0),0);assert.equal(weights[0],0);assert.equal(weights[8],0);
});
test('radius changes retain overlapping coefficients and add zero-valued outer rings',()=>{
    const original=hex_kernel_cells(1).map((_,i)=>i-3),grown=resize_hex_kernel(original,1,3);
    assert.equal(grown.length,37);assert.deepEqual(resize_hex_kernel(grown,3,1),original);for(const p of hex_kernel_cells(3))if(Math.max(Math.abs(p.q),Math.abs(p.r),Math.abs(p.q+p.r))>1)assert.equal(grown[p.index],0);
});
test('hexagonal world coordinates round-trip and six neighbors are equally spaced on odd and even rows',()=>{
    const d=grid_domain(hex({boundary:'None'}));
    for(const y of [-3,-2,-1,0,1,16,17,47,50])for(const x of [-2,0,1,24,47,50])assert.deepEqual(world_cell(cell_world(x,y,d),d),{x,y});
    for(const y of [16,17]){
        const center=cell_world(24,y,d),positions=[];
        for(const p of hex_kernel_cells(1).filter(p=>p.q||p.r)){const n=kernel_neighbor(24,y,p.q,p.r,d),point=cell_world(n.x,n.y,d);near(Math.hypot(point.x-center.x,point.y-center.y),d.cellSize);positions.push(n.x+','+n.y);}
        assert.equal(new Set(positions).size,6);
    }
    const origin=cell_world(24,24,d);near(origin.x,0);near(origin.y,0);
});
test('an impulse preserves sixfold propagation symmetry in a hexagonal lattice',()=>{
    const cfg=hex({boundary:'None',waves_list:[],starting_points:[{x:0,y:0,value:1}],damping:0}),d=grid_domain(cfg);let state=initial_state(cfg,d);
    for(let step=0;step<6;step++)state=step_cpu(state,step,cfg,d);
    const center=world_cell({x:0,y:0},d),directions=hex_kernel_cells(1).filter(p=>p.q||p.r);
    for(let radius=1;radius<=4;radius++){
        const values=directions.map(p=>{const n=kernel_neighbor(center.x,center.y,p.q*radius,p.r*radius,d);return state[cell_index(n.x,n.y,d)*4];});
        for(const value of values)near(value,values[0],1e-5);
    }
});
test('hexagonal presets balance the current cell and preserve uniform interiors',()=>{
    for(const rule of ['Circular ripples','Soft Gaussian waves','Cardinal waves','Diagonal waves','Horizontal waves','Vertical waves','Gaussian diffusion','Mexican hat waves']){
        const cfg=hex({cellRule:rule,kernelRadius:2,custom_hex_kernel:preset_hex_kernel(rule,2),defaultValue:2,waves_list:[],boundary:'None'}),d=grid_domain(cfg),weights=kernel_weights(cfg),next=step_cpu(initial_state(cfg,d),0,cfg,d);
        near(weights.reduce((a,b)=>a+b,0),0);near(next[(24*48+24)*4],2);assert.equal(preset_hex_kernel(rule,2).length,19);
    }
});
test('point forces drive a single nearest hexagon and circular footprints reach all six neighbors equally',()=>{
    const source={x:0,y:0,amplitude:1,frequency:0,phase_multiplier:0,phase_offset:Math.PI/2,waveform:'sine'},cfg=hex({boundary:'None',coupling:0,damping:0,sourceRadius:0,waves_list:[source]}),d=grid_domain(cfg),state=initial_state(cfg,d),point=world_cell(source,d),next=step_cpu(state,0,cfg,d);
    assert.equal(next.filter((v,i)=>i%4===0&&v!==0).length,1);near(next[cell_index(point.x,point.y,d)*4],.8*.8*.12);
    const spread=step_cpu(state,0,{...cfg,sourceRadius:1.5},d),neighbors=hex_kernel_cells(1).filter(p=>p.q||p.r).map(p=>{const n=kernel_neighbor(point.x,point.y,p.q,p.r,d);return spread[cell_index(n.x,n.y,d)*4];});
    assert.ok(neighbors[0]>0);for(const value of neighbors)near(value,neighbors[0]);
});
test('hexagonal masks and reflecting boundaries retain a constant field including star notches',()=>{
    for(const boundary of ['Circle','Ellipse','Square','Rectangle','Pentagram','Hexagram']){
        const cfg=hex({boundary,waves_list:[],defaultValue:1}),d=grid_domain(cfg),next=step_cpu(initial_state(cfg,d),0,cfg,d);assert.ok(d.active>0&&d.active<d.width*d.height);
        for(let i=0;i<d.mask.length;i++)if(d.mask[i])near(next[i*4],1,1e-5);
    }
});
test('hexagonal snapshots and PNG settings retain topology, radius and both custom kernels',async()=>{
    const cfg=hex({step:3,sourceStep:3}),d=grid_domain(cfg);let state=initial_state(cfg,d);for(let n=0;n<3;n++)state=step_cpu(state,n,cfg,d);
    const saved={...cfg,snapshot:encode_snapshot(state,d.width,d.height)};assert.deepEqual(decode_snapshot(saved.snapshot),state);
    const png=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64')],{type:'image/png'});
    assert.deepEqual(validate_config(await read_png_config(await add_png_config(png,saved))),saved);
});
test('hexagonal shape/radius validation and center-only custom kernels work',()=>{
    const cfg=hex();for(const patch of [{cellShape:'triangle'},{kernelRadius:-1},{kernelRadius:1.5},{kernelRadius:8},{custom_hex_kernel:[]},{custom_hex_kernel:[NaN,1,1,-6,1,1,1]}])assert.throws(()=>validate_config({...cfg,...patch}));
    const center=hex({cellRule:'Custom',kernelRadius:0,custom_hex_kernel:[-1],defaultValue:1,waves_list:[],boundary:'None',damping:0}),d=grid_domain(center),next=step_cpu(initial_state(center,d),0,center,d);near(next[(24*48+24)*4],.36);
});
