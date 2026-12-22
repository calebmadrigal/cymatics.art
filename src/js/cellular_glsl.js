import { CELL_RESPONSES, VALUE_HANDLINGS, BOUNDARY_RESPONSES } from './rules.js';
import { same_domain_view } from './domain.js';
// GPU cellular automaton: ping-pong floating-point displacement/velocity textures.
import { INTERIOR_WALLS, SAMPLE_INTERIOR } from './walls_glsl.js';
import { wall_clearance } from './walls.js';
import { create_analysis } from './cellular_analysis.js';
import { BOUNDARY_COLOR } from './boundary_glsl.js';
import { getMatplotlibColormap } from './ga_color.js';
import { wave_speed, grid_domain, initial_state, kernel_weights, kernel_dimensions, rotated_sources, source_drive, source_playing_at, source_pulse_at, source_step_at, world_cell, cell_index, encode_snapshot, decode_snapshot } from './cellular.js';
const VERTEX = `#version 300 es
void main() { vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.-1.,0.,1.); }`;
const COMMON = `
precision highp float;
precision highp int;
uniform highp sampler2D uState;
uniform highp sampler2D uDomain;
uniform ivec2 uSize;
uniform vec2 uOrigin;
uniform float uCell;
uniform float uRowStep;
uniform bool uHex;
uniform int uWallCount;
uniform bool uConcave;
uniform vec4 uBoundaryEdges[128];
// Convex planes and concave endpoints share one uniform array. This keeps even
// 128-sided scenes within WebGL 2's minimum fragment-uniform budget.
vec3 outer_wall(int i) {
    vec4 edge=uBoundaryEdges[i];
    if(!uConcave)return edge.xyz;
    vec2 d=edge.zw-edge.xy,normal=normalize(vec2(d.y,-d.x));
    return vec3(normal,dot(normal,edge.xy));
}
int half_row(int row) { return int(floor(float(row)*.5)); }
ivec2 axial_cell(ivec2 qr) { return ivec2(qr.x+half_row(qr.y),qr.y); }
vec2 world(ivec2 p) {
    return uOrigin+(vec2(p)+vec2(.5+(uHex?.5*float(p.y&1):0.),.5))*vec2(uCell,uRowStep);
}
vec2 axial_position(vec2 p) {
    vec2 cell=(p-uOrigin)/vec2(uCell,uRowStep)-.5;
    return vec2(cell.x-cell.y*.5,cell.y);
}
ivec2 cell_at(vec2 p) {
    if(!uHex)return ivec2(floor((p-uOrigin)/uCell));
    vec2 qr=axial_position(p);float s=-qr.x-qr.y;
    vec3 rounded=floor(vec3(qr,s)+.5),error=abs(rounded-vec3(qr,s));
    if(error.x>error.y&&error.x>error.z)rounded.x=-rounded.y-rounded.z;
    else if(error.y>error.z)rounded.y=-rounded.x-rounded.z;
    return axial_cell(ivec2(rounded.xy));
}
ivec2 kernel_neighbor(ivec2 p,ivec2 delta) {
    return p+delta+ivec2(uHex?half_row(p.y+delta.y)-half_row(p.y):0,0);
}
bool in_grid(ivec2 p) { return all(greaterThanEqual(p,ivec2(0)))&&all(lessThan(p,uSize)); }
float active_cell(ivec2 p) { return in_grid(p)?texelFetch(uDomain,p,0).r:0.; }
float cross2(vec2 a,vec2 b) { return a.x*b.y-a.y*b.x; }
bool inside_star(vec2 p) {
    bool inside=false;
    for(int i=0;i<128;i++) {
        if(i>=uWallCount) break;
        vec2 a=uBoundaryEdges[i].xy,b=uBoundaryEdges[i].zw,edge=b-a,delta=p-a;
        float t=dot(delta,edge)/dot(edge,edge);
        if(t>=0.&&t<=1.&&abs(cross2(edge,delta))<=1.e-7*length(edge)) return true;
        if((a.y>p.y)!=(b.y>p.y) && p.x<a.x+(p.y-a.y)*edge.x/edge.y) inside=!inside;
    }
    return inside;
}
float outside_distance(vec2 p) {
    if(uConcave) return inside_star(p)?-1.:1.;
    float distance=-1.e20;
    for(int i=0;i<128;i++) { if(i>=uWallCount) break; distance=max(distance,dot(outer_wall(i).xy,p)-outer_wall(i).z); }
    return distance;
}
${INTERIOR_WALLS}`;
export const STEP_SHADER = `#version 300 es
${COMMON}
uniform highp sampler2D uKernel;
uniform ivec2 uKernelSize;
uniform vec4 uSources[32];
uniform int uSourceCount;
uniform float uSourceRadius;
uniform float uGain;
uniform float uOpenPadding;
uniform float uWaveSpeed;
uniform float uCoupling;
uniform float uDamping;
uniform bool uDiffusion;
uniform bool uDirect;
uniform bool uAccumulate;
uniform float uStepSize;
uniform int uResponse;
uniform float uThreshold;
uniform vec2 uResponseRange;
uniform vec2 uOnOff;
uniform float uActiveThreshold;
uniform uvec4 uBirthMasks[2];
uniform uvec4 uSurvivalMasks[2];
uniform int uValueHandling;
uniform vec2 uValueRange;
uniform ivec2 uResetFlags;
uniform float uResetValue;
uniform int uBoundaryResponse;
uniform float uOutsideValue;
out vec4 result;
${SAMPLE_INTERIOR}
float sample_star(ivec2 p,float self) {
    vec2 from=world(ivec2(gl_FragCoord.xy)),point=world(p); float gain=1.;
    for(int bounce=0;bounce<8;bounce++) {
        vec2 delta=point-from; float first=1.e20; int hit=-1;
        for(int i=0;i<128;i++) {
            if(i>=uWallCount) break;
            vec2 a=uBoundaryEdges[i].xy,edge=uBoundaryEdges[i].zw-a;
            float denom=cross2(delta,edge);
            if(abs(denom)<1.e-12 || dot(delta,outer_wall(i).xy)<=1.e-12) continue;
            vec2 offset=a-from;
            float t=cross2(offset,edge)/denom,u=cross2(offset,delta)/denom;
            if(t>1.e-6&&t<=1.+1.e-6&&u>=-1.e-6&&u<=1.+1.e-6&&t<first) {first=t;hit=i;}
        }
        if(hit<0) break;
        vec2 normal=outer_wall(hit).xy,intersection=from+first*delta;
        point-=2.*dot(point-uBoundaryEdges[hit].xy,normal)*normal;
        from=intersection-uCell*1.e-4*normal; gain*=uGain;
    }
    ivec2 mapped=cell_at(point);
    if(!in_grid(mapped)) return 0.;
    return (active_cell(mapped)>.5?texelFetch(uState,mapped,0).r:self)*gain;
}
float sample_cell(ivec2 p,float self) {
    ivec2 origin=ivec2(gl_FragCoord.xy);
    if(uBoundaryResponse!=0){
        if(active_cell(p)<.5)return uOutsideValue;
        if((uInteriorCount>0||uConcave)&&texelFetch(uDomain,origin,0).g<=length(world(p)-world(origin))/uCell+.01&&first_wall_hit(world(origin),world(p),origin).t<=1.)return uOutsideValue;
        return texelFetch(uState,p,0).r;
    }
    // A segment shorter than the nearest wall clearance cannot hit any wall.
    // Avoid scanning a detailed heart/freehand outline for interior stencil taps.
    if(uConcave&&texelFetch(uDomain,origin,0).g>length(world(p)-world(origin))/uCell+.001&&active_cell(p)>.5)return texelFetch(uState,p,0).r;
    if(uInteriorCount>0&&(uConcave||texelFetch(uDomain,origin,0).a<=length(world(p)-world(origin))/uCell+.01))return sample_interior(p,self);
    if(uConcave) return sample_star(p,self);
    if(active_cell(p)>.5) return texelFetch(uState,p,0).r;
    if(uWallCount==0) {
        if(uOpenPadding<=0.)return 0.;
        ivec2 edge=clamp(p,ivec2(0),uSize-1);vec2 value=texelFetch(uState,edge,0).rg;
        return uDiffusion?value.r:clamp(value.r-length(world(p)-world(edge))/uCell*.8*value.g/uWaveSpeed,-10000.,10000.);
    }
    vec2 q=world(p); float gain=1.;
    for(int bounce=0;bounce<8;bounce++) {
        float distance=-1.e20; vec2 normal=vec2(0.);
        for(int i=0;i<128;i++) {
            if(i>=uWallCount) break;
            float delta=dot(outer_wall(i).xy,q)-outer_wall(i).z;
            if(delta>distance) { distance=delta; normal=outer_wall(i).xy; }
        }
        if(distance<=1.e-7) break;
        q-=2.*distance*normal; gain*=uGain;
    }
    ivec2 mapped=cell_at(q);
    if(!in_grid(mapped)) return 0.;
    return (active_cell(mapped)>.5?texelFetch(uState,mapped,0).r:self)*gain;
}
float bounded(float value) { return isnan(value)?0.:clamp(value,-10000.,10000.); }
bool allowed_count(int count,bool alive){
    uvec4 mask=alive?uSurvivalMasks[count/128]:uBirthMasks[count/128];
    return (mask[(count%128)/32]&(1u<<uint(count%32)))!=0u;
}
float direct_response(float sum,float current,int count){
    if(uResponse==0)return sum;
    bool on=uResponse==1?sum>=uThreshold:uResponse==2?(sum>=uResponseRange.x&&sum<=uResponseRange.y):allowed_count(count,current>uActiveThreshold);
    return on?uOnOff.x:uOnOff.y;
}
float handle_value(float value){
    if(uValueHandling==1)value=clamp(value,uValueRange.x,uValueRange.y);
    else if(uValueHandling==2){float range=uValueRange.y-uValueRange.x;value=mod(mod(value-uValueRange.x,range)+range,range)+uValueRange.x;}
    else if(uValueHandling==3&&((uResetFlags.x==1&&value<uValueRange.x)||(uResetFlags.y==1&&value>uValueRange.y)))value=uResetValue;
    return bounded(value);
}
void main() {
    ivec2 p=ivec2(gl_FragCoord.xy); vec4 info=texelFetch(uDomain,p,0);
    if(info.r<.5) { result=vec4(0.); return; }
    vec2 current=texelFetch(uState,p,0).rg; float lap=0.;int activeCount=0;
    for(int y=0;y<15;y++) {
        if(y>=uKernelSize.y) break;
        for(int x=0;x<15;x++) {
            if(x>=uKernelSize.x) break;
            float w=texelFetch(uKernel,ivec2(x,y),0).r;
            if(w!=0.){
                float sampleValue=sample_cell(kernel_neighbor(p,ivec2(x,y)-uKernelSize/2),current.r);lap+=w*sampleValue;
                if(uDirect&&uResponse==3&&any(notEqual(ivec2(x,y),uKernelSize/2))&&sampleValue>uActiveThreshold)activeCount++;
            }
        }
    }
    float force=0.;
    for(int i=0;i<32;i++) {
        if(i>=uSourceCount) break;
        vec2 delta=(world(p)-uSources[i].xy)/uCell;
        if(uSourceRadius==0.) { if(all(equal(p,cell_at(uSources[i].xy)))) force+=uSources[i].z; }
        else { float d2=dot(delta,delta); if(d2<=9.*uSourceRadius*uSourceRadius&&(uInteriorCount==0||first_wall_hit(world(p),uSources[i].xy,p).t>1.)) force+=uSources[i].z*exp(-d2/(2.*uSourceRadius*uSourceRadius)); }
    }
    float absorbLoss=.45*max(pow(max(0.,1.-info.b/6.),2.),pow(max(0.,1.-info.g/6.),2.));
    if(uDirect){
        float response=direct_response(lap,current.r,activeCount),value=(uAccumulate?current.r+uStepSize*response:response)+force;
        if(uBoundaryResponse==1)value*=1.-absorbLoss;
        result=vec4(handle_value(value),0.,0.,0.);return;
    }
    float loss=uBoundaryResponse==2?0.:uBoundaryResponse==1?absorbLoss:uOpenPadding>0.?max(1.-exp(-.1*pow(max(0.,1.-info.b/uOpenPadding),3.)),.45*(1.-min(1.,uGain))*pow(max(0.,1.-info.g/6.),2.)):.45*max(pow(max(0.,1.-info.b/6.),2.),(1.-min(1.,uGain))*pow(max(0.,1.-info.g/6.),2.));
    float velocity=uDiffusion?0.:bounded((current.g+.8*(uCoupling*lap+.12*force))*(1.-uDamping)*(1.-loss));
    float value=uDiffusion?(current.r+.4*uCoupling*lap+.08*force)*(1.-loss):current.r+.8*velocity;
    result=vec4(bounded(value),velocity,0.,0.);
}`;
const DISPLAY_SHADER = `#version 300 es
${COMMON}
uniform sampler2D uColormap;
uniform vec2 uResolution;
uniform vec2 uCenter;
uniform float uHeight;
uniform float uRotation;
uniform float uSmoothing;
uniform vec2 uRange;
uniform vec3 uBackground;
uniform vec3 uBorder;
uniform float uBorderWidth;
uniform bool uTransparent;
out vec4 result;
${BOUNDARY_COLOR}
float outer_border_distance(vec2 p) {
    if(!uConcave) return -outside_distance(p);
    float distance=1.e20;
    for(int i=0;i<128;i++) {
        if(i>=uWallCount) break;
        vec2 a=uBoundaryEdges[i].xy,edge=uBoundaryEdges[i].zw-a;
        float t=clamp(dot(p-a,edge)/dot(edge,edge),0.,1.);
        distance=min(distance,length(p-a-t*edge));
    }
    return inside_star(p)?distance:-distance;
}
float value_at(ivec2 p) { return active_cell(p)>.5?texelFetch(uState,p,0).r:0.; }
float signed_power(float value, float power) {
    return sign(value) * pow(abs(value), power);
}
void main() {
    vec2 pixel=(gl_FragCoord.xy-uResolution/2.)*uHeight/uResolution.y;
    float c=cos(uRotation),s=sin(uRotation);
    vec2 p=uCenter+mat2(c,s,-s,c)*pixel;
    vec2 cell=(p-uOrigin)/uCell-.5;
    ivec2 nearCell=cell_at(p);
    float pixelSize=uHeight/uResolution.y,outerDistance=outer_border_distance(p);
    float wallDistance=interior_distance(p,(uBorderWidth+2.)*pixelSize);
    float distance=uBorderWidth>0.?outerDistance:min(outerDistance,wallDistance);
    if(!in_grid(nearCell)||distance < -pixelSize) { result=vec4(uBackground,uTransparent?0.:1.); return; }
    ivec2 a=ivec2(floor(cell)); vec2 f=fract(cell);
    float bilinear=mix(mix(value_at(a),value_at(a+ivec2(1,0)),f.x),mix(value_at(a+ivec2(0,1)),value_at(a+ivec2(1,1)),f.x),f.y);
    if(uHex) {
        vec2 qr=axial_position(p),f=fract(qr);ivec2 a=ivec2(floor(qr));
        if(f.x+f.y<=1.)bilinear=(1.-f.x-f.y)*value_at(axial_cell(a))+f.x*value_at(axial_cell(a+ivec2(1,0)))+f.y*value_at(axial_cell(a+ivec2(0,1)));
        else bilinear=(f.x+f.y-1.)*value_at(axial_cell(a+ivec2(1,1)))+(1.-f.y)*value_at(axial_cell(a+ivec2(1,0)))+(1.-f.x)*value_at(axial_cell(a+ivec2(0,1)));
    }
    float value=mix(value_at(nearCell),bilinear,uSmoothing);
    if(uRange.x>=0.)value=abs(value);
    float power=mix(1.,.2,uSmoothing), lo=signed_power(uRange.x,power), hi=signed_power(uRange.y,power);
    float t=clamp((signed_power(value,power)-lo)/max(1.e-8,hi-lo),0.,1.);
    vec3 color=solid_wall_color(texture(uColormap,vec2(t,.5)).rgb,uBorder,wallDistance,pixelSize,uBorderWidth);
    result=boundary_color(color,uBackground,uBorder,distance,pixelSize,uBorderWidth,uTransparent);
}`;

