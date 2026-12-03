// Finite two-sided wall intersections, shared by the particle step and display.
export const INTERIOR_WALLS = `
uniform highp sampler2D uInterior;
uniform int uInteriorWidth;
uniform ivec2 uInteriorTiles;
uniform int uInteriorCount;
uniform float uInteriorReach;
vec4 interior_record(int index){return texelFetch(uInterior,ivec2(index%uInteriorWidth,index/uInteriorWidth),0);}
vec4 interior_header(ivec2 p){ivec2 tile=clamp(p/16,ivec2(0),uInteriorTiles-1);return interior_record(tile.y*uInteriorTiles.x+tile.x);}
float capsule_distance(vec2 p,vec4 w){vec2 edge=w.zw-w.xy;float l=dot(edge,edge),t=l>0.?clamp(dot(p-w.xy,edge)/l,0.,1.):0.;return length(p-w.xy-t*edge);}
float interior_distance(vec2 p,float band){
    if(uInteriorCount==0)return 1.e20;
    vec4 header=interior_header(cell_at(p));int offset=int(header.x),count=int(header.y);
    if(band>uInteriorReach*uCell){offset=uInteriorTiles.x*uInteriorTiles.y;count=uInteriorCount;}
    float distance=1.e20;
    for(int i=0;i<2048;i++){if(i>=count)break;distance=min(distance,capsule_distance(p,interior_record(offset+i))-uCell*.5);}
    return distance;
}
struct WallHit {float t;vec2 normal;};
void accept_wall(inout WallHit hit,float t,vec2 normal){if(t>1.e-5&&t<=1.+1.e-5&&t<hit.t-1.e-5){hit.t=min(t,1.);hit.normal=normal;}}
WallHit first_wall_hit(vec2 from,vec2 point,ivec2 origin){
    WallHit hit=WallHit(2.,vec2(0.));vec2 delta=point-from;float distance=length(delta);if(distance<1.e-20)return hit;
    for(int i=0;i<128;i++){
        if(i>=uWallCount)break;vec3 w=outer_wall(i);float speed=dot(delta,w.xy);if(speed<=1.e-5*distance)continue;
        if(uConcave){vec2 a=uBoundaryEdges[i].xy,edge=uBoundaryEdges[i].zw-a;float den=cross2(delta,edge);if(abs(den)<1.e-20)continue;vec2 v=a-from;float t=cross2(v,edge)/den,u=cross2(v,delta)/den;if(u>=-1.e-5&&u<=1.+1.e-5)accept_wall(hit,t,-w.xy);}
        else accept_wall(hit,(w.z-dot(from,w.xy))/speed,-w.xy);
    }
    vec4 header=interior_header(origin);float radius=uCell*.5;
    float worldScale=max(max(abs(uOrigin.x),abs(uOrigin.y)),max(float(uSize.x)*uCell,float(uSize.y)*uRowStep));
    float grazing=min(.05,max(1.e-5,8.e-7*worldScale/radius));
    for(int i=0;i<2048;i++){
        if(i>=int(header.y))break;vec4 w=interior_record(int(header.x)+i);vec2 edge=w.zw-w.xy;float l=length(edge);vec2 tangent=l>0.?edge/l:vec2(1.,0.);
        if(l>1.e-20)for(int side=0;side<2;side++){
            vec2 normal=vec2(-tangent.y,tangent.x)*(side==0?-1.:1.);float speed=dot(delta,normal);if(speed>=-1.e-5*distance)continue;
            float t=(radius-dot(from-w.xy,normal))/speed,u=dot(from+t*delta-w.xy,tangent);if(u>=0.&&u<=l)accept_wall(hit,t,normal);
        }
        for(int end=0;end<2;end++){
            if(end==1&&l==0.)break;vec2 center=end==1?w.zw:w.xy,v=from-center;float a=dot(delta,delta),b=dot(v,delta),c=dot(v,v)-radius*radius,disc=b*b-a*c;if(disc<=a*radius*radius*grazing)continue;
            float t=(-b-sqrt(disc))/a;vec2 p=from+t*delta,normal=(p-center)/radius;float along=dot(p-w.xy,tangent);
            if(l>0.&&((end==0&&along>0.)||(end==1&&along<l)))continue;
            if(dot(delta,normal)<-1.e-5*distance)accept_wall(hit,t,normal);
        }
    }
    return hit;
}
`;
export const SAMPLE_INTERIOR = `
// Deterministic ties at cell edges: float reflections can land either side of
// an exact Voronoi edge. Match the CPU reference within 1/10000 of a cell.
ivec2 wall_cell_at(vec2 p){
    const float epsilon=1.e-4;
    if(!uHex)return ivec2(floor((p-uOrigin)/uCell+epsilon));
    vec2 qr=axial_position(p);float s=-qr.x-qr.y;
    vec3 rounded=floor(vec3(qr,s)+.5+epsilon),error=abs(rounded-vec3(qr,s));
    if(error.x>error.y+epsilon&&error.x>error.z+epsilon)rounded.x=-rounded.y-rounded.z;
    else if(error.y>error.z+epsilon)rounded.y=-rounded.x-rounded.z;
    return axial_cell(ivec2(rounded.xy));
}
float wall_sample_at(vec2 point,float self,float gain){ivec2 cell=wall_cell_at(point);if(!in_grid(cell))return 0.;return (active_cell(cell)>.5?texelFetch(uState,cell,0).r:self)*gain;}
float sample_interior(ivec2 target,float self){
    ivec2 origin=ivec2(gl_FragCoord.xy);vec2 from=world(origin),point=world(target);float gain=1.;
    for(int bounce=0;bounce<8;bounce++){
        WallHit hit=first_wall_hit(from,point,origin);
        if(hit.t>1.)return wall_sample_at(point,self,gain);
        gain*=uGain;vec2 p=from+hit.t*(point-from);point-=2.*dot(point-p,hit.normal)*hit.normal;if(hit.t>=1.-1.e-5)return wall_sample_at(point,self,gain);from=p+uCell*1.e-4*hit.normal;
    }
    // A narrow gap can need more bounces than the stencil budget. Never tunnel.
    return self*gain;
}
`;
