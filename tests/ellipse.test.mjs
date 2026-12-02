import test from 'node:test';
import assert from 'node:assert/strict';
import { default_config, validate_config, build_sources, evaluate_field, sample_range, rotate_point } from '../src/js/cymatics.js';
import { source_texture_data } from '../src/js/cymatics_glsl.js';
import { boundary_geometry, inside_boundary, boundary_view_bounds, crop_view_config, linked_dimensions } from '../src/js/geometry.js';
import { default_config as particle_defaults, validate_config as validate_particles, grid_domain, initial_state, step_cpu } from '../src/js/cellular.js';
import { default_document, read_document, serialize_document } from '../src/js/settings.js';
import { add_png_config, read_png_config } from '../src/js/png.js';
const near=(a,b,t=1e-7)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
test('empty continuous sources validate, render a zero field and allocate a valid texture',()=>{
    for(const boundary of ['None','Binary Split','Ellipse'])for(const combineOperator of ['+','-','*','/']) {
        const cfg=validate_config({...default_config(),boundary,combineOperator,waves_list:[],maxReflections:8}),scene=build_sources(cfg),data=source_texture_data(scene);
        assert.equal(scene.sources.length,0);assert.equal(scene.pathCount,0);assert.equal(scene.effectiveDepth,0);assert.equal(scene.limited,false);
        assert.ok(data.width>0&&data.height>0);assert.ok(data.records.every(v=>v===0));assert.equal(evaluate_field({x:0,y:0},scene,cfg),0);
        const range=sample_range(scene,cfg,800,600);assert.equal(range.min,0);assert.ok(Number.isFinite(range.max)&&range.max>0);
    }
});
test('ellipse axes rotate together with clipping, reflection paths, and cropped dimensions',()=>{
    const cfg=validate_config({...default_config(),boundary:'Ellipse',boundaryWidth:8,boundaryHeight:4,maxReflections:1,boundaryRotationDegrees:0,resonatorRotationDegrees:0}),geometry=boundary_geometry(cfg);
    assert.equal(geometry.edges.length,64);
    for(const rotation of [0,37,90]) {
        const turned={...cfg,boundaryRotationDegrees:rotation,resonatorRotationDegrees:rotation},g=boundary_geometry(turned);
        for(const vertex of g.vertices) {const p=rotate_point(vertex,-rotation);near((p.x/4)**2+(p.y/2)**2,1);}
        for(const [point,inside]of [[{x:3.9,y:0},true],[{x:0,y:1.9},true],[{x:4.1,y:0},false],[{x:0,y:2.1},false]])assert.equal(inside_boundary(rotate_point(point,rotation),g,cfg.radius),inside);
        const p={x:.27,y:.31};near(evaluate_field(p,build_sources(cfg),cfg),evaluate_field(rotate_point(p,rotation),build_sources(turned),turned),1e-6);
        const view={...turned,rotationDegrees:rotation},bounds=boundary_view_bounds(view);near(bounds.width,8);near(bounds.height,4);
        assert.deepEqual(linked_dimensions(416,2,'width',8),{width:416,height:216});near(crop_view_config(view,bounds,416,216,8).yHeight,4.32);
    }
    for(const width of [0,-1,NaN,Infinity])assert.throws(()=>validate_config({...cfg,boundaryWidth:width}));
});
test('ellipse particle walls preserve a constant reflected field on square and hexagonal lattices',()=>{
    for(const cellShape of ['square','hexagon']) {
        const cfg=validate_particles({...particle_defaults(),boundary:'Ellipse',boundaryWidth:8,boundaryHeight:3,boundaryRotationDegrees:29,gridWidth:40,gridHeight:32,cellShape,waves_list:[],defaultValue:1.25,reflectionPower:100,damping:0}),d=grid_domain(cfg);
        assert.ok(d.active>0&&d.active<d.width*d.height);let state=initial_state(cfg,d);
        for(let n=0;n<3;n++)state=step_cpu(state,n,cfg,d);
        for(let i=0;i<d.mask.length;i++){near(state[i*4],d.mask[i]?1.25:0,1e-5);near(state[i*4+1],0,1e-5);}
    }
});
test('ellipse dimensions and empty sources survive unified JSON and embedded PNG settings',async()=>{
    const doc=default_document();doc.continuous={...doc.continuous,boundary:'Ellipse',boundaryWidth:9,boundaryHeight:3,boundaryRotationDegrees:18,waves_list:[]};doc.particles={...doc.particles,boundary:'Ellipse',boundaryWidth:6,boundaryHeight:4};
    const saved=serialize_document('continuous',doc),png=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64')],{type:'image/png'});
    for(const input of [JSON.parse(JSON.stringify(saved)),await read_png_config(await add_png_config(png,saved))]) {
        const restored=read_document(input);assert.equal(restored.continuous.boundary,'Ellipse');assert.equal(restored.continuous.boundaryWidth,9);assert.deepEqual(restored.continuous.waves_list,[]);assert.equal(restored.particles.boundary,'Ellipse');assert.equal(restored.particles.boundaryHeight,4);
    }
});
