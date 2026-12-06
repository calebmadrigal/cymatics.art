import test from 'node:test';
import assert from 'node:assert/strict';
import {default_config,validate_config,grid_domain,initial_state,step_cpu,cell_world,world_cell,reflected_sample,preset_kernel,preset_hex_kernel} from '../src/js/cellular.js';
import {validate_walls,wall_clearance,first_wall_hit,reflect_wall_path,simplify_stroke,MAX_WALL_SEGMENTS} from '../src/js/walls.js';
import {default_document,read_document,serialize_document} from '../src/js/settings.js';
import {source_period} from '../src/js/loops.js';
import {add_png_config,read_png_config} from '../src/js/png.js';
const config=patch=>{const cfg={...default_config(),gridWidth:32,gridHeight:32,boundary:'None',waves_list:[],sourcePulsing:false,resonatorRotationDegrees:0,boundaryRotationDegrees:0,...patch};cfg.custom_kernel=preset_kernel(cfg.cellRule,cfg.kernelWidth,cfg.kernelHeight);cfg.custom_hex_kernel=preset_hex_kernel(cfg.cellRule,cfg.kernelRadius);return validate_config(cfg);};
const line={type:'line',x1:0,y1:-20,x2:0,y2:20};
const near=(a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
test('wall schema validates point, line and stroke geometry and migrates older settings',()=>{
    const cfg=default_config();assert.deepEqual(cfg.walls_list,[]);delete cfg.walls_list;assert.deepEqual(validate_config(cfg).walls_list,[]);
    const walls=[{type:'point',x:1,y:2},line,{type:'stroke',points:[{x:-1,y:0},{x:0,y:1},{x:1,y:0}]}];assert.deepEqual(validate_walls(walls),walls);
    for(const walls of [null,[{type:'point',x:Infinity,y:0}],[{type:'line',x1:0,y1:0,x2:'1',y2:2}],[{type:'stroke',points:[{x:0,y:0}]}],[{type:'other'}]])assert.throws(()=>validate_walls(walls));
    assert.throws(()=>validate_walls([{type:'stroke',points:Array.from({length:MAX_WALL_SEGMENTS+2},(_,x)=>({x,y:0}))}]));
});
test('point walls target the nearest cell and wall masks work on square and hexagonal grids',()=>{
    for(const cellShape of ['square','hexagon']){
        const cfg=config({cellShape,walls_list:[{type:'point',x:.12,y:.23},line]}),d=grid_domain(cfg),cell=world_cell({x:.12,y:.23},d);
        assert.equal(d.mask[cell.y*d.width+cell.x],0);assert.ok(d.active>0&&d.active<d.width*d.height);
        assert.ok(wall_clearance(cell_world(cell.x,cell.y,d),d)<0);assert.equal(initial_state({...cfg,starting_points:[{x:.12,y:.23,value:9}]},d).filter(v=>v===9).length,0);
    }
});
test('finite wall segments reflect from both sides with the configured reflection power',()=>{
    const cfg=config({walls_list:[line],defaultValue:2}),d=grid_domain(cfg),state=initial_state(cfg,d);
    for(const side of [-1,1])for(const power of [0,50,100,200]){
        const origin={x:side*1.2,y:.4},target=world_cell({x:-side*1.2,y:.4},d);
        near(reflected_sample(state,target.x,target.y,2,d,{...cfg,reflectionPower:power},origin),2*power/100);
    }
    const finite=grid_domain(config({walls_list:[{...line,y1:-2,y2:2}]}));assert.equal(first_wall_hit({x:-2,y:4},{x:2,y:4},finite),null);assert.ok(first_wall_hit({x:-2,y:2.2},{x:2,y:2.2},finite));
});
test('wide kernels and Gaussian source footprints cannot tunnel through interior walls',()=>{
    for(const cellShape of ['square','hexagon']){
        const cfg=config({cellShape,walls_list:[line],cellRule:'Soft Gaussian waves',kernelWidth:9,kernelHeight:3,kernelRadius:3,starting_points:[{x:-2,y:0,value:1}]}),d=grid_domain(cfg);let state=initial_state(cfg,d);
        for(let n=0;n<5;n++)state=step_cpu(state,n,cfg,d);
        for(let y=0;y<d.height;y++)for(let x=0;x<d.width;x++)if(cell_world(x,y,d).x>0)near(state[(y*d.width+x)*4],0);
        const forced=config({cellShape,walls_list:[line],sourceRadius:3,waves_list:[{x:-1.2,y:.4,amplitude:1,frequency:0,phase_multiplier:0,phase_offset:Math.PI/2,waveform:'sine'}]}),domain=grid_domain(forced),next=step_cpu(initial_state(forced,domain),0,forced,domain);
        assert.ok(next.some(v=>v>0));for(let y=0;y<domain.height;y++)for(let x=0;x<domain.width;x++)if(cell_world(x,y,domain).x>0)near(next[(y*domain.width+x)*4],0);
    }
});
test('many narrow-gap bounces stop conservatively rather than crossing another wall',()=>{
    const cfg=config({gridWidth:33,walls_list:[{...line,x1:-.7,x2:-.7},{...line,x1:.7,x2:.7}]}),d=grid_domain(cfg),path=reflect_wall_path({x:0,y:0},{x:7*d.cellSize,y:0},d,100);assert.equal(path.exhausted,true);near(path.gain,1);
});
test('freehand simplification preserves endpoints, corners and closed strokes',()=>{
    assert.deepEqual(simplify_stroke([{x:0,y:0},{x:1,y:0},{x:2,y:0}],.1),[{x:0,y:0},{x:2,y:0}]);
    const loop=[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1},{x:0,y:0}];assert.deepEqual(simplify_stroke(loop,.1),loop);
});
test('interior walls survive unified JSON and PNG and remain particle-only',async()=>{
    const doc=default_document();doc.particles.walls_list=[line,{type:'point',x:2,y:1}];const saved=serialize_document('particles',doc),png=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64')],{type:'image/png'});
    for(const input of [JSON.parse(JSON.stringify(saved)),await read_png_config(await add_png_config(png,saved))]){const restored=read_document(input);assert.deepEqual(restored.particles.walls_list,doc.particles.walls_list);assert.equal(Object.hasOwn(restored.continuous,'walls_list'),false);}
});

test('paths ending on rounded tips reflect once, including overlapping stroke ends',()=>{
    const cfg=config({gridWidth:40,gridHeight:40,boundary:'Ellipse',boundaryWidth:8,boundaryHeight:6,walls_list:[{type:'stroke',points:[{x:-3,y:-2},{x:-2,y:-1},{x:-3,y:0}]}]}),d=grid_domain(cfg),path=reflect_wall_path(cell_world(14,16,d),cell_world(13,16,d),d,50);
    assert.equal(path.exhausted,false);near(path.gain,.5);
});
test('loop periods exclude sources buried in interior walls',()=>{
    const cfg=config({walls_list:[line],waves_list:[{x:0,y:0,amplitude:1,frequency:Math.SQRT2,phase_multiplier:1,phase_offset:0,waveform:'sine'}]});
    assert.equal(source_period(cfg,300,grid_domain(cfg)),0);
});