// Reframe displacement and velocity directly on the GPU; never download the grid
// merely because the camera moved. Both lattice types interpolate in world space.
const REMAP_SHADER=`#version 300 es
${COMMON}
uniform vec2 uNewOrigin;
uniform float uNewCell;
uniform float uNewRowStep;
uniform sampler2D uNewDomain;
out vec4 result;
vec2 old_value(ivec2 p){return active_cell(p)>.5?texelFetch(uState,p,0).rg:vec2(0.);}
void main(){
    ivec2 index=ivec2(gl_FragCoord.xy);
    if(texelFetch(uNewDomain,index,0).r<.5){result=vec4(0.);return;}
    vec2 p=uNewOrigin+(vec2(index)+vec2(.5+(uHex?.5*float(index.y&1):0.),.5))*vec2(uNewCell,uNewRowStep);
    vec2 cell=(p-uOrigin)/uCell-.5,f=fract(cell);ivec2 a=ivec2(floor(cell));
    vec2 value=mix(mix(old_value(a),old_value(a+ivec2(1,0)),f.x),mix(old_value(a+ivec2(0,1)),old_value(a+ivec2(1,1)),f.x),f.y);
    if(uHex){
        vec2 qr=axial_position(p),f=fract(qr);ivec2 a=ivec2(floor(qr));
        if(f.x+f.y<=1.)value=(1.-f.x-f.y)*old_value(axial_cell(a))+f.x*old_value(axial_cell(a+ivec2(1,0)))+f.y*old_value(axial_cell(a+ivec2(0,1)));
        else value=(f.x+f.y-1.)*old_value(axial_cell(a+ivec2(1,1)))+(1.-f.y)*old_value(axial_cell(a+ivec2(1,0)))+(1.-f.x)*old_value(axial_cell(a+ivec2(0,1)));
    }
    result=vec4(clamp(value,vec2(-10000.),vec2(10000.)),0.,0.);
}`;

