import test from 'node:test';
import assert from 'node:assert/strict';
import { default_config, validate_config, validate_source, preset_kernel, resize_kernel, kernel_weights, grid_domain, initial_state, step_cpu, reflected_sample, source_drive, circle_points, encode_snapshot, decode_snapshot, generate_sources, record_source_toggle, source_playing_at, source_step_at, world_cell, cell_index, TAU } from '../src/js/cellular.js';
import { add_png_config, read_png_config } from '../src/js/png.js';
import { video_plan } from '../src/js/video.js';
import { boundary_geometry, inside_boundary, reflect_boundary_path, boundary_view_bounds, rotate_point } from '../src/js/geometry.js';
const near=(a,b,t=1e-5)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
const config=(patch={})=>validate_config({...default_config(),gridWidth:32,gridHeight:32,sourcePulsing:false,resonatorRotationDegrees:0,boundaryRotationDegrees:0,...patch});
test('defaults preserve separate app identity, sine source schema and zero starting state',()=>{
    const cfg=config(); assert.equal(cfg.app,'Cymatics.art/Particles'); assert.equal(cfg.playing,true); assert.equal(cfg.reflectionPower,100); assert.equal(cfg.defaultValue,0); assert.equal(cfg.cellRule,'Circular ripples');
    assert.equal(cfg.waves_list.length,1); assert.deepEqual(cfg.waves_list[0],{x:0,y:0,amplitude:1,frequency:1,phase_multiplier:-1,phase_offset:0,waveform:'sine'}); assert.equal(cfg.boundary,'Rectangle'); assert.equal(cfg.boundaryWidth,20); assert.equal(cfg.boundaryHeight,12.36); assert.ok(cfg.waves_list.every(r=>r.waveform==='sine'));
    assert.ok(initial_state(cfg).every(v=>v===0)); assert.deepEqual(validate_config(JSON.parse(JSON.stringify(cfg))),cfg);
    assert.throws(()=>validate_config({...cfg,app:'Cymatics.art'}));
});
test('phase multipliers, frequency and offsets control the sine force independently of cell values',()=>{
    const cfg=config({steps:60}), r=validate_source({x:0,y:0,amplitude:2,frequency:1,phase_multiplier:1,phase_offset:0});
    near(source_drive(r,15,cfg),2); near(source_drive({...r,phase_multiplier:-1},15,cfg),-2); near(source_drive({...r,phase_multiplier:0,phase_offset:TAU/4},99,cfg),2);
    near(source_drive({...r,frequency:2},7.5,cfg),2);
});
test('a source adds acceleration to existing displacement rather than replacing it',()=>{
    const cfg=config({boundary:'None',waves_list:[{x:0,y:0,amplitude:1,frequency:0,phase_multiplier:1,phase_offset:TAU/4}],sourceRadius:0,defaultValue:3,coupling:0,damping:0});
    const d=grid_domain(cfg), state=initial_state(cfg,d), p=world_cell({x:0,y:0},d),i=cell_index(p.x,p.y,d);
    const next=step_cpu(state,0,cfg,d); near(next[i*4+1],.8*.12); near(next[i*4],3+.8*.8*.12);
});
test('all positive-weight wave presets balance the center and preserve a uniform interior',()=>{
    for(const rule of ['Circular ripples','Soft Gaussian waves','Cardinal waves','Diagonal waves','Horizontal waves','Vertical waves','Gaussian diffusion']) {
        const cfg=config({cellRule:rule,boundary:'None',waves_list:[],defaultValue:2}),d=grid_domain(cfg),weights=kernel_weights(cfg);
        near(weights.reduce((a,b)=>a+b,0),0); const next=step_cpu(initial_state(cfg,d),0,cfg,d); near(next[(16*32+16)*4],2);
    }
});
test('the radial kernel and point impulse preserve quarter-turn symmetry',()=>{
    const cfg=config({boundary:'None',waves_list:[],starting_points:[{x:.2,y:.2,value:1}]}),d=grid_domain(cfg);
    let state=initial_state(cfg,d); const center=world_cell(cfg.starting_points[0],d);
    for(let step=0;step<8;step++)state=step_cpu(state,step,cfg,d);
    for(let n=1;n<5;n++)near(state[((center.y+n)*32+center.x)*4],state[(center.y*32+center.x+n)*4]);
});
test('kernel width and height resize independently, including even rectangular shapes',()=>{
    const old=[1,2,3,4,5,6,7,8,9],resized=resize_kernel(old,3,3,4,2); assert.equal(resized.length,8); assert.equal(resized[1*4+2],5);
    const cfg=config({cellRule:'Custom',kernelWidth:9,kernelHeight:3,custom_kernel:preset_kernel('Horizontal waves',9,3)});
    assert.equal(kernel_weights(cfg).length,27); assert.equal(initial_state(cfg).length,32*32*4);
    assert.throws(()=>validate_config({...cfg,custom_kernel:[1]}));
});
test('Custom center weights participate in the update',()=>{
    const cfg=config({boundary:'None',waves_list:[],defaultValue:1,cellRule:'Custom',kernelWidth:1,kernelHeight:1,custom_kernel:[-1],damping:0}),d=grid_domain(cfg);
    const next=step_cpu(initial_state(cfg,d),0,cfg,d); near(next[(16*32+16)*4],.36);
});
test('all boundaries mask the grid, keeping physical cell scales equal for rectangular domains',()=>{
    for(const boundary of ['None','Circle','Ellipse','Binary Split','Triangle','Square','Rectangle','Pentagon','Pentagram','Hexagon','Hexagram','Septagon','Octagon','9-sides','10-sides','11-sides','12-sides','Custom']) {
        const cfg=config({boundary,gridWidth:48,gridHeight:32,boundaryWidth:8,boundaryHeight:3,boundaryRotationDegrees:23}),d=grid_domain(cfg);
        assert.ok(d.active>0); if(boundary!=='None')assert.ok(d.active<48*32);
        near(d.info.length,48*32*4); assert.ok(Number.isFinite(d.cellSize));
    }
});
test('wall samples reflect with controllable zero, partial, full and amplified power',()=>{
    const cfg=config({boundary:'Binary Split',defaultValue:1,waves_list:[]}),d=grid_domain(cfg),state=initial_state(cfg,d);
    let x=16; while(d.mask[16*32+x]) x++;
    for(const power of [0,50,100,200,500])near(reflected_sample(state,x,16,1,d,{...cfg,reflectionPower:power}),power/100);
});
test('starting points and circle generators preserve signed values and ignore inactive cells',()=>{
    const points=circle_points(8,2,-.75); assert.equal(points.length,8); near(points[0].x,2); near(points[2].y,2); assert.ok(points.every(p=>p.value===-.75));
    const cfg=config({boundary:'Circle',waves_list:[],defaultValue:.5,starting_points:[{x:0,y:0,value:-3},{x:1000,y:1000,value:9}]}),d=grid_domain(cfg),state=initial_state(cfg,d),p=world_cell({x:0,y:0},d);
    near(state[(p.y*32+p.x)*4],-3); assert.equal(state.filter(v=>v===9).length,0); assert.equal(state[0],0);
});
test('snapshot and PNG round trips retain displacement, velocity and step exactly',async()=>{
    const cfg=config({step:7}),d=grid_domain(cfg); let state=initial_state(cfg,d);
    for(let step=0;step<7;step++)state=step_cpu(state,step,cfg,d);
    const snapshot=encode_snapshot(state,32,32); assert.deepEqual(decode_snapshot(snapshot),state);
    const saved={...cfg,snapshot}; assert.deepEqual(validate_config(saved),saved);
    const png=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64')],{type:'image/png'});
    assert.deepEqual(validate_config(await read_png_config(await add_png_config(png,saved))),saved);
    const bad=new Float32Array(state); bad[0]=NaN; assert.throws(()=>validate_config({...cfg,snapshot:encode_snapshot(bad,32,32)}));
    assert.throws(()=>validate_config({...cfg,snapshot:{...snapshot,data:snapshot.data.slice(4)}}));
});
test('invalid geometry, rules, source values, state and grid dimensions cannot reach the GPU',()=>{
    const cfg=config();
    for(const patch of [{gridWidth:0},{gridHeight:Infinity},{gridHeight:16.5},{kernelWidth:2.5},{reflectionPower:-1},{reflectionPower:Infinity},{starting_points:[{x:0,y:0,value:NaN}]},{waves_list:[{...cfg.waves_list[0],x:'2'}]},{speed:0},{steps:0},{damping:-1},{step:-1}])assert.throws(()=>validate_config({...cfg,...patch}));
    assert.equal(config({reflectionPower:250000}).reflectionPower,250000); assert.equal(config({waves_list:[]}).waves_list.length,0);
});
test('finite guards bound growing custom rules and reflection gain',()=>{
    const cfg=config({cellRule:'Custom',kernelWidth:1,kernelHeight:1,custom_kernel:[1000],defaultValue:10000,damping:0,reflectionPower:200}),d=grid_domain(cfg);
    const next=step_cpu(initial_state(cfg,d),0,cfg,d); assert.ok(next.every(v=>Number.isFinite(v)&&Math.abs(v)<=10000));
});
test('video frame count sets exact duration independently of live speed or phase count',()=>{
    for(const speed of [1,30,120]) {const plan=video_plan(config({speed}),{width:320,height:240,fps:24,frames:72});assert.equal(plan.totalFrames,72);assert.equal(plan.duration,3);}
    for(const patch of [{frames:0},{frames:1.5},{fps:61},{frames:18001},{frames:600,fps:1},{width:321}])assert.throws(()=>video_plan(config(),{width:320,height:240,fps:30,frames:60,...patch}));
});


