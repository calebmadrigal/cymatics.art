import test from 'node:test';
import assert from 'node:assert/strict';
import {default_config,validate_config,grid_domain,cell_world,world_cell,MAX_POINTS} from '../src/js/cellular.js';
import {view_domain} from '../src/js/domain.js';
import {scene_grid,active_scene_cell,snapped_starting_point,set_starting_cells,cell_outline,draw_scene_cells} from '../src/js/scene_grid.js';
const cfg=patch=>validate_config({...default_config(),gridWidth:32,gridHeight:32,waves_list:[],...patch});
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
test('cell overlay hit tests match the simulation mask on both lattices and every enclosure type',()=>{
 for(const cellShape of ['square','hexagon'])for(const boundary of ['None','Circle','Ellipse','Rectangle','Hexagon','Pentagram','Heart','Freehand']){
  const c=cfg({cellShape,boundary,radius:4,boundaryWidth:7,boundaryHeight:5,boundaryRotationDegrees:17,boundaryCenterX:.3,boundaryCenterY:-.2,boundaryPoints:boundary==='Freehand'?[{x:-3,y:-3},{x:3,y:-3},{x:3,y:3},{x:0,y:1},{x:-3,y:3}]:[],walls_list:[{type:'line',x1:.5,y1:-2,x2:.5,y2:2},{type:'point',x:-1,y:0}]}),actual=grid_domain(c),grid=scene_grid(c);
  assert.equal(grid.width,actual.width);assert.equal(grid.minX,actual.minX);assert.equal(grid.rowStep,actual.rowStep);assert.equal(grid.mask,undefined);assert.equal(grid.info,undefined);
  for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++)assert.equal(active_scene_cell(grid,x,y),!!actual.mask[y*actual.width+x],`${cellShape} ${boundary} ${x},${y}`);
 }
});
test('square and staggered hex clicks snap exactly to the same nearest centers used by the simulation',()=>{
 for(const cellShape of ['square','hexagon']){
  let c=cfg({boundary:'None',cellShape,updateModel:'direct'});c=cfg({...c,domain_view:view_domain({...c,xCenter:2,yCenter:-1,yHeight:8},1.5)});const grid=scene_grid(c);
  for(const row of [3,4,15,16])for(const column of [3,4,15,16]){
   const p=cell_world(column,row,grid),hit=snapped_starting_point({x:p.x+.19*grid.cellSize,y:p.y-.12*grid.cellSize},grid);assert.ok(hit);assert.equal(hit.column,column);assert.equal(hit.row,row);assert.equal(hit.x,p.x);assert.equal(hit.y,p.y);
  }
  assert.equal(snapped_starting_point({x:1e6,y:1e6},grid),null);
 }
});
test('cell outlines are regular squares and pointy hexagons aligned with hit testing',()=>{
 for(const cellShape of ['square','hexagon']){
  const grid=scene_grid(cfg({cellShape,boundary:'None'})),center=cell_world(16,15,grid),points=cell_outline(grid,16,15);assert.equal(points.length,cellShape==='square'?4:6);
  const expectedSide=cellShape==='square'?grid.cellSize:grid.cellSize/Math.sqrt(3);
  points.forEach((p,i)=>{const b=points[(i+1)%points.length];near(Math.hypot(p.x-b.x,p.y-b.y),expectedSide);const inner={x:center.x+.99*(p.x-center.x),y:center.y+.99*(p.y-center.y)};assert.deepEqual(world_cell(inner,grid),{x:16,y:15});});
 }
});
test('snapped assignments update an existing cell, preserve other cells, deduplicate batches, and support signed values',()=>{
 const grid=scene_grid(cfg({boundary:'None'})),p=cell_world(16,16,grid),other=cell_world(18,18,grid),existing=[{x:p.x+.1*grid.cellSize,y:p.y,value:1},{...p,value:2},{...other,value:3}],before=structuredClone(existing);
 const result=set_starting_cells(existing,[{x:p.x-.2*grid.cellSize,y:p.y},p],-7,grid);assert.equal(result.points.length,2);assert.deepEqual(result.points[0],existing[2]);assert.deepEqual(result.points[1],{...p,value:-7});assert.equal(result.selectedIndex,1);assert.deepEqual(existing,before);
 const moved=set_starting_cells(result.points,[other],0,grid,1);assert.deepEqual(moved.points,[{...other,value:0}]);
});
test('inactive cells and wall cells are rejected; partially active batches remain atomic',()=>{
 const c=cfg({boundary:'Hexagon',radius:3,walls_list:[{type:'point',x:0,y:0}]}),grid=scene_grid(c),wallCell=cell_world(world_cell({x:0,y:0},grid).x,world_cell({x:0,y:0},grid).y,grid);
 assert.equal(snapped_starting_point(wallCell,grid),null);assert.equal(snapped_starting_point({x:9,y:9},grid),null);
 assert.throws(()=>set_starting_cells([], [wallCell],1,grid),/active cell/);
 const active=snapped_starting_point({x:1,y:1},grid),batch=set_starting_cells([], [wallCell,active],4,grid);assert.equal(batch.points.length,1);assert.equal(batch.skipped,1);
 assert.throws(()=>set_starting_cells([], [active],10001,grid),/Starting value/);
});
test('updating at the point budget is allowed, adding a new cell beyond it is rejected',()=>{
 const grid=scene_grid(cfg({boundary:'None',gridWidth:128,gridHeight:128})),existing=[];for(let y=0;y<64;y++)for(let x=0;x<64;x++)existing.push({...cell_world(x,y,grid),value:1});assert.equal(existing.length,MAX_POINTS);
 const update=set_starting_cells(existing,[cell_world(0,0,grid)],2,grid);assert.equal(update.points.length,MAX_POINTS);assert.equal(update.points.at(-1).value,2);
 assert.throws(()=>set_starting_cells(existing,[cell_world(65,65,grid)],2,grid),/4096/);
});
test('large grids only draw visible cells, and subpixel grids never draw a misleading coarse lattice',()=>{
 const grid=scene_grid(cfg({boundary:'None',gridWidth:4096,gridHeight:4096})),ctx={beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},stroke(){}};
 const result=draw_scene_cells(ctx,grid,{width:600,height:400,scale:4000,center:{x:0,y:0}});assert.equal(result.tooDense,false);assert.ok(result.drawn>0&&result.drawn<2000);
 const dense=draw_scene_cells(ctx,grid,{width:600,height:400,scale:10,center:{x:0,y:0}});assert.equal(dense.tooDense,true);assert.equal(dense.drawn,0);
});
