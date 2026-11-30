// GPU reductions read back only eight floats, regardless of lattice size.
const VERTEX=`#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.-1.,0.,1.);}`;
const DIFFERENCE=`#version 300 es
precision highp float;
uniform highp sampler2D uA;
uniform highp sampler2D uB;
uniform bool uMaximum;
out vec4 result;
void main(){
    ivec2 p=ivec2(gl_FragCoord.xy);vec2 a=texelFetch(uA,p,0).rg,b=texelFetch(uB,p,0).rg,d=abs(a-b);
    result=uMaximum?vec4(d,max(abs(a),abs(b))):vec4(d*d,max(a*a,b*b));
}`;
const REDUCE=`#version 300 es
precision highp float;
uniform highp sampler2D uA;
uniform ivec2 uSize;
uniform bool uMaximum;
out vec4 result;
void main(){
    ivec2 p=ivec2(gl_FragCoord.xy)*2;vec4 value=vec4(0.);
    for(int y=0;y<2;y++)for(int x=0;x<2;x++){
        ivec2 q=p+ivec2(x,y);if(any(greaterThanEqual(q,uSize)))continue;
        vec4 v=texelFetch(uA,q,0);value=uMaximum?max(value,v):value+v;
    }
    result=value;
}`;
function program(gl,source){
    const shaders=[VERTEX,source].map((text,i)=>{const shader=gl.createShader(i?gl.FRAGMENT_SHADER:gl.VERTEX_SHADER);gl.shaderSource(shader,text);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));return shader;});
    const id=gl.createProgram();shaders.forEach(s=>gl.attachShader(id,s));gl.linkProgram(id);shaders.forEach(s=>gl.deleteShader(s));
    if(!gl.getProgramParameter(id,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(id));
    return {id,a:gl.getUniformLocation(id,'uA'),b:gl.getUniformLocation(id,'uB'),size:gl.getUniformLocation(id,'uSize'),maximum:gl.getUniformLocation(id,'uMaximum')};
}
export function create_analysis(gl,width,height){
    const difference=program(gl,DIFFERENCE),reduce=program(gl,REDUCE),vao=gl.createVertexArray(),levels=[],checkpoints=new Set();
    function target(w,h){
        const texture=gl.createTexture(),buffer=gl.createFramebuffer();
        gl.bindTexture(gl.TEXTURE_2D,texture);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,w,h,0,gl.RGBA,gl.FLOAT,null);gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE||gl.getError()!==gl.NO_ERROR){gl.deleteTexture(texture);gl.deleteFramebuffer(buffer);throw new Error('Not enough graphics memory for loop analysis. Try a smaller grid.');}
        return {texture,buffer,width:w,height:h};
    }
    function release(point){gl.deleteTexture(point.texture);gl.deleteFramebuffer(point.buffer);}
    function bind(unit,texture){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture);}
    function blit(from,to){gl.bindFramebuffer(gl.READ_FRAMEBUFFER,from);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,to);gl.blitFramebuffer(0,0,width,height,0,0,width,height,gl.COLOR_BUFFER_BIT,gl.NEAREST);gl.bindFramebuffer(gl.FRAMEBUFFER,null);}
    function valid(point){if(!checkpoints.has(point))throw new Error('This loop checkpoint is no longer available.');}
    return {
        capture(buffer,step,sourceStep){const point=target(width,height);checkpoints.add(point);point.step=step;point.sourceStep=sourceStep;blit(buffer,point.buffer);return point;},
        restore(point,buffer){valid(point);blit(point.buffer,buffer);},
        release(point){if(checkpoints.delete(point))release(point);},
        compare(texture,point,active){
            if(point)valid(point);
            if(!levels.length){try{let w=width,h=height;for(;;){levels.push(target(w,h));if(w===1&&h===1)break;w=Math.ceil(w/2);h=Math.ceil(h/2);}}catch(error){levels.splice(0).forEach(release);throw error;}}
            const values=[];gl.bindVertexArray(vao);
            for(const maximum of [false,true]){
                gl.useProgram(difference.id);bind(0,texture);bind(1,point?point.texture:texture);gl.uniform1i(difference.a,0);gl.uniform1i(difference.b,1);gl.uniform1i(difference.maximum,maximum);
                gl.bindFramebuffer(gl.FRAMEBUFFER,levels[0].buffer);gl.viewport(0,0,width,height);gl.drawArrays(gl.TRIANGLES,0,3);
                for(let i=1;i<levels.length;i++){
                    const from=levels[i-1],to=levels[i];gl.useProgram(reduce.id);bind(0,from.texture);gl.uniform1i(reduce.a,0);gl.uniform2i(reduce.size,from.width,from.height);gl.uniform1i(reduce.maximum,maximum);
                    gl.bindFramebuffer(gl.FRAMEBUFFER,to.buffer);gl.viewport(0,0,to.width,to.height);gl.drawArrays(gl.TRIANGLES,0,3);
                }
                const data=new Float32Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.FLOAT,data);values.push(data);
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);
            const [sum,max]=values,n=Math.max(1,active);
            return {displacementRmsError:Math.sqrt(sum[0]/n),velocityRmsError:Math.sqrt(sum[1]/n),rmsDisplacement:Math.sqrt(sum[2]/n),rmsVelocity:Math.sqrt(sum[3]/n),displacementMaxError:max[0],velocityMaxError:max[1],peakDisplacement:max[2],peakVelocity:max[3]};
        },
        dispose(){levels.forEach(release);checkpoints.forEach(release);checkpoints.clear();gl.deleteVertexArray(vao);gl.deleteProgram(difference.id);gl.deleteProgram(reduce.id);}
    };
}