test('Basic sources match the radial arrangement and single-source center of the parent app',()=>{
    const cfg=config({numResonators:6,distance:2,amplitude:3,frequency:4,phase_multiplier:-2});
    const sources=generate_sources(cfg);assert.equal(sources.length,6);
    for(const source of sources){near(Math.hypot(source.x,source.y),2);assert.equal(source.amplitude,3);assert.equal(source.frequency,4);assert.equal(source.phase_multiplier,-2);assert.equal(source.waveform,'sine');}
    assert.deepEqual(generate_sources({...cfg,numResonators:1})[0],{x:0,y:0,amplitude:3,frequency:4,phase_multiplier:-2,phase_offset:0,waveform:'sine'});
    const legacy={...cfg};delete legacy.advanced;delete legacy.sourcesPlaying;delete legacy.source_history;delete legacy.sourceStep;legacy.step=7;
    const restored=validate_config(legacy);assert.equal(restored.advanced,true);assert.equal(restored.sourcesPlaying,true);assert.equal(restored.sourceStep,7);assert.deepEqual(restored.waves_list,cfg.waves_list);
});

test('source-only pausing removes force while existing cells continue evolving',()=>{
    const cfg=config({sourcesPlaying:false,boundary:'None',starting_points:[{x:.2,y:.2,value:2}]}),d=grid_domain(cfg),state=initial_state(cfg,d);
    const next=step_cpu(state,0,cfg,d);assert.deepEqual(next,step_cpu(state,0,{...cfg,waves_list:[]},d));assert.notDeepEqual(next,state);
    assert.equal(source_step_at(cfg,20),0);assert.equal(source_playing_at(cfg,20),false);
});

