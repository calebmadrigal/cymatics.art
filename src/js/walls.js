import { shape_path, validate_shape } from './shapes.js';
// Interior walls are finite, two-sided capsules about one cell wide. Spatial
// bins keep stencil reflection work local, including paths across wide kernels.
export const MAX_WALL_ITEMS=512;
export const MAX_WALL_SEGMENTS=2048;
export const WALL_TILE=16;
const MAX_WALL_RECORDS=1000000,EMPTY=[];
function coordinate(value){if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>1e6)throw new Error('Wall coordinates must be finite numbers between -1000000 and 1000000.');return value;}
export function wall_points(wall){if(wall.type==='shape')return shape_path(wall);return wall.type==='point'?[{x:wall.x,y:wall.y}]:wall.type==='line'?[{x:wall.x1,y:wall.y1},{x:wall.x2,y:wall.y2}]:wall.points;}
export function validate_walls(input){
    if(!Array.isArray(input)||input.length>MAX_WALL_ITEMS)throw new Error(`Use at most ${MAX_WALL_ITEMS} wall items.`);
    let count=0;
    const walls=input.map(wall=>{
        if(!wall||typeof wall!=='object')throw new Error('Invalid wall.');
        if(wall.type==='shape'){const shape=validate_shape(wall);count+=shape_path(shape).length-1;return shape;}
        if(wall.type==='point'){count++;return {type:'point',x:coordinate(wall.x),y:coordinate(wall.y)};}
        if(wall.type==='line'){count++;return {type:'line',x1:coordinate(wall.x1),y1:coordinate(wall.y1),x2:coordinate(wall.x2),y2:coordinate(wall.y2)};}
        if(wall.type==='stroke'&&Array.isArray(wall.points)&&wall.points.length>=2&&wall.points.length<=MAX_WALL_SEGMENTS+1){count+=wall.points.length-1;return {type:'stroke',points:wall.points.map(p=>{if(!p)throw new Error('Invalid stroke point.');return {x:coordinate(p.x),y:coordinate(p.y)};})};}
        throw new Error('Choose a point, line, freehand wall, or shape.');
    });
    if(count>MAX_WALL_SEGMENTS)throw new Error(`Walls may contain at most ${MAX_WALL_SEGMENTS} points/segments. Simplify a stroke or remove a wall.`);
    return walls;
}
export function wall_capsules(walls,d,toCell,toWorld){
    const capsules=[];
    for(const wall of walls||[]){const points=wall_points(wall);if(points.length===1){const c=toCell(points[0],d),p=toWorld(c.x,c.y,d);capsules.push({ax:Math.fround(p.x),ay:Math.fround(p.y),bx:Math.fround(p.x),by:Math.fround(p.y)});}else for(let i=1;i<points.length;i++)capsules.push({ax:Math.fround(points[i-1].x),ay:Math.fround(points[i-1].y),bx:Math.fround(points[i].x),by:Math.fround(points[i].y)});}
    return capsules;
}
export function capsule_distance(p,wall){const dx=wall.bx-wall.ax,dy=wall.by-wall.ay,length2=dx*dx+dy*dy,t=length2?Math.max(0,Math.min(1,((p.x-wall.ax)*dx+(p.y-wall.ay)*dy)/length2)):0;return Math.hypot(p.x-wall.ax-t*dx,p.y-wall.ay-t*dy);}
function touches_box(w,x0,y0,x1,y1){
    let enter=0,leave=1;
    for(const [a,delta,lo,hi]of [[w.ax,w.bx-w.ax,x0,x1],[w.ay,w.by-w.ay,y0,y1]]){if(Math.abs(delta)<1e-20){if(a<lo||a>hi)return false;}else{const l=(lo-a)/delta,h=(hi-a)/delta;enter=Math.max(enter,Math.min(l,h));leave=Math.min(leave,Math.max(l,h));if(enter>leave)return false;}}
    return true;
}
export function build_wall_domain(walls,d,toCell,toWorld,cfg){
    if(!walls?.length)return null;
    const capsules=wall_capsules(walls,d,toCell,toWorld),tilesX=Math.ceil(d.width/WALL_TILE),tilesY=Math.ceil(d.height/WALL_TILE),bins=Array.from({length:tilesX*tilesY},()=>[]);
    const reach=Math.max(cfg.cellShape==='hexagon'?cfg.kernelRadius+1:Math.hypot(Math.ceil(cfg.kernelWidth/2),Math.ceil(cfg.kernelHeight/2)),3*cfg.sourceRadius)+2;
    const radius=d.cellSize/2,padding=(reach+.5)*d.cellSize;
    for(const wall of capsules){
        const tx0=Math.max(0,Math.floor((Math.min(wall.ax,wall.bx)-padding-d.minX)/d.cellSize/WALL_TILE)-1),tx1=Math.min(tilesX-1,Math.floor((Math.max(wall.ax,wall.bx)+padding-d.minX)/d.cellSize/WALL_TILE)+1);
        const ty0=Math.max(0,Math.floor((Math.min(wall.ay,wall.by)-padding-d.minY)/d.rowStep/WALL_TILE)-1),ty1=Math.min(tilesY-1,Math.floor((Math.max(wall.ay,wall.by)+padding-d.minY)/d.rowStep/WALL_TILE)+1);
        for(let y=ty0;y<=ty1;y++)for(let x=tx0;x<=tx1;x++){const x0=d.minX+x*WALL_TILE*d.cellSize-padding,y0=d.minY+y*WALL_TILE*d.rowStep-padding,x1=d.minX+Math.min(d.width,(x+1)*WALL_TILE)*d.cellSize+padding+d.cellSize,y1=d.minY+Math.min(d.height,(y+1)*WALL_TILE)*d.rowStep+padding+d.cellSize;if(touches_box(wall,x0,y0,x1,y1))bins[y*tilesX+x].push(wall);}
    }
    const total=bins.length+capsules.length+bins.reduce((n,bin)=>n+bin.length,0);
    if(total>MAX_WALL_RECORDS)throw new Error('This wall layout needs too much graphics memory. Simplify the walls or reduce the grid size.');
    const records=new Float32Array(total*4);let offset=bins.length;
    for(const w of capsules){records.set([w.ax,w.ay,w.bx,w.by],offset*4);offset++;}
    bins.forEach((bin,i)=>{records[i*4]=offset;records[i*4+1]=bin.length;for(const w of bin){records.set([w.ax,w.ay,w.bx,w.by],offset*4);offset++;}});
    return {capsules,bins,tilesX,tilesY,radius,reach,records,toCell};
}
export function interior_candidates(p,d){
    if(!d.interior)return EMPTY;
    const cell=d.interior.toCell(p,d);
    const x=Math.max(0,Math.min(d.interior.tilesX-1,Math.floor(cell.x/WALL_TILE))),y=Math.max(0,Math.min(d.interior.tilesY-1,Math.floor(cell.y/WALL_TILE)));
    return d.interior.bins[y*d.interior.tilesX+x];
}
export function wall_clearance(p,d){let distance=Infinity;for(const w of interior_candidates(p,d))distance=Math.min(distance,capsule_distance(p,w)-d.interior.radius);return distance;}
export function first_wall_hit(from,to,d,candidates=interior_candidates(from,d)){
    const dx=to.x-from.x,dy=to.y-from.y,length=Math.hypot(dx,dy);if(length<1e-20)return null;
    let first=2,hit=null;
    function accept(t,nx,ny){if(t>1e-5&&t<=1+1e-5&&t<first-1e-5){first=Math.min(t,1);hit={t:first,nx,ny};}}
    if(d.geometry.concave){
        for(let i=0;i<d.geometry.edges.length;i++){const [a,b]=d.geometry.edges[i],ex=b.x-a.x,ey=b.y-a.y,den=dx*ey-dy*ex,n=d.walls[i];if(dx*n[0]+dy*n[1]<=1e-5*length||Math.abs(den)<1e-20)continue;const ax=a.x-from.x,ay=a.y-from.y,t=(ax*ey-ay*ex)/den,u=(ax*dy-ay*dx)/den;if(u>=-1e-5&&u<=1+1e-5)accept(t,-n[0],-n[1]);}
    }else for(const [nx,ny,offset]of d.walls){const speed=nx*dx+ny*dy;if(speed>1e-5*length)accept((offset-nx*from.x-ny*from.y)/speed,-nx,-ny);}
    // Ignore grazing contacts below float resolution so tangencies do not change reflection gain.
    const radius=d.interior?.radius||0,precision=Math.max(Math.abs(d.minX),Math.abs(d.minY),d.width*d.cellSize,d.height*d.rowStep),grazing=Math.min(.05,Math.max(1e-5,8e-7*precision/Math.max(radius,1e-20)));
    for(const w of candidates){
        const ex=w.bx-w.ax,ey=w.by-w.ay,l=Math.hypot(ex,ey),tx=l?ex/l:1,ty=l?ey/l:0;
        if(l>1e-20)for(const side of [-1,1]){const nx=-ty*side,ny=tx*side,speed=dx*nx+dy*ny;if(speed>=-1e-5*length)continue;const t=(radius-(from.x-w.ax)*nx-(from.y-w.ay)*ny)/speed,u=(from.x+t*dx-w.ax)*tx+(from.y+t*dy-w.ay)*ty;if(u>=0&&u<=l)accept(t,nx,ny);}
        for(let end=0;end<(l?2:1);end++){const cx=end?w.bx:w.ax,cy=end?w.by:w.ay,px=from.x-cx,py=from.y-cy,a=dx*dx+dy*dy,b=px*dx+py*dy,c=px*px+py*py-radius*radius,disc=b*b-a*c;if(disc<=a*radius*radius*grazing)continue;const t=(-b-Math.sqrt(disc))/a,hx=from.x+t*dx,hy=from.y+t*dy,along=(hx-w.ax)*tx+(hy-w.ay)*ty;if(l&&((end===0&&along>0)||(end===1&&along<l)))continue;const nx=(hx-cx)/radius,ny=(hy-cy)/radius;if(dx*nx+dy*ny<-1e-5*length)accept(t,nx,ny);}
    }
    return hit;
}
export function reflect_wall_path(from,to,d,power){
    let start={...from},point={...to},gain=1;const candidates=interior_candidates(from,d),epsilon=d.cellSize*1e-4;
    for(let bounce=0;bounce<8;bounce++){const hit=first_wall_hit(start,point,d,candidates);if(!hit)return {point,gain,exhausted:false};gain*=Math.min(power/100,10000);const hx=start.x+hit.t*(point.x-start.x),hy=start.y+hit.t*(point.y-start.y),distance=(point.x-hx)*hit.nx+(point.y-hy)*hit.ny;point={x:point.x-2*distance*hit.nx,y:point.y-2*distance*hit.ny};if(hit.t>=1-1e-5)return {point,gain,exhausted:false};start={x:hx+epsilon*hit.nx,y:hy+epsilon*hit.ny};}
    return {point,gain,exhausted:true};
}
// Simplify pen strokes in graph units, keeping endpoints and meaningful bends.
export function simplify_stroke(points,tolerance){
    if(points.length<3)return points.map(p=>({...p}));
    const keep=new Set([0,points.length-1]),pending=[[0,points.length-1]];
    while(pending.length){const [a,b]=pending.pop(),wall={ax:points[a].x,ay:points[a].y,bx:points[b].x,by:points[b].y};let distance=tolerance,index=-1;for(let i=a+1;i<b;i++){const n=capsule_distance(points[i],wall);if(n>distance){distance=n;index=i;}}if(index>=0){keep.add(index);pending.push([a,index],[index,b]);}}
    return [...keep].sort((a,b)=>a-b).map(i=>({...points[i]}));
}
