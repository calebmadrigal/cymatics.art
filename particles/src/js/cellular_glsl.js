// GPU cellular automaton: ping-pong floating-point displacement/velocity textures.
import { getMatplotlibColormap } from './ga_color.js';
import { grid_domain, initial_state, kernel_weights, rotated_sources, source_drive, source_playing_at, source_step_at, world_cell, cell_index, encode_snapshot, decode_snapshot } from './cellular.js';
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
uniform int uWallCount;
uniform vec3 uWalls[128];
vec2 world(ivec2 p) { return uOrigin+(vec2(p)+.5)*uCell; }
bool in_grid(ivec2 p) { return all(greaterThanEqual(p,ivec2(0)))&&all(lessThan(p,uSize)); }
float active_cell(ivec2 p) { return in_grid(p)?texelFetch(uDomain,p,0).r:0.; }
float outside_distance(vec2 p) {
    float distance=-1.e20;
    for(int i=0;i<128;i++) { if(i>=uWallCount) break; distance=max(distance,dot(uWalls[i].xy,p)-uWalls[i].z); }
    return distance;
}`;
export const STEP_SHADER = `#version 300 es
${COMMON}
uniform highp sampler2D uKernel;
uniform ivec2 uKernelSize;
uniform vec4 uSources[32];
uniform int uSourceCount;
uniform float uSourceRadius;
uniform float uGain;
uniform float uCoupling;
uniform float uDamping;
uniform bool uDiffusion;
out vec4 result;
float sample_cell(ivec2 p,float self) {
    if(active_cell(p)>.5) return texelFetch(uState,p,0).r;
    if(uWallCount==0) return 0.;
    vec2 q=world(p); float gain=1.;
    for(int bounce=0;bounce<8;bounce++) {
        float distance=-1.e20; vec2 normal=vec2(0.);
        for(int i=0;i<128;i++) {
            if(i>=uWallCount) break;
            float delta=dot(uWalls[i].xy,q)-uWalls[i].z;
            if(delta>distance) { distance=delta; normal=uWalls[i].xy; }
        }
        if(distance<=1.e-7) break;
        q-=2.*distance*normal; gain*=uGain;
    }
    ivec2 mapped=ivec2(floor((q-uOrigin)/uCell));
    if(!in_grid(mapped)) return 0.;
    return (active_cell(mapped)>.5?texelFetch(uState,mapped,0).r:self)*gain;
}
float bounded(float value) { return isnan(value)?0.:clamp(value,-10000.,10000.); }
void main() {
    ivec2 p=ivec2(gl_FragCoord.xy); vec4 info=texelFetch(uDomain,p,0);
    if(info.r<.5) { result=vec4(0.); return; }
    vec2 current=texelFetch(uState,p,0).rg; float lap=0.;
    for(int y=0;y<15;y++) {
        if(y>=uKernelSize.y) break;
        for(int x=0;x<15;x++) {
            if(x>=uKernelSize.x) break;
            float w=texelFetch(uKernel,ivec2(x,y),0).r;
            if(w!=0.) lap+=w*sample_cell(p+ivec2(x,y)-uKernelSize/2,current.r);
        }
    }
    float force=0.;
    for(int i=0;i<32;i++) {
        if(i>=uSourceCount) break;
        vec2 delta=vec2(p)-uSources[i].xy;
        if(uSourceRadius==0.) { if(all(equal(p,ivec2(floor(uSources[i].xy+.5))))) force+=uSources[i].z; }
        else { float d2=dot(delta,delta); if(d2<=9.*uSourceRadius*uSourceRadius) force+=uSources[i].z*exp(-d2/(2.*uSourceRadius*uSourceRadius)); }
    }
    float loss=.45*max(pow(max(0.,1.-info.b/6.),2.),(1.-min(1.,uGain))*pow(max(0.,1.-info.g/6.),2.));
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
uniform bool uTransparent;
out vec4 result;
float value_at(ivec2 p) { return active_cell(p)>.5?texelFetch(uState,p,0).r:0.; }
void main() {
    vec2 pixel=(gl_FragCoord.xy-uResolution/2.)*uHeight/uResolution.y;
    float c=cos(uRotation),s=sin(uRotation);
    vec2 p=uCenter+mat2(c,s,-s,c)*pixel;
    vec2 cell=(p-uOrigin)/uCell-.5;
    ivec2 nearCell=ivec2(floor(cell+.5));
    if(!in_grid(nearCell)||outside_distance(p)>1.e-6) { result=vec4(uBackground,uTransparent?0.:1.); return; }
    ivec2 a=ivec2(floor(cell)); vec2 f=fract(cell);
    float bilinear=mix(mix(value_at(a),value_at(a+ivec2(1,0)),f.x),mix(value_at(a+ivec2(0,1)),value_at(a+ivec2(1,1)),f.x),f.y);
    float value=abs(mix(value_at(nearCell),bilinear,uSmoothing));
    float power=mix(1.,.2,uSmoothing), lo=pow(uRange.x,power), hi=pow(uRange.y,power);
    float t=clamp((pow(value,power)-lo)/max(1.e-8,hi-lo),0.,1.);
    result=texture(uColormap,vec2(t,.5));
}`;

function program(gl,fragment) {
    const shaders=[gl.VERTEX_SHADER,gl.FRAGMENT_SHADER].map((kind,i)=>{
        const shader=gl.createShader(kind); gl.shaderSource(shader,i===0?VERTEX:fragment); gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) { const error=gl.getShaderInfoLog(shader); gl.deleteShader(shader); throw new Error(error); }
        return shader;
    });
    const p=gl.createProgram(); shaders.forEach(s=>gl.attachShader(p,s)); gl.linkProgram(p); shaders.forEach(s=>gl.deleteShader(s));
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const names=['State','Domain','Size','Origin','Cell','WallCount','Walls','Kernel','KernelSize','Sources','SourceCount','SourceRadius','Gain','Coupling','Damping','Diffusion','Colormap','Resolution','Center','Height','Rotation','Smoothing','Range','Background','Transparent'];
    const uniforms={}; for(const name of names) uniforms[name]=gl.getUniformLocation(p,'u'+name+(['Walls','Sources'].includes(name)?'[0]':''));
    return { id:p,uniforms };
}

export function create_system(canvas,{ transparentOutside=false }={}) {
    const gl=canvas.getContext('webgl2',{ alpha:true,antialias:false,preserveDrawingBuffer:true });
    if(!gl||!gl.getExtension('EXT_color_buffer_float')) throw new Error('Particles needs WebGL 2 with floating-point color buffers. Try a current browser with hardware acceleration enabled.');
    const stepProgram=program(gl,STEP_SHADER), displayProgram=program(gl,DISPLAY_SHADER);
    const vao=gl.createVertexArray(); gl.bindVertexArray(vao); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    let textures=[], buffers=[], domainTexture, kernelTexture, colorTexture=gl.createTexture(), domain, cfg, step=0, sourceStep=0, current=0, previousColors='', cachedRange=null;
    function bind(unit,texture,linear=false) {
        gl.activeTexture(gl.TEXTURE0+unit); gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,linear?gl.LINEAR:gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,linear?gl.LINEAR:gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    }
    function common(p) {
        const u=p.uniforms; gl.useProgram(p.id); gl.bindVertexArray(vao);
        bind(0,textures[current]); bind(1,domainTexture);
        gl.uniform1i(u.State,0); gl.uniform1i(u.Domain,1); gl.uniform2i(u.Size,domain.width,domain.height);
        gl.uniform2f(u.Origin,domain.minX,domain.minY); gl.uniform1f(u.Cell,domain.cellSize);
        gl.uniform1i(u.WallCount,domain.walls.length);
        const walls=new Float32Array(128*3); domain.walls.forEach((wall,i)=>walls.set(wall,i*3)); gl.uniform3fv(u.Walls,walls);
        return u;
    }
    function read() {
        const data=new Float32Array(domain.width*domain.height*4);
        gl.bindFramebuffer(gl.FRAMEBUFFER,buffers[current]); gl.readPixels(0,0,domain.width,domain.height,gl.RGBA,gl.FLOAT,data);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null); return data;
    }
    function clear_state() {
        textures.forEach(t=>gl.deleteTexture(t)); buffers.forEach(b=>gl.deleteFramebuffer(b));
        if(domainTexture) gl.deleteTexture(domainTexture); if(kernelTexture) gl.deleteTexture(kernelTexture);
        textures=[]; buffers=[];
    }
    const system={
        gl,
        get domain() { return domain; },
        get step() { return step; },
        get sourceStep() { return sourceStep; },
        configure(next) { cfg=next; },
        reset(next,snapshot=null) {
            cfg=next; clear_state(); domain=grid_domain(cfg); current=0; step=snapshot?cfg.step:0; sourceStep=snapshot?(cfg.sourceStep??source_step_at(cfg,step)):0; cachedRange=null;
            const state=snapshot?decode_snapshot(snapshot):initial_state(cfg,domain);
            for(let i=0;i<2;i++) {
                const texture=gl.createTexture(); bind(0,texture); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,domain.width,domain.height,0,gl.RGBA,gl.FLOAT,state);
                const fbo=gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER,fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
                if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw new Error('The simulation grid is too large for this graphics device.');
                textures.push(texture); buffers.push(fbo);
            }
            domainTexture=gl.createTexture(); bind(1,domainTexture); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,domain.width,domain.height,0,gl.RGBA,gl.FLOAT,domain.info);
            kernelTexture=gl.createTexture(); bind(2,kernelTexture); gl.texImage2D(gl.TEXTURE_2D,0,gl.R32F,cfg.kernelWidth,cfg.kernelHeight,0,gl.RED,gl.FLOAT,kernel_weights(cfg));
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        },
        advance(count=1) {
            const u=common(stepProgram); bind(2,kernelTexture); gl.uniform1i(u.Kernel,2); gl.uniform2i(u.KernelSize,cfg.kernelWidth,cfg.kernelHeight);
            gl.uniform1f(u.SourceRadius,cfg.sourceRadius); gl.uniform1f(u.Gain,Math.min(cfg.reflectionPower/100,10000));
            gl.uniform1f(u.Coupling,cfg.coupling); gl.uniform1f(u.Damping,cfg.damping); gl.uniform1i(u.Diffusion,cfg.cellRule==='Gaussian diffusion');
            const sources=rotated_sources(cfg).filter(r=>{ const c=world_cell(r,domain),i=cell_index(c.x,c.y,domain); return i>=0&&domain.mask[i]; });
            gl.viewport(0,0,domain.width,domain.height);
            for(let n=0;n<count;n++) {
                const active=source_playing_at(cfg,step);
                gl.uniform1i(u.SourceCount,active?sources.length:0);
                const data=new Float32Array(32*4);
                sources.forEach((r,i)=>data.set([(r.x-domain.minX)/domain.cellSize-.5,(r.y-domain.minY)/domain.cellSize-.5,source_drive(r,sourceStep+1,cfg),0],i*4));
                gl.uniform4fv(u.Sources,data); bind(0,textures[current]); gl.bindFramebuffer(gl.FRAMEBUFFER,buffers[1-current]); gl.drawArrays(gl.TRIANGLES,0,3);
                current=1-current; step++; if(active) sourceStep++;
            }
            cachedRange=null; gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        },
        range() {
            if(!cachedRange) {
                const state=read(); let min=Infinity,max=0;
                for(let i=0;i<domain.mask.length;i++) if(domain.mask[i]) { const value=Math.abs(state[i*4]); min=Math.min(min,value); max=Math.max(max,value); }
                cachedRange={ min:Number.isFinite(min)?min:0,max:Math.max(max,1e-6) };
            }
            return cachedRange;
        },
        draw(view) {
            const range=system.range(), u=common(displayProgram);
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
            gl.uniform3f(u.Background,...[1,3,5].map(i=>parseInt(view.backgroundColor.slice(i,i+2),16)/255)); gl.uniform1i(u.Transparent,transparentOutside);
            gl.drawArrays(gl.TRIANGLES,0,3); return range;
        },
        snapshot() { return encode_snapshot(read(),domain.width,domain.height); },
        read_state:read,
        dispose() { clear_state(); gl.deleteTexture(colorTexture); gl.deleteProgram(stepProgram.id); gl.deleteProgram(displayProgram.id); gl.deleteVertexArray(vao); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    };
    return system;
}