function program(gl,fragment) {
    const shaders=[gl.VERTEX_SHADER,gl.FRAGMENT_SHADER].map((kind,i)=>{
        const shader=gl.createShader(kind); gl.shaderSource(shader,i===0?VERTEX:fragment); gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) { const error=gl.getShaderInfoLog(shader); gl.deleteShader(shader); throw new Error(error); }
        return shader;
    });
    const p=gl.createProgram(); shaders.forEach(s=>gl.attachShader(p,s)); gl.linkProgram(p); shaders.forEach(s=>gl.deleteShader(s));
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const names=['State','Domain','Size','Origin','Cell','RowStep','Hex','WallCount','Concave','BoundaryEdges','Kernel','KernelSize','Sources','SourceCount','SourceRadius','Gain','Coupling','Damping','Diffusion','Colormap','Resolution','Center','Height','Rotation','Smoothing','Range','Background','Border','BorderWidth','Transparent','Interior','InteriorWidth','InteriorTiles','InteriorCount','InteriorReach','OpenPadding','WaveSpeed','NewOrigin','NewCell','NewRowStep','NewDomain','Direct','Accumulate','StepSize','Response','Threshold','ResponseRange','OnOff','ActiveThreshold','BirthMasks','SurvivalMasks','ValueHandling','ValueRange','ResetFlags','ResetValue','BoundaryResponse','OutsideValue'];
    const uniforms={}; for(const name of names) uniforms[name]=gl.getUniformLocation(p,'u'+name+(['Sources','BoundaryEdges','BirthMasks','SurvivalMasks'].includes(name)?'[0]':''));
    return { id:p,uniforms };
}

