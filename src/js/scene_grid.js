import { grid_layout, cell_world, world_cell, cell_index, validate_point, MAX_POINTS } from './cellular.js';
import { inside_boundary } from './geometry.js';
import { build_wall_domain, wall_clearance } from './walls.js';
// A lightweight preview of the simulation's lattice, without allocating a full
// state texture or per-cell mask. Wall bins keep cell hit tests local.
export function scene_grid(cfg) {
    const grid=grid_layout(cfg);grid.radius=cfg.radius;
    grid.interior=build_wall_domain(cfg.walls_list,grid,world_cell,cell_world,cfg);
    return grid;
}
export function active_scene_cell(grid,x,y) {
    if(cell_index(x,y,grid)<0)return false;
    const p=cell_world(x,y,grid),g=grid.geometry;
    if(g.concave){if(!inside_boundary(p,g,grid.radius))return false;}
    else if(grid.walls.some(([nx,ny,offset])=>offset-nx*p.x-ny*p.y < -1e-6*grid.cellSize))return false;
    return !grid.interior||wall_clearance(p,grid)>1e-6*grid.cellSize;
}
export function snapped_starting_point(point,grid) {
    const cell=world_cell(point,grid);
    return active_scene_cell(grid,cell.x,cell.y)?{...cell_world(cell.x,cell.y,grid),column:cell.x,row:cell.y}:null;
}
export function cell_outline(grid,x,y) {
    const p=cell_world(x,y,grid),r=grid.cellSize;
    if(grid.cellShape!=='hexagon')return [{x:p.x-r/2,y:p.y-r/2},{x:p.x+r/2,y:p.y-r/2},{x:p.x+r/2,y:p.y+r/2},{x:p.x-r/2,y:p.y+r/2}];
    return Array.from({length:6},(_,i)=>{const a=Math.PI/6+i*Math.PI/3;return {x:p.x+r/Math.sqrt(3)*Math.cos(a),y:p.y+r/Math.sqrt(3)*Math.sin(a)};});
}
const cell_key=(point,grid)=>{const c=world_cell(point,grid);return c.x+','+c.y;};
export function set_starting_cells(existing,positions,value,grid,replaceIndex=null) {
    const assignments=new Map();let skipped=0;
    for(const p of positions){
        const cell=snapped_starting_point(p,grid);if(!cell){skipped++;continue;}
        assignments.set(cell.column+','+cell.row,validate_point({x:cell.x,y:cell.y,value}));
    }
    if(!assignments.size)throw new Error('Choose an active cell inside the boundary and away from walls.');
    const kept=existing.filter((p,i)=>i!==replaceIndex&&!assignments.has(cell_key(p,grid))),points=[...kept,...assignments.values()];
    if(points.length>MAX_POINTS)throw new Error(`Use at most ${MAX_POINTS} starting points.`);
    return {points,selectedIndex:points.length-1,skipped};
}
export function draw_scene_cells(ctx,grid,{width,height,scale,center,starting=[],defaultValue=0,hover=null}) {
    const pixelSize=grid.cellSize*scale;
    if(pixelSize<5)return {drawn:0,tooDense:true};
    const halfW=width/(2*scale),halfH=height/(2*scale);
    const row0=Math.max(0,Math.floor((center.y-halfH-grid.minY)/grid.rowStep)-1),row1=Math.min(grid.height-1,Math.ceil((center.y+halfH-grid.minY)/grid.rowStep)+1);
    const col0=Math.max(0,Math.floor((center.x-halfW-grid.minX)/grid.cellSize)-2),col1=Math.min(grid.width-1,Math.ceil((center.x+halfW-grid.minX)/grid.cellSize)+2);
    if(row0>row1||col0>col1)return {drawn:0,tooDense:false};
    if((row1-row0+1)*(col1-col0+1)>20000)return {drawn:0,tooDense:true};
    const values=new Map(starting.map(p=>[cell_key(p,grid),p.value])),xy=p=>[width/2+(p.x-center.x)*scale,height/2-(p.y-center.y)*scale];
    const active=[],inactive=[];let drawn=0;
    function trace(points){ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...xy(p)):ctx.moveTo(...xy(p)));ctx.closePath();}
    for(let row=row0;row<=row1;row++)for(let column=col0;column<=col1;column++){
        const points=cell_outline(grid,column,row),on=active_scene_cell(grid,column,row);(on?active:inactive).push(points);drawn++;
        const key=column+','+row,value=values.has(key)?values.get(key):defaultValue;
        if(!on||value!==0){trace(points);ctx.fillStyle=!on?'#d1d5db66':value<0?'#c7611526':'#02847726';ctx.fill();}
    }
    for(const [paths,color]of [[inactive,'#cbd0d744'],[active,'#9ca3af99']]){
        ctx.beginPath();for(const points of paths){points.forEach((p,i)=>i?ctx.lineTo(...xy(p)):ctx.moveTo(...xy(p)));ctx.closePath();}ctx.strokeStyle=color;ctx.lineWidth=.7;ctx.stroke();
    }
    if(hover&&active_scene_cell(grid,hover.column,hover.row)){
        trace(cell_outline(grid,hover.column,hover.row));ctx.fillStyle='#3b82f61a';ctx.fill();ctx.strokeStyle='#2563eb';ctx.lineWidth=1.5;ctx.stroke();
    }
    return {drawn,tooDense:false};
}