test('source pause/resume history preserves the source clock and deterministic replay',()=>{
    const original=config();
    let history=record_source_toggle(original,4,false);
    const paused={...original,sourcesPlaying:false,source_history:history};
    history=record_source_toggle(paused,9,true);
    const cfg=config({source_history:history});
    assert.equal(source_step_at(cfg,4),4);assert.equal(source_step_at(cfg,8),4);assert.equal(source_step_at(cfg,12),7);
    assert.equal(source_playing_at(cfg,3),true);assert.equal(source_playing_at(cfg,4),false);assert.equal(source_playing_at(cfg,8),false);assert.equal(source_playing_at(cfg,9),true);
    assert.deepEqual(record_source_toggle(paused,4,true),[{step:0,playing:true},{step:4,playing:true}]);
    const restored=validate_config(JSON.parse(JSON.stringify({...cfg,step:12,sourceStep:7})));assert.deepEqual(restored.source_history,history);assert.equal(restored.sourceStep,7);
    assert.throws(()=>validate_config({...cfg,source_history:[{step:2,playing:true}]}));
    assert.throws(()=>validate_config({...cfg,sourceStep:1,step:0}));
});

test('grid dimensions have no application cap and still require usable integer dimensions',()=>{
    for(const size of [1025,2048,4096,32768]){const cfg=config({gridWidth:size,gridHeight:size});assert.equal(cfg.gridWidth,size);assert.equal(cfg.gridHeight,size);}
    assert.equal(default_config().boundary,'Rectangle');
    for(const gridWidth of [15,16.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>config({gridWidth}));
    assert.throws(()=>config({gridWidth:Number.MAX_SAFE_INTEGER}));
});

test('video starting frames count from Step 0 regardless of the live state',()=>{
    const cfg={...config(),step:50};const defaults=video_plan(cfg,{width:320,height:240,fps:24,frames:12});assert.equal(defaults.startFrame,1);assert.equal(defaults.startStep,0);
    const plan=video_plan(cfg,{width:320,height:240,fps:24,frames:12,startFrame:11});assert.equal(plan.startStep,10);assert.equal(plan.totalFrames,12);assert.equal(plan.duration,.5);
    for(const startFrame of [0,-1,1.5,Infinity,1e9+1])assert.throws(()=>video_plan(cfg,{width:320,height:240,fps:24,frames:12,startFrame}));
    assert.throws(()=>video_plan(cfg,{width:320,height:240,fps:24,frames:12,startFrame:1e9}));
    assert.equal(video_plan(cfg,{width:320,height:240,fps:24,frames:1,startFrame:1e9+1}).startStep,1e9);
});


test('star outlines include their center and tips but exclude the spaces between arms',()=>{
    for(const [boundary,points] of [['Pentagram',5],['Hexagram',6]]){
        const cfg=config({boundary,radius:2}),geometry=boundary_geometry(cfg);
        assert.equal(geometry.concave,true);assert.equal(geometry.vertices.length,points*2);assert.equal(geometry.edges.length,points*2);
        assert.equal(inside_boundary({x:0,y:0},geometry,2),true);
        for(let i=0;i<points;i++){
            const tip=geometry.vertices[i*2],angle=Math.PI/2+Math.PI*(i*2+1)/points;
            assert.equal(inside_boundary({x:tip.x*.9,y:tip.y*.9},geometry,2),true);
            assert.equal(inside_boundary({x:1.6*Math.cos(angle),y:1.6*Math.sin(angle)},geometry,2),false);
        }
        const rotated=boundary_geometry({...cfg,boundaryRotationDegrees:37});
        for(const point of [{x:0,y:0},{x:0,y:1.8},{x:1.5,y:1.5}])assert.equal(inside_boundary(point,geometry,2),inside_boundary(rotate_point(point,37),rotated,2));
        const bounds=boundary_view_bounds(cfg,geometry);assert.ok(bounds.width>0&&bounds.height>0);
        for(const v of geometry.vertices)assert.ok(v.x>=bounds.minX&&v.x<=bounds.maxX&&v.y>=bounds.minY&&v.y<=bounds.maxY);
    }
});

test('star reflections follow the first finite wall and block shortcuts across notches',()=>{
    for(const boundary of ['Pentagram','Hexagram']){
        const geometry=boundary_geometry(config({boundary,radius:2})),[a,b]=geometry.edges[0],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy),nx=dy/length,ny=-dx/length;
        const middle={x:(a.x+b.x)/2,y:(a.y+b.y)/2},start={x:middle.x-.04*nx,y:middle.y-.04*ny},end={x:middle.x+.04*nx,y:middle.y+.04*ny};
        assert.equal(inside_boundary(start,geometry,2),true);assert.equal(inside_boundary(end,geometry,2),false);
        const single=reflect_boundary_path(start,end,geometry);assert.equal(single.reflections,1);near(single.point.x,start.x);near(single.point.y,start.y);
        const tipA=geometry.vertices[0],tipB=geometry.vertices[2],from={x:tipA.x*.8,y:tipA.y*.8},to={x:tipB.x*.8,y:tipB.y*.8};
        assert.equal(inside_boundary(from,geometry,2),true);assert.equal(inside_boundary(to,geometry,2),true);
        const path=reflect_boundary_path(from,to,geometry);assert.ok(path.reflections>0);assert.ok(Math.hypot(path.point.x-to.x,path.point.y-to.y)>.01);assert.equal(inside_boundary(path.point,geometry,2),true);
    }
});

test('star cell masks and reflected samples preserve full, attenuated and amplified waves',()=>{
    for(const boundary of ['Pentagram','Hexagram']){
        const cfg=config({boundary,gridWidth:96,gridHeight:96,defaultValue:1,waves_list:[]}),d=grid_domain(cfg),state=initial_state(cfg,d);
        const [a,b]=d.geometry.edges[0],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy),nx=dy/length,ny=-dx/length;
        const origin={x:(a.x+b.x)/2-3*d.cellSize*nx,y:(a.y+b.y)/2-3*d.cellSize*ny};
        const q=world_cell({x:(a.x+b.x)/2+3*d.cellSize*nx,y:(a.y+b.y)/2+3*d.cellSize*ny},d);
        assert.equal(d.mask[cell_index(q.x,q.y,d)],0);
        for(const power of [0,50,100,200])near(reflected_sample(state,q.x,q.y,1,d,{...cfg,reflectionPower:power},origin),power/100);
        const center=world_cell({x:0,y:0},d);assert.equal(d.mask[cell_index(center.x,center.y,d)],1);
        const next=step_cpu(state,0,cfg,d);for(let i=0;i<d.mask.length;i++)if(d.mask[i])near(next[i*4],1,1e-4);
    }
});
