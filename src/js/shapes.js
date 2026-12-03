import { boundary_geometry } from './geometry.js';
export const SCENE_SHAPES = ['Circle','Ellipse','Triangle','Square','Rectangle','Pentagon','Pentagram','Hexagon','Hexagram','Septagon','Octagon','9-sides','10-sides','11-sides','12-sides','Heart','Custom'];
function number(value,name,min=-1e6,max=1e6,integer=false) {
    if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max||(integer&&!Number.isInteger(value))) throw new Error(`${name} must be ${integer?'a whole':'a finite'} number between ${min} and ${max}.`);
    return value;
}
export function validate_shape(item) {
    if(!item||!SCENE_SHAPES.includes(item.shape)) throw new Error('Choose a supported scene shape.');
    return {type:'shape',shape:item.shape,x:number(item.x??0,'X'),y:number(item.y??0,'Y'),radius:number(item.radius??3,'Radius',.001,10000),width:number(item.width??6,'Width',.001,10000),height:number(item.height??4,'Height',.001,10000),rotation:number(item.rotation??0,'Rotation',-36000,36000),sides:number(item.sides??7,'Sides',3,128,true)};
}
export function shape_path(item) {
    const w=validate_shape(item);
    const vertices=boundary_geometry({boundary:w.shape,radius:w.radius,sides:w.sides,boundaryWidth:w.width,boundaryHeight:w.height,boundaryRotationDegrees:w.rotation,boundaryCenterX:w.x,boundaryCenterY:w.y}).vertices;
    return [...vertices,{...vertices[0]}];
}
export function validate_outline(input) {
    if(!Array.isArray(input)) throw new Error('Draw a closed outline.');
    let points=input.map(p=>({x:number(p?.x,'Outline X'),y:number(p?.y,'Outline Y')}));
    if(points.length>1&&Math.hypot(points[0].x-points.at(-1).x,points[0].y-points.at(-1).y)<1e-8)points.pop();
    if(points.length<3||points.length>128)throw new Error('An outer freehand outline needs 3–128 points. Simplify the drawing first.');
    let area=0;for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];if(Math.hypot(a.x-b.x,a.y-b.y)<1e-8)throw new Error('An outline cannot contain repeated adjacent points.');area+=a.x*b.y-b.x*a.y;}
    if(Math.abs(area)<1e-8)throw new Error('An outer outline must enclose an area.');
    const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    const on=(a,b,p)=>Math.abs(cross(a,b,p))<1e-9&&p.x>=Math.min(a.x,b.x)-1e-9&&p.x<=Math.max(a.x,b.x)+1e-9&&p.y>=Math.min(a.y,b.y)-1e-9&&p.y<=Math.max(a.y,b.y)+1e-9;
    for(let i=0;i<points.length;i++)for(let j=i+2;j<points.length;j++){
        if(i===0&&j===points.length-1)continue;
        const a=points[i],b=points[(i+1)%points.length],c=points[j],d=points[(j+1)%points.length];
        if((cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0)||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b))throw new Error('An outer outline cannot cross or touch itself.');
    }
    if(area<0)points.reverse();return points;
}
// Equal distances along a path, including the closing edge without duplicating its start.
export function sample_path(path,count,closed=false) {
    number(count,'Number of points',1,4096,true);
    if(!Array.isArray(path)||!path.length)throw new Error('Draw a path first.');
    path=path.map(p=>({x:number(p?.x,'X'),y:number(p?.y,'Y')}));
    const lengths=path.slice(1).map((p,i)=>Math.hypot(p.x-path[i].x,p.y-path[i].y)),total=lengths.reduce((a,b)=>a+b,0);
    if(!total)return Array.from({length:count},()=>({...path[0]}));
    let segment=0,start=0;
    return Array.from({length:count},(_,i)=>{
        const distance=count===1?0:total*i/(closed?count:count-1);
        while(segment<lengths.length-1&&start+lengths[segment]<distance){start+=lengths[segment++];}
        const t=lengths[segment]?(distance-start)/lengths[segment]:0,a=path[segment],b=path[segment+1];return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
    });
}
export function spaced_path(path,spacing,limit) {
    number(spacing,'Spacing',.000001,1e6);
    if(!Array.isArray(path)||!path.length)throw new Error('Draw a path first.');
    path=path.map(p=>({x:number(p?.x,'X'),y:number(p?.y,'Y')}));
    const lengths=path.slice(1).map((p,i)=>Math.hypot(p.x-path[i].x,p.y-path[i].y)),total=lengths.reduce((a,b)=>a+b,0),count=Math.max(1,Math.floor(total/spacing)+1);
    if(count>limit)throw new Error(`Drawing exceeds the ${limit} available points. Increase spacing or remove some items.`);
    let segment=0,start=0;
    return Array.from({length:count},(_,i)=>{
        const distance=i*spacing;
        while(segment<lengths.length-1&&start+lengths[segment]<distance)start+=lengths[segment++];
        if(!total)return {...path[0]};
        const t=lengths[segment]?(distance-start)/lengths[segment]:0,a=path[segment],b=path[segment+1];return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
    });
}