export function create_system(canvas,{ transparentOutside=false }={}) {
    const gl=canvas.getContext('webgl2',{ alpha:true,premultipliedAlpha:false,antialias:false,preserveDrawingBuffer:true });
    if(!gl||!gl.getExtension('EXT_color_buffer_float')) throw new Error('Particles needs WebGL 2 with floating-point color buffers. Try a current browser with hardware acceleration enabled.');
    const stepProgram=program(gl,STEP_SHADER), displayProgram=program(gl,DISPLAY_SHADER);
    const vao=gl.createVertexArray(); gl.bindVertexArray(vao); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    let analysis=null;
    function analyzer(){return analysis||(analysis=create_analysis(gl,domain.width,domain.height));}
    let textures=[], buffers=[], domainTexture, kernelTexture, interiorTexture, interiorWidth=1, colorTexture=gl.createTexture(), domain, cfg, step=0, sourceStep=0, current=0, previousColors='', cachedRange=null,cachedRangeSigned=false,cachedState=null,remapProgram=null,domainView=null,domainHistory=[],domainEventIndex=0;
    function bind(unit,texture,linear=false) {
        gl.activeTexture(gl.TEXTURE0+unit); gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,linear?gl.LINEAR:gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,linear?gl.LINEAR:gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    }
    function common(p) {
        const u=p.uniforms; gl.useProgram(p.id); gl.bindVertexArray(vao);
        bind(0,textures[current]); bind(1,domainTexture);
        gl.uniform1i(u.State,0); gl.uniform1i(u.Domain,1); gl.uniform2i(u.Size,domain.width,domain.height);
        gl.uniform2f(u.Origin,domain.minX,domain.minY); gl.uniform1f(u.Cell,domain.cellSize);gl.uniform1f(u.RowStep,domain.rowStep);gl.uniform1i(u.Hex,domain.cellShape==='hexagon');
        bind(4,interiorTexture);gl.uniform1i(u.Interior,4);gl.uniform1i(u.InteriorWidth,interiorWidth);gl.uniform2i(u.InteriorTiles,domain.interior?.tilesX||1,domain.interior?.tilesY||1);gl.uniform1i(u.InteriorCount,domain.interior?.capsules.length||0);gl.uniform1f(u.InteriorReach,domain.interior?.reach||0);
        gl.uniform1i(u.WallCount,domain.walls.length);
        gl.uniform1i(u.Concave,!!domain.geometry.concave);
        const edges=new Float32Array(128*4);
        if(domain.geometry.concave) domain.geometry.edges.forEach(([a,b],i)=>edges.set([a.x,a.y,b.x,b.y],i*4));
        else domain.walls.forEach((wall,i)=>edges.set(wall,i*4));
        gl.uniform4fv(u.BoundaryEdges,edges);
        return u;
    }
    function read() {
        const data=new Float32Array(domain.width*domain.height*4);
        gl.bindFramebuffer(gl.FRAMEBUFFER,buffers[current]); gl.readPixels(0,0,domain.width,domain.height,gl.RGBA,gl.FLOAT,data);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null); return data;
    }
    function clear_state() {
        analysis?.dispose();analysis=null;
        textures.forEach(t=>gl.deleteTexture(t)); buffers.forEach(b=>gl.deleteFramebuffer(b));
        if(domainTexture) gl.deleteTexture(domainTexture); if(kernelTexture) gl.deleteTexture(kernelTexture);if(interiorTexture)gl.deleteTexture(interiorTexture);
        textures=[]; buffers=[];
    }
    function apply_domain_events(){
        let changed=false;
        while(domainEventIndex<domainHistory.length&&domainHistory[domainEventIndex].step<=step){
            const event=domainHistory[domainEventIndex];changed=system.reframe(event.view,false)||changed;domainEventIndex++;
        }return changed;
    }
    const system={
        gl,
        get domain() { return domain; },
        get step() { return step; },
        get sourceStep() { return sourceStep; },
        configure(next) { cfg=next; },
        domain_settings(target=step){const history=domainHistory.filter(event=>event.step<=target);return {domain_view:history.length?history.at(-1).view:domainView,domain_history:history};},
        reframe(view,record=true){
            if(cfg.updateModel==='direct'||cfg.boundary!=='None'||same_domain_view(domainView,view))return false;
            let history=domainHistory;
            if(record){
                history=history.filter(event=>event.step<=step);
                if(!history.length)history=[{step:0,view:domainView}];
                if(history.length>=10000)throw new Error('Simulation view history is full. Restart the scene before changing its view.');
                history=[...history,{step,view}];
            }
            system.reset({...cfg,domain_view:view},null,{step,sourceStep});
            if(record){domainHistory=history;domainEventIndex=history.length;}
            return true;
        },
        reset(next,snapshot=null,remap=null) {
            const history=remap?domainHistory:structuredClone(next.domain_history||[]),view=remap||snapshot?next.domain_view:(history.length?history[0].view:next.domain_view);
            next={...next,domain_view:view};
            const maximum=gl.getParameter(gl.MAX_TEXTURE_SIZE),viewport=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
            if(next.gridWidth>Math.min(maximum,viewport[0])||next.gridHeight>Math.min(maximum,viewport[1])) throw new Error(`Grid ${next.gridWidth} × ${next.gridHeight} exceeds this graphics device's maximum of ${Math.min(maximum,viewport[0])} × ${Math.min(maximum,viewport[1])} cells.`);
            const nextTextures=[],nextBuffers=[];let nextDomainTexture,nextKernelTexture,nextInteriorTexture,nextInteriorWidth=1,nextDomain;
            try {
                nextDomain=grid_domain(next);
                for(let i=0;i<2;i++) {
                    const texture=gl.createTexture();nextTextures.push(texture);bind(0,texture);
                    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,nextDomain.width,nextDomain.height,0,gl.RGBA,gl.FLOAT,null);
                    const fbo=gl.createFramebuffer();nextBuffers.push(fbo);gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
                    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
                    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE||gl.getError()!==gl.NO_ERROR) throw new Error('Not enough graphics memory for this grid. Try a smaller size.');
                }
                nextDomainTexture=gl.createTexture();bind(1,nextDomainTexture);
                gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,nextDomain.width,nextDomain.height,0,gl.RGBA,gl.FLOAT,null);
                if(gl.getError()!==gl.NO_ERROR) throw new Error('Not enough graphics memory for this grid. Try a smaller size.');
                const records=nextDomain.interior?.records||new Float32Array(4),count=records.length/4;
                nextInteriorWidth=Math.min(maximum,Math.max(1,Math.ceil(Math.sqrt(count))));const interiorHeight=Math.ceil(count/nextInteriorWidth);
                if(interiorHeight>maximum)throw new Error('The interior wall layout exceeds this device’s texture size.');
                const interiorData=new Float32Array(nextInteriorWidth*interiorHeight*4);interiorData.set(records);nextInteriorTexture=gl.createTexture();bind(4,nextInteriorTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,nextInteriorWidth,interiorHeight,0,gl.RGBA,gl.FLOAT,interiorData);
                if(!remap){
                    const state=snapshot?decode_snapshot(snapshot):initial_state(next,nextDomain);
                    for(const texture of nextTextures) {bind(0,texture);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,nextDomain.width,nextDomain.height,gl.RGBA,gl.FLOAT,state);}
                }
                bind(1,nextDomainTexture);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,nextDomain.width,nextDomain.height,gl.RGBA,gl.FLOAT,nextDomain.info);
                const dimensions=kernel_dimensions(next);nextKernelTexture=gl.createTexture();bind(2,nextKernelTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,dimensions.width,dimensions.height,0,gl.RED,gl.FLOAT,kernel_weights(next));
                if(remap){
                    remapProgram||=program(gl,REMAP_SHADER);const u=common(remapProgram);
                    bind(5,nextDomainTexture);gl.uniform1i(u.NewDomain,5);gl.uniform2f(u.NewOrigin,nextDomain.minX,nextDomain.minY);gl.uniform1f(u.NewCell,nextDomain.cellSize);gl.uniform1f(u.NewRowStep,nextDomain.rowStep);
                    gl.bindFramebuffer(gl.FRAMEBUFFER,nextBuffers[0]);gl.viewport(0,0,nextDomain.width,nextDomain.height);gl.drawArrays(gl.TRIANGLES,0,3);
                }
                if(gl.getError()!==gl.NO_ERROR) throw new Error('The graphics device could not allocate this simulation. Try a smaller grid.');
            } catch(error) {
                nextTextures.forEach(t=>gl.deleteTexture(t));nextBuffers.forEach(b=>gl.deleteFramebuffer(b));
                if(nextDomainTexture)gl.deleteTexture(nextDomainTexture);if(nextKernelTexture)gl.deleteTexture(nextKernelTexture);if(nextInteriorTexture)gl.deleteTexture(nextInteriorTexture);
                gl.bindFramebuffer(gl.FRAMEBUFFER,null);
                if(error instanceof RangeError) throw new Error('Not enough browser memory for this grid. Try a smaller size.');
                throw error;
            }
            clear_state();textures=nextTextures;buffers=nextBuffers;domainTexture=nextDomainTexture;kernelTexture=nextKernelTexture;interiorTexture=nextInteriorTexture;interiorWidth=nextInteriorWidth;
            cfg=next;domain=nextDomain;domainView=view??null;current=0;step=remap?remap.step:snapshot?cfg.step:0;sourceStep=remap?remap.sourceStep:snapshot?(cfg.sourceStep??source_step_at(cfg,step)):0;cachedRange=null;cachedState=null;
            if(!remap){domainHistory=history;domainEventIndex=snapshot?history.findIndex(event=>event.step>step):history.length?1:0;if(domainEventIndex<0)domainEventIndex=history.length;apply_domain_events();}
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        },
        advance(count=1) {
            let u=null,sources=null;
            for(let n=0;n<count;n++) {
                if(apply_domain_events())u=null;
                if(!u){
                    u=common(stepProgram);const dimensions=kernel_dimensions(cfg);bind(2,kernelTexture);gl.uniform1i(u.Kernel,2);gl.uniform2i(u.KernelSize,dimensions.width,dimensions.height);
                    gl.uniform1f(u.SourceRadius,cfg.sourceRadius);gl.uniform1f(u.Gain,Math.min(cfg.reflectionPower/100,10000));gl.uniform1f(u.Coupling,cfg.coupling);gl.uniform1f(u.Damping,cfg.damping);gl.uniform1i(u.Diffusion,cfg.cellRule==='Gaussian diffusion');gl.uniform1f(u.OpenPadding,domain.openPadding);gl.uniform1f(u.WaveSpeed,wave_speed(cfg));
                    gl.uniform1i(u.Direct,cfg.updateModel==='direct');gl.uniform1i(u.Accumulate,cfg.directOperation==='accumulate');gl.uniform1f(u.StepSize,cfg.cellularStepSize??1);
                    gl.uniform1i(u.Response,Math.max(0,CELL_RESPONSES.indexOf(cfg.cellResponse)));gl.uniform1f(u.Threshold,cfg.responseThreshold??.5);gl.uniform2f(u.ResponseRange,cfg.responseLower??.5,cfg.responseUpper??1.5);gl.uniform2f(u.OnOff,cfg.onValue??1,cfg.offValue??0);gl.uniform1f(u.ActiveThreshold,cfg.activeThreshold??.5);
                    const masks=counts=>{const bits=new Uint32Array(8);for(const n of counts||[])bits[n>>>5]|=1<<(n%32);return bits;};gl.uniform4uiv(u.BirthMasks,masks(cfg.birthCounts));gl.uniform4uiv(u.SurvivalMasks,masks(cfg.survivalCounts));
                    gl.uniform1i(u.ValueHandling,Math.max(0,VALUE_HANDLINGS.indexOf(cfg.valueHandling)));gl.uniform2f(u.ValueRange,cfg.valueMin??0,cfg.valueMax??1);gl.uniform2i(u.ResetFlags,!!cfg.resetBelow,!!cfg.resetAbove);gl.uniform1f(u.ResetValue,cfg.resetValue??0);
                    gl.uniform1i(u.BoundaryResponse,Math.max(0,BOUNDARY_RESPONSES.indexOf(cfg.boundaryResponse)));gl.uniform1f(u.OutsideValue,cfg.fixedOutsideValue??0);
                    sources=rotated_sources(cfg).filter(r=>{const c=world_cell(r,domain),i=cell_index(c.x,c.y,domain);return i>=0&&domain.mask[i]&&(!domain.interior||wall_clearance(r,domain)>0);});gl.viewport(0,0,domain.width,domain.height);
                }
                const playing=source_playing_at(cfg,step),active=playing&&source_pulse_at(cfg,step);
                gl.uniform1i(u.SourceCount,active?sources.length:0);const data=new Float32Array(32*4);
                sources.forEach((r,i)=>data.set([r.x,r.y,source_drive(r,sourceStep+1,cfg),0],i*4));
                gl.uniform4fv(u.Sources,data);bind(0,textures[current]);gl.bindFramebuffer(gl.FRAMEBUFFER,buffers[1-current]);gl.drawArrays(gl.TRIANGLES,0,3);
                current=1-current;step++;if(playing)sourceStep++;
            }
            apply_domain_events();cachedRange=null;cachedState=null;gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        },
        value_at(point){
            const cell=world_cell(point,domain),index=cell_index(cell.x,cell.y,domain);if(index<0||!domain.mask[index])return null;
            if(cachedState)return cachedState[index*4];
            const pixel=new Float32Array(4);gl.bindFramebuffer(gl.FRAMEBUFFER,buffers[current]);gl.readPixels(cell.x,cell.y,1,1,gl.RGBA,gl.FLOAT,pixel);gl.bindFramebuffer(gl.FRAMEBUFFER,null);return pixel[0];
        },
        range(signed=cfg.minOverride<0) {
            if(!cachedRange||cachedRangeSigned!==signed) {
                const state=cachedState??(cachedState=read());
                let min=Infinity,max=signed?-Infinity:0;
                for(let i=0;i<domain.mask.length;i++) if(domain.mask[i]) {
                    const value=signed?state[i*4]:Math.abs(state[i*4]);
                    min=Math.min(min,value);max=Math.max(max,value);
                }
                cachedRange={ min:Number.isFinite(min)?min:0,max:signed?(Number.isFinite(max)?max:0):Math.max(max,1e-6) };
                cachedRangeSigned=signed;
            }
            return cachedRange;
        },
        draw(view) {
            const range=system.range(view.minOverride<0), u=common(displayProgram);
            const colorKey=JSON.stringify([view.colorMap,view.reverseColor,view.invertColor,view.colorCycles,view.colorStart,view.hueShiftDegrees,view.saturationPercent,view.luminosityPercent]);
            if(colorKey!==previousColors) {
                const color=getMatplotlibColormap(0,1,view.colorMap,view.reverseColor,view.invertColor,view.colorCycles,view.colorStart,1,view.hueShiftDegrees,view.saturationPercent,view.luminosityPercent), lut=new Uint8Array(2048*4);
                for(let i=0;i<2048;i++) lut.set([...color(i/2047),255],i*4);
                bind(3,colorTexture,true); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,2048,1,0,gl.RGBA,gl.UNSIGNED_BYTE,lut); previousColors=colorKey;
            }
            bind(3,colorTexture,true); gl.uniform1i(u.Colormap,3);
            gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.viewport(0,0,canvas.width,canvas.height);
            gl.uniform2f(u.Resolution,canvas.width,canvas.height); gl.uniform2f(u.Center,view.xCenter,view.yCenter);
            gl.uniform1f(u.Height,view.yHeight); gl.uniform1f(u.Rotation,view.rotationDegrees*Math.PI/180); gl.uniform1f(u.Smoothing,view.smoothing/100);
            gl.uniform2f(u.Range,view.minOverride??range.min,view.maxOverride??range.max);
            gl.uniform3f(u.Background,...[1,3,5].map(i=>parseInt(view.backgroundColor.slice(i,i+2),16)/255));
            gl.uniform3f(u.Border,...[1,3,5].map(i=>parseInt((view.boundaryBorderColor||'#000000').slice(i,i+2),16)/255)); gl.uniform1f(u.BorderWidth,Math.min(view.boundaryBorderWidth??2,1e6)); gl.uniform1i(u.Transparent,transparentOutside);
            gl.drawArrays(gl.TRIANGLES,0,3); return range;
        },
        checkpoint(){return analyzer().capture(buffers[current],step,sourceStep);},
        restore_checkpoint(point){analyzer().restore(point,buffers[0]);current=0;step=point.step;sourceStep=point.sourceStep;cachedRange=null;cachedState=null;},
        release_checkpoint(point){analysis?.release(point);},
        measure(point=null){return analyzer().compare(textures[current],point,domain.active);},
        snapshot() { return encode_snapshot(read(),domain.width,domain.height); },
        read_state:read,
        dispose() { clear_state(); gl.deleteTexture(colorTexture); gl.deleteProgram(stepProgram.id); gl.deleteProgram(displayProgram.id);if(remapProgram)gl.deleteProgram(remapProgram.id); gl.deleteVertexArray(vao); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    };
    return system;
}
