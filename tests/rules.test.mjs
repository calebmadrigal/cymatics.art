import test from 'node:test';
import assert from 'node:assert/strict';
import {RULE_DEFAULTS,RULE_KEYS,parse_counts,cell_response,handle_value,direct_value} from '../src/js/rules.js';
import {cellular_preset} from '../src/js/cellular_presets.js';
import {default_config,validate_config,grid_domain,kernel_weights,initial_state,step_cpu,cell_world,world_cell,cell_index,kernel_neighbor,hex_kernel_cells,reflected_sample,encode_snapshot} from '../src/js/cellular.js';
import {open_domain_layout,view_domain} from '../src/js/domain.js';
import {default_document,serialize_document,read_document} from '../src/js/settings.js';
const near=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
const cfg=patch=>validate_config({...default_config(),updateModel:'direct',kernelScaling:'raw',boundaryResponse:'fixed',gridWidth:32,gridHeight:32,boundary:'None',waves_list:[],sourcePulsing:false,damping:0,starting_points:[],...patch});
function at(state,d,x,y){return state[(y*d.width+x)*4];}
function points_config(base,points){const d=grid_domain(base);return validate_config({...base,starting_points:points.map(([x,y,value=1])=>({...cell_world(x,y,d),value}))});}
function evolve(config,steps){const d=grid_domain(config);let state=initial_state(config,d);for(let i=0;i<steps;i++)state=step_cpu(state,i,config,d);return {d,state};}
test('legacy settings retain all wave defaults, normalization, and dynamics',()=>{
 const modern=default_config(),old={...modern};for(const key of RULE_KEYS)delete old[key];const migrated=validate_config(old);
 for(const key of RULE_KEYS)assert.deepEqual(migrated[key],RULE_DEFAULTS[key]);
 const a=grid_domain({...modern,gridWidth:32,gridHeight:32}),b=grid_domain({...migrated,gridWidth:32,gridHeight:32});assert.deepEqual(a.info,b.info);
 const initial=initial_state(modern,a);assert.deepEqual(step_cpu(initial,0,modern,a),step_cpu(initial,0,migrated,b));
 assert.equal(validate_config({...old,updateModel:'direct'}).kernelScaling,'raw');assert.equal(validate_config({...old,updateModel:'direct'}).boundaryResponse,'fixed');
});
test('raw, unit-sum and current wave scaling preserve their defined coefficients',()=>{
 const base=cfg({cellShape:'hexagon',cellRule:'Custom',kernelRadius:1,custom_hex_kernel:Array(7).fill(1)});
 assert.ok(kernel_weights(base).filter(v=>v).every(v=>v===1));near(kernel_weights({...base,kernelScaling:'unit-sum'}).reduce((a,b)=>a+b,0),1);
 assert.ok(kernel_weights({...base,kernelScaling:'wave'}).filter(v=>v).every(v=>Math.abs(v-1/6)<1e-7));
 assert.throws(()=>cfg({kernelScaling:'unit-sum',cellRule:'Custom',custom_kernel:Array(25).fill(0)}),/nonzero/);
});
test('cell responses include inclusive thresholds/bands and state-dependent birth/survival',()=>{
 const c={...RULE_DEFAULTS,onValue:900,offValue:0};assert.equal(cell_response(18,0,0,c),18);
 c.cellResponse='threshold';assert.equal(cell_response(.5,0,0,c),900);assert.equal(cell_response(.49,0,0,c),0);
 c.cellResponse='band-pass';for(const n of [.5,1,1.5])assert.equal(cell_response(n,0,0,c),900);assert.equal(cell_response(2,0,0,c),0);
 c.cellResponse='birth-survival';assert.equal(cell_response(0,0,3,c),900);assert.equal(cell_response(0,0,2,c),0);assert.equal(cell_response(0,1,2,c),900);assert.equal(cell_response(0,1,4,c),0);
});
test('value handling clamps, wraps negative values, and resets strictly outside enabled limits',()=>{
 const c={...RULE_DEFAULTS,valueMin:-2,valueMax:3};assert.equal(handle_value(200,c),200);assert.equal(handle_value(20000,c),10000);
 c.valueHandling='clamp';assert.equal(handle_value(-5,c),-2);assert.equal(handle_value(8,c),3);
 c.valueHandling='wrap';assert.equal(handle_value(3,c),-2);assert.equal(handle_value(-3,c),2);assert.equal(handle_value(8,c),-2);
 Object.assign(c,{valueHandling:'reset',valueMin:0,valueMax:1000,resetAbove:true,resetBelow:false,resetValue:0});assert.equal(handle_value(1000,c),1000);assert.equal(handle_value(1001,c),0);assert.equal(handle_value(-4,c),-4);c.resetBelow=true;assert.equal(handle_value(-4,c),0);
});
test('replace and accumulate apply sources and attenuation before value handling',()=>{
 const c={...RULE_DEFAULTS};assert.equal(direct_value(3,8,0,2,c),5);c.directOperation='accumulate';c.cellularStepSize=.25;assert.equal(direct_value(4,8,0,2,c),11);
 c.valueHandling='reset';c.valueMax=5;c.resetValue=-1;assert.equal(direct_value(4,8,0,2,c),-1);assert.equal(direct_value(4,8,0,2,c,.1),1.1);
});
test('rule validation accepts empty count sets, rejects malformed values, and validates conditional ranges',()=>{
 assert.deepEqual(parse_counts('3, 2,3'),[2,3]);assert.deepEqual(parse_counts(''),[]);assert.deepEqual(parse_counts('224'),[224]);
 for(const bad of ['3,,4','-1','225','1.5',[null],[true],null])assert.throws(()=>parse_counts(bad));
 for(const patch of [{updateModel:'x'},{cellResponse:'x'},{kernelScaling:'x'},{valueHandling:'x'},{boundaryResponse:'x'},{cellularStepSize:-1},{onValue:10001},{responseLower:4,responseUpper:3},{valueHandling:'wrap',valueMin:1,valueMax:1},{resetAbove:'true'}])assert.throws(()=>cfg(patch));
 assert.deepEqual(cfg({birthCounts:[],survivalCounts:[]}).birthCounts,[]);
});
test('Direct replaces state without momentum, coupling, or hidden damping',()=>{
 const base=cfg({cellRule:'Custom',kernelWidth:1,kernelHeight:1,custom_kernel:[1],defaultValue:3,coupling:0,damping:1}),d=grid_domain(base),state=initial_state(base,d);for(let i=1;i<state.length;i+=4)state[i]=7;
 const next=step_cpu(state,0,base,d);for(let i=0;i<d.mask.length;i++){assert.equal(next[i*4],3);assert.equal(next[i*4+1],0);}
 const accumulate={...base,directOperation:'accumulate',cellularStepSize:.5};assert.equal(step_cpu(state,0,accumulate,d)[0],4.5);
});
test('fixed outside sampling bypasses reflection, boundary damping and wall tunneling',()=>{
 const base=cfg({boundary:'Square',radius:3,boundaryRotationDegrees:0,cellRule:'Custom',kernelWidth:1,kernelHeight:1,custom_kernel:[1],defaultValue:2,fixedOutsideValue:7,reflectionPower:0}),d=grid_domain(base),state=initial_state(base,d);
 assert.equal(reflected_sample(state,-1,10,2,d,base),7);assert.equal(reflected_sample(state,0,0,2,d,base),7);
 const next=step_cpu(state,0,base,d);for(let i=0;i<d.mask.length;i++)if(d.mask[i])assert.equal(next[i*4],2);
 const wall=cfg({walls_list:[{type:'line',x1:0,y1:-3,x2:0,y2:3}],fixedOutsideValue:11}),wd=grid_domain(wall),ws=initial_state(wall,wd),from={x:-1,y:0},to=world_cell({x:1,y:0},wd);
 assert.equal(reflected_sample(ws,to.x,to.y,0,wd,wall,from),11);
});
test('absorbing response attenuates Direct candidates only when explicitly selected',()=>{
 const c=cfg({cellRule:'Custom',kernelWidth:1,kernelHeight:1,custom_kernel:[1],defaultValue:1,boundaryResponse:'absorb'}),d=grid_domain(c),next=step_cpu(initial_state(c,d),0,c,d);near(next[0],.55);near(at(next,d,16,16),1);
});
test('Direct open lattices use fixed requested dimensions and no absorbing guard',()=>{
 let c=cfg({gridWidth:48,gridHeight:32});c=cfg({...c,domain_view:view_domain(c,2)});const a=grid_domain(c),b=grid_domain({...c,xCenter:99,yCenter:-30,yHeight:1,rotationDegrees:45});
 assert.equal(a.width,48);assert.equal(a.height,32);assert.equal(a.openPadding,0);assert.deepEqual(a.info,b.info);assert.equal(a.minX,b.minX);assert.equal(a.cellSize,b.cellSize);
 const snap=encode_snapshot(initial_state(c,a),48,32);assert.equal(validate_config({...c,snapshot:snap}).snapshot.width,48);assert.ok(open_domain_layout(c));
});
test('Game of Life is synchronous B3/S23, with blinkers, stable blocks and a translating glider',()=>{
 const base=validate_config(cellular_preset('life',{...default_config(),playing:false}));assert.equal(base.waves_list.length,0);assert.equal(base.sourcesPlaying,false);assert.equal(base.gridWidth,96);
 const blinker=points_config({...base,defaultValue:0},[[45,46],[46,46],[47,46]]),a=evolve(blinker,1),b=evolve(blinker,2);
 for(const [x,y]of [[46,45],[46,46],[46,47]])assert.equal(at(a.state,a.d,x,y),1);assert.deepEqual(b.state,initial_state(blinker,b.d));
 const block=points_config(base,[[45,45],[46,45],[45,46],[46,46]]);assert.deepEqual(evolve(block,8).state,initial_state(block,grid_domain(block)));
 const glider=points_config(base,[[41,40],[42,41],[40,42],[41,42],[42,42]]),g=evolve(glider,4),expected=points_config(base,[[42,41],[43,42],[41,43],[42,43],[43,43]]);assert.deepEqual(g.state,initial_state(expected,g.d));
 // Even if a nonzero center coefficient is entered, it never counts as a neighbor.
 const center={...blinker,custom_kernel:Array(9).fill(1)};assert.deepEqual(evolve(center,1).state,a.state);
});
test('birth/survival accepts large neighborhoods beyond one 32-bit rule word',()=>{
 const base=cfg({cellRule:'Custom',kernelWidth:15,kernelHeight:15,custom_kernel:Array(225).fill(1),cellResponse:'birth-survival',birthCounts:[224],survivalCounts:[],defaultValue:1});
 const c=points_config(base,[[16,16,0]]),{state,d}=evolve(c,1);assert.equal(at(state,d,16,16),1);assert.equal(at(state,d,15,16),0);
});
test('hex_func27l preset exactly matches the original domain and isolated first generations',()=>{
 const c=validate_config(cellular_preset('hex_func27l')),d=grid_domain(c);assert.equal(d.active,603457);assert.equal(c.starting_points.length,19);assert.equal(c.gridWidth,908);assert.ok(kernel_weights(c).filter(v=>v).every(v=>v===1));
 let state=initial_state(c,d);for(const [step,count]of [[0,19],[1,133],[2,114]]){if(step)state=step_cpu(state,step-1,c,d);let active=0;for(let i=0;i<d.mask.length;i++){assert.ok(state[i*4]===0||state[i*4]===900);if(state[i*4]===900)active++;assert.equal(state[i*4+1],0);}assert.equal(active,count);}
});
test('hex direct preset matches exactly-one Boolean dynamics over 28 generations',()=>{
 let c=cellular_preset('hex_func27l');c=validate_config({...c,gridWidth:200,gridHeight:200,starting_points:c.starting_points.map(p=>({...p,x:p.x*448/94,y:p.y*448/94}))});const d=grid_domain(c),offsets=hex_kernel_cells(1);let state=initial_state(c,d),ref=new Uint8Array(d.mask.length);for(let i=0;i<ref.length;i++)ref[i]=state[i*4]===900;
 for(let step=0;step<28;step++){
  const next=new Uint8Array(ref.length);for(let y=0;y<d.height;y++)for(let x=0;x<d.width;x++){const i=y*d.width+x;if(!d.mask[i])continue;let sum=0;for(const p of offsets){const n=kernel_neighbor(x,y,p.q,p.r,d),j=cell_index(n.x,n.y,d);if(j>=0&&d.mask[j])sum+=ref[j];}next[i]=sum===1;}
  state=step_cpu(state,step,c,d);for(let i=0;i<ref.length;i++)assert.equal(state[i*4],next[i]?900:0,`Generation ${step+1}, cell ${i}`);ref=next;
 }
});
test('all rule settings survive unified JSON and snapshot restore and presets do not mutate current settings',()=>{
 const current=default_config(),copy=structuredClone(current);for(const id of ['life','hex_func27l']){const c=validate_config(cellular_preset(id,current)),doc=default_document();doc.particles=c;const restored=read_document(serialize_document('particles',doc)).particles;for(const key of RULE_KEYS)assert.deepEqual(restored[key],c[key]);}assert.deepEqual(current,copy);
});
