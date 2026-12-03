import { rotate_point } from './geometry.js';
import { validate_shape, validate_outline, shape_path, sample_path, spaced_path } from './shapes.js';
import { validate_walls, wall_points } from './walls.js';
import { validate_source, validate_point, MAX_SOURCES, MAX_POINTS } from './cellular.js';
// The outer enclosure and two-sided interior walls are edited in a single collection.
// Keep the existing file schema readable; only their physical roles differ.
export function scene_walls(cfg) {
    let outer=[];
    if(cfg.boundary==='Freehand') outer=[{type:'stroke',outer:true,points:cfg.boundaryPoints.map(p=>{const q=rotate_point(p,cfg.boundaryRotationDegrees);return {x:q.x+cfg.boundaryCenterX,y:q.y+cfg.boundaryCenterY};})}];
    else if(cfg.boundary==='Binary Split') outer=[{type:'legacy',shape:'Binary Split',outer:true}];
    else if(cfg.boundary!=='None') outer=[{...validate_shape({shape:cfg.boundary,x:cfg.boundaryCenterX,y:cfg.boundaryCenterY,radius:cfg.radius,width:cfg.boundaryWidth,height:cfg.boundaryHeight,rotation:cfg.boundaryRotationDegrees,sides:cfg.sides}),outer:true}];
    return [...outer,...structuredClone(cfg.walls_list)];
}
export function apply_scene_walls(cfg,walls) {
    if(walls.filter(w=>w.outer).length>1)throw new Error('Choose one outer enclosure; other shapes are internal walls.');
    const patch={boundary:'None',boundaryPoints:[],boundaryCenterX:0,boundaryCenterY:0,walls_list:validate_walls(walls.filter(w=>!w.outer))},outer=walls.find(w=>w.outer);
    if(!outer)return {...cfg,...patch};
    if(outer.type==='legacy')return {...cfg,walls_list:patch.walls_list};
    if(outer.type==='shape'){
        const w=validate_shape(outer);Object.assign(patch,{boundary:w.shape,radius:w.radius,sides:w.sides,boundaryWidth:w.width,boundaryHeight:w.height,boundaryRotationDegrees:w.rotation,boundaryCenterX:w.x,boundaryCenterY:w.y});
    }else if(outer.type==='stroke')Object.assign(patch,{boundary:'Freehand',boundaryPoints:validate_outline(outer.points),boundaryRotationDegrees:0});
    else throw new Error('Only a closed shape or freehand outline can be an outer enclosure.');
    return {...cfg,...patch};
}
export function arrangement_points(tool,fields,path,limit) {
    if(tool==='point')return [{x:fields.x,y:fields.y}];
    if(tool==='freehand')return spaced_path(path,fields.spacing,limit);
    const outline=tool==='line'?[{x:fields.x,y:fields.y},{x:fields.endX,y:fields.endY}]:shape_path({...fields,shape:tool});
    if(fields.count>limit)throw new Error(`There is room for ${limit} more points.`);
    return sample_path(outline,fields.count,tool!=='line');
}
export function append_scene_points(cfg,category,tool,fields,path) {
    const source=category==='sources',list=source?cfg.waves_list:cfg.starting_points,limit=(source?MAX_SOURCES:MAX_POINTS)-list.length;
    if(limit<=0)throw new Error(`The ${source?'32-source':'4096-point'} limit is reached.`);
    const points=arrangement_points(tool,fields,path,limit),batch=points.map(p=>source?validate_source({...fields,...rotate_point(p,-cfg.resonatorRotationDegrees)}):validate_point({...p,value:fields.value}));
    return {...cfg,[source?'waves_list':'starting_points']:[...list,...batch]};
}
export function describe_wall(w) {return `${w.outer?'Outer':'Internal'} · ${w.type==='shape'||w.type==='legacy'?w.shape:w.type==='stroke'?'Freehand':w.type==='line'?'Line':'Point'}`;}
export function scene_wall_path(w,cfg) {
    if(w.type==='legacy')return [];
    const points=wall_points(w);
    return w.outer&&w.type==='stroke'&&points.length?[...points,points[0]]:points;
}
