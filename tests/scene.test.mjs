import test from 'node:test';
import assert from 'node:assert/strict';
import { boundary_geometry, inside_boundary, rotate_point, reflect_boundary_path } from '../src/js/geometry.js';
import { SCENE_SHAPES, shape_path, validate_shape, validate_outline, sample_path, spaced_path } from '../src/js/shapes.js';
import { scene_walls, apply_scene_walls, append_scene_points } from '../src/js/scene.js';
import { wall_points, validate_walls, wall_capsules } from '../src/js/walls.js';
import { default_config, validate_config, grid_domain, world_cell, cell_world, initial_state, step_cpu } from '../src/js/cellular.js';
import { serialize_document, read_document, default_document } from '../src/js/settings.js';
const near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
const base=()=>({...default_config(),gridWidth:32,gridHeight:32,waves_list:[],sourcePulsing:false});
const shape=(name,patch={})=>validate_shape({shape:name,...patch});
test('every scene preset is a closed, finite path supported as both enclosure and internal wall',()=>{
    for(const name of SCENE_SHAPES){
        const item=shape(name),path=shape_path(item);assert.deepEqual(path[0],path.at(-1));assert.ok(path.length>=4&&path.length<=129);
        const cfg=validate_config(apply_scene_walls(base(),[{...item,outer:true},{...shape('Pentagram',{radius:1}),outer:false}]));
        assert.equal(cfg.boundary,name);assert.equal(cfg.walls_list[0].shape,'Pentagram');assert.deepEqual(validate_walls([item]),[item]);assert.equal(wall_points(item).length,path.length);
    }
});
test('heart has counterclockwise concave geometry, correct containment and finite reflected paths',()=>{
    const cfg=apply_scene_walls(base(),[{...shape('Heart',{radius:5,x:2,y:-1,rotation:25}),outer:true}]),g=boundary_geometry(cfg);
    assert.equal(g.concave,true);assert.equal(g.edges.length,96);assert.equal(inside_boundary({x:2,y:-1},g,5),true);assert.equal(inside_boundary({x:8,y:-1},g,5),false);
    const area=g.edges.reduce((sum,[a,b])=>sum+a.x*b.y-b.x*a.y,0);assert.ok(area>0);
    const p=reflect_boundary_path({x:2,y:-1},{x:2,y:6},g);assert.ok(p.reflections>0);assert.ok(Number.isFinite(p.point.x)&&Number.isFinite(p.point.y));
});
test('outer role, translated shapes, internal shapes and legacy files round trip through two-mode files',()=>{
    const cfg=base();assert.deepEqual(validate_config(apply_scene_walls(cfg,scene_walls(cfg))),validate_config(cfg));
    const next=validate_config(apply_scene_walls(cfg,[{...shape('Rectangle',{x:1,y:2,width:10,height:8,rotation:17}),outer:true},shape('Hexagram',{x:-1,y:1,radius:1})]));
    const doc=default_document();doc.particles=next;
    assert.deepEqual(read_document(serialize_document('particles',doc)).particles,{...next,advanced:true});
    const old={...cfg,boundary:'Binary Split'};assert.deepEqual(apply_scene_walls(old,scene_walls(old)),old);
    assert.equal(apply_scene_walls(cfg,[]).boundary,'None');
    assert.throws(()=>apply_scene_walls(cfg,[{type:'point',x:0,y:0,outer:true}]),/closed/);
    assert.throws(()=>apply_scene_walls(cfg,[{...shape('Square'),outer:true},{...shape('Circle'),outer:true}]),/one outer/);
});
test('freehand enclosures validate simple polygons, orient them and round trip rotation',()=>{
    const outline=[{x:-2,y:-2},{x:-2,y:2},{x:2,y:2},{x:2,y:-2}];
    const cfg=validate_config(apply_scene_walls(base(),[{type:'stroke',outer:true,points:outline}]));
    assert.equal(cfg.boundary,'Freehand');assert.ok(inside_boundary({x:0,y:0},boundary_geometry(cfg),4));
    const moved=validate_config({...cfg,boundaryCenterX:1,boundaryCenterY:-1,boundaryRotationDegrees:45});
    const next=validate_config(apply_scene_walls(moved,scene_walls(moved)));
    const a=boundary_geometry(moved).vertices,b=boundary_geometry(next).vertices;a.forEach((p,i)=>{near(p.x,b[i].x);near(p.y,b[i].y);});
    assert.throws(()=>validate_outline([{x:0,y:0},{x:1,y:1},{x:0,y:1},{x:1,y:0}]),/area|cross/);
    assert.throws(()=>validate_outline([{x:0,y:0},{x:1,y:0}]),/3–128/);
    assert.throws(()=>validate_config({...cfg,boundaryPoints:Array.from({length:129},(_,i)=>({x:Math.cos(i),y:Math.sin(i)}))}),/3–128/);
});
test('shape and line arrangements use equal arc distances, and source world coordinates survive global rotation',()=>{
    assert.deepEqual(sample_path([{x:0,y:0},{x:4,y:0}],3),[{x:0,y:0},{x:2,y:0},{x:4,y:0}]);
    const square=[{x:0,y:0},{x:2,y:0},{x:2,y:2},{x:0,y:2},{x:0,y:0}];assert.deepEqual(sample_path(square,4,true),square.slice(0,4));
    assert.deepEqual(spaced_path([{x:0,y:0},{x:1.8,y:0}],1,32),[{x:0,y:0},{x:1,y:0}]);
    const f={x:1,y:2,endX:5,endY:2,count:3,spacing:.5,amplitude:2,frequency:.5,phase_multiplier:-1,phase_offset:0,value:-3};
    const cfg={...base(),resonatorRotationDegrees:90},next=append_scene_points(cfg,'sources','line',f);
    assert.equal(next.waves_list.length,3);next.waves_list.forEach((p,i)=>{const q=rotate_point(p,90);near(q.x,1+2*i);near(q.y,2);assert.equal(p.amplitude,2);});
    const points=append_scene_points(cfg,'starting','freehand',f,[{x:0,y:0},{x:1,y:0}]).starting_points;assert.equal(points.length,3);assert.ok(points.every(p=>p.value===-3));
    assert.throws(()=>append_scene_points({...cfg,waves_list:Array(32).fill(next.waves_list[0])},'sources','point',f),/32-source/);
    assert.throws(()=>append_scene_points(cfg,'sources','freehand',{...f,spacing:.00001},[{x:0,y:0},{x:1,y:0}]),/exceeds/);
});
test('parametric walls obey segment budgets and shape bounds are validated before expansion',()=>{
    assert.throws(()=>validate_walls(Array.from({length:33},()=>shape('Circle'))),/2048/);
    assert.throws(()=>validate_shape({shape:'Heart',radius:NaN}),/Radius/);
    assert.throws(()=>validate_shape({shape:'Custom',sides:129}),/Sides/);
    assert.throws(()=>validate_shape({shape:'unknown'}),/supported/);
});
test('a heart enclosure and internal star mask the grid and evolve finite reflected waves',()=>{
    const cfg=validate_config(apply_scene_walls({...base(),starting_points:[{x:0,y:-2,value:2}]},[{...shape('Heart',{radius:5}),outer:true},shape('Pentagram',{radius:1})]));
    const d=grid_domain(cfg);assert.ok(d.active>0&&d.active<1024);assert.equal(d.interior.capsules.length,10);
    const center=world_cell({x:0,y:1},d);assert.ok(center.x>=0&&center.y>=0);
    let state=initial_state(cfg,d);for(let i=0;i<5;i++)state=step_cpu(state,i,cfg,d);assert.ok(state.every(Number.isFinite));assert.ok(state.some(x=>x!==0));
    assert.equal(wall_capsules(cfg.walls_list,d,world_cell,cell_world).length,10);
});
