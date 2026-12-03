import test from 'node:test';
import assert from 'node:assert/strict';
import { open_domain_layout, view_domain, validate_domain_history } from '../src/js/domain.js';
import { default_config, validate_config, grid_domain, initial_state, step_cpu, cell_world, world_cell, cell_index, encode_snapshot, reflected_sample } from '../src/js/cellular.js';
import { screen_to_world } from '../src/js/geometry.js';
const config=patch=>validate_config({...default_config(),boundary:'None',gridWidth:64,gridHeight:64,playing:false,waves_list:[],sourcePulsing:false,...patch});
test('open grids cover wide, tall and rotated views with regular square or hexagonal cells',()=>{
 for(const cellShape of ['square','hexagon'])for(const aspect of [.4,1,2.8])for(const rotationDegrees of [0,37,90]){
  let cfg=config({cellShape,rotationDegrees,xCenter:3,yCenter:-2,yHeight:12});cfg=config({...cfg,domain_view:view_domain(cfg,aspect)});const d=grid_domain(cfg),layout=open_domain_layout(cfg);
  assert.ok(d.width<=64&&d.height<=64&&d.width>=16&&d.height>=16);assert.ok(d.openPadding>0);assert.equal(d.walls.length,0);assert.equal(d.active,d.width*d.height);assert.equal(d.cellSize,layout.cellSize);
  for(const [x,y]of [[0,0],[aspect*100,0],[0,100],[aspect*100,100]]){const p=screen_to_world(x,y,aspect*100,100,cfg),c=world_cell(p,d);assert.ok(c.x>=2&&c.x<d.width-2&&c.y>=2&&c.y<d.height-2,JSON.stringify({c,d,aspect,cellShape}));}
 }
});
test('view-based snapshot dimensions validate and both clocks and repeated-step view history survive storage',()=>{
 let cfg=config({gridWidth:96,gridHeight:96});const first=view_domain(cfg,2),last=view_domain({...cfg,xCenter:2,yHeight:8},.5);
 cfg=config({...cfg,domain_view:last,domain_history:[{step:0,view:first},{step:0,view:last}],step:3,sourceStep:3});const d=grid_domain(cfg),snapshot=encode_snapshot(initial_state(cfg,d),d.width,d.height);
 assert.equal(validate_config({...cfg,snapshot}).snapshot.width,d.width);assert.notEqual(d.width,d.height);
 assert.deepEqual(validate_config(JSON.parse(JSON.stringify(cfg))).domain_history,cfg.domain_history);
 assert.throws(()=>validate_config({...cfg,snapshot:{...snapshot,width:96,height:96}}),/snapshot/);
 assert.throws(()=>validate_domain_history([{step:1,view:first}],first),/history/);
 assert.throws(()=>validate_domain_history([{step:0,view:first}],last),/match/);
 assert.throws(()=>view_domain({...cfg,yHeight:NaN},1),/view/);
});
test('open ghost cells continue outgoing motion instead of mirroring a square wall',()=>{
 const cfg=config({domain_view:view_domain(default_config(),2)}),d=grid_domain(cfg),state=initial_state(cfg,d),p=cell_world(d.width-1,Math.floor(d.height/2),d),i=cell_index(d.width-1,Math.floor(d.height/2),d);
 state[i*4]=2;state[i*4+1]=.1;
 const ghost=reflected_sample(state,d.width,Math.floor(d.height/2),2,d,cfg);
 assert.ok(ghost<2&&ghost>0);assert.equal(d.geometry.kind,0);assert.equal(d.walls.length,0);
});
test('an outgoing horizontal wave exits an open grid without a visible returning pulse',()=>{
 let cfg=config({gridWidth:128,gridHeight:64,cellRule:'Horizontal waves',kernelWidth:3,kernelHeight:1,custom_kernel:[.5,-1,.5],coupling:1,damping:0,yHeight:8});cfg=config({...cfg,domain_view:view_domain(cfg,2)});
 const d=grid_domain(cfg);let state=initial_state(cfg,d);const row=Math.floor(d.height/2),center=Math.floor(d.width*.35),sigma=4,c=.8/Math.sqrt(2);
 for(let y=0;y<d.height;y++)for(let x=0;x<d.width;x++){const z=(x-center)/sigma,u=Math.exp(-z*z/2),i=(y*d.width+x)*4;state[i]=u;state[i+1]=c*(x-center)/(sigma*sigma)*u/.8;}
 const startEnergy=Array.from({length:d.width},(_,x)=>state[(row*d.width+x)*4]**2).reduce((a,b)=>a+b,0);
 for(let step=0;step<320;step++)state=step_cpu(state,step,cfg,d);
 const finalEnergy=Array.from({length:d.width},(_,x)=>state[(row*d.width+x)*4]**2).reduce((a,b)=>a+b,0);
 assert.ok(finalEnergy/startEnergy<.01,`Returning energy ratio ${finalEnergy/startEnergy}`);
});
