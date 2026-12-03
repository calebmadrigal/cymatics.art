// Candidate periods follow source phase. Every accepted loop is checked on the
// full displacement/velocity grid, then rendered through the selected color map.
import { wall_clearance } from './walls.js';
import { rotated_sources, world_cell, cell_index } from './cellular.js';
export function source_period(cfg,maximum,domain=null){
    if(cfg.sourcesPlaying===false)return 0;
    const sources=rotated_sources(cfg).filter(source=>{
        if(!source.amplitude)return false;
        if(!domain)return true;
        const p=world_cell(source,domain),i=cell_index(p.x,p.y,domain);return i>=0&&domain.mask[i]&&(!domain.interior||wall_clearance(source,domain)>0);
    });
    const rates=sources.map(s=>s.frequency*s.phase_multiplier/cfg.steps).filter(rate=>Math.abs(rate-Math.round(rate))>1e-12);
    const pulsePeriod=cfg.sourcePulsing&&sources.length?cfg.pulseOnSteps+cfg.pulseOffSteps:1;
    if(!rates.length&&pulsePeriod===1)return 0;
    for(let period=Math.max(2,pulsePeriod);period<=maximum;period+=pulsePeriod)if(rates.every(rate=>Math.abs(period*rate-Math.round(period*rate))<=1e-7))return period;
    return null;
}
export function loop_errors(m){
    return {
        rms:Math.max(m.displacementRmsError/Math.max(m.rmsDisplacement,1e-5),m.velocityRmsError/Math.max(m.rmsVelocity,1e-5)),
        peak:Math.max(m.displacementMaxError/Math.max(m.peakDisplacement,1e-5),m.velocityMaxError/Math.max(m.peakVelocity,1e-5))
    };
}
export function matches_loop(m,tolerance=.001){const e=loop_errors(m);return Number.isFinite(e.rms)&&Number.isFinite(e.peak)&&e.rms<=tolerance&&e.peak<=10*tolerance;}
export function pixel_errors(a,b){
    let sum=0,peak=0,count=0;
    for(let i=0;i<a.length;i++)if(i%4!==3){const d=Math.abs(a[i]-b[i])/255;sum+=d*d;peak=Math.max(peak,d);count++;}
    return {rms:Math.sqrt(sum/Math.max(1,count)),peak};
}
function pixels(system){const gl=system.gl,data=new Uint8Array(gl.canvas.width*gl.canvas.height*4);gl.readPixels(0,0,gl.canvas.width,gl.canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;}
function signature(m){return [m.rmsDisplacement,m.rmsVelocity,m.peakDisplacement,m.peakVelocity];}
function signature_match(a,b,tolerance){return a.every((v,i)=>Math.abs(v-b[i])<=tolerance*Math.max(Math.abs(v),Math.abs(b[i]),1e-5));}
export async function find_particle_loop(system,cfg,{maxPeriod=300,maxSteps=20000,maxMilliseconds=60000,tolerance=.001,signal,onProgress=()=>{},view=cfg}={}){
    if(!Number.isInteger(maxPeriod)||maxPeriod<2||maxPeriod>18000)throw new Error('Choose a maximum loop length from 2 to 18000 frames.');
    if(!Number.isInteger(maxSteps)||maxSteps<16||maxSteps>1000000)throw new Error('Choose a search budget from 16 to 1,000,000 steps.');
    if(!Number.isFinite(maxMilliseconds)||maxMilliseconds<1000||maxMilliseconds>300000)throw new Error('Choose a search time from 1 to 300 seconds.');
    if(!Number.isFinite(tolerance)||tolerance<.00001||tolerance>.01)throw new Error('Choose a loop tolerance from 0.00001 to 0.01.');
    const began=performance.now(),points=new Set();let work=0,furthest=0,lastYield=began,stage='Preparing simulation',success=false,result,worstError=0;
    function check(){signal?.throwIfAborted();if(system.gl?.isContextLost?.())throw new Error('The graphics context was lost while searching. Try a smaller grid.');if(typeof document!=='undefined'&&document.hidden)throw new Error('Keep this tab visible while searching for a loop.');if(work>=maxSteps||performance.now()-began>maxMilliseconds)throw new Error('No suitable loop found within the search limit. Try a longer search, more damping, or a longer maximum loop.');}
    function report(){onProgress({stage,step:furthest,workSteps:work,maxSteps,elapsed:performance.now()-began,maxMilliseconds,error:worstError});}
    async function yield_task(force=false){check();if(force||performance.now()-lastYield>12){report();await new Promise(resolve=>setTimeout(resolve,0));lastYield=performance.now();check();}}
    async function advance(count){for(let left=count;left>0;){check();const n=Math.min(8,left,maxSteps-work);system.advance(n);work+=n;left-=n;furthest=Math.max(furthest,system.step);await yield_task();}}
    function point(){const p=system.checkpoint();points.add(p);return p;}
    function release(p){if(points.delete(p))system.release_checkpoint(p);}
    async function confirm(period){let previous=point();try{for(let i=0;i<3;i++){await advance(period);const m=system.measure(previous);worstError=loop_errors(m).rms;if(!matches_loop(m,tolerance))return false;release(previous);previous=point();}return true;}finally{release(previous);}}
    async function verify(period){
        stage='Verifying displacement and velocity';await yield_task(true);
        const start=point();let startB,a=start,b,peak=0,motion=0,maxError=0,keep=false;
        try{
            await advance(period);startB=point();b=startB;
            for(let frame=0;frame<=period;frame++){
                system.restore_checkpoint(a);const metrics=system.measure(b),errors=loop_errors(metrics);
                peak=Math.max(peak,metrics.peakDisplacement);maxError=Math.max(maxError,errors.rms);worstError=errors.rms;
                if(metrics.peakDisplacement>=9990||metrics.peakVelocity>=9990)throw new Error('The simulation is reaching its numeric limits. Reduce source amplitude, reflection power, or rule gain before searching.');
                if(!matches_loop(metrics,tolerance))return null;
                if(frame%Math.max(1,Math.floor(period/12))===0)motion=Math.max(motion,loop_errors(system.measure(start)).rms);
                if(frame<period){await advance(1);const nextA=point();if(a!==start)release(a);a=nextA;system.restore_checkpoint(b);await advance(1);const nextB=point();if(b!==startB)release(b);b=nextB;}
                await yield_task();
            }
            if(motion<.005)throw new Error('The simulation has settled to a static or nearly static image. No moving loop was found.');
            if(a!==start)release(a);if(b!==startB)release(b);a=start;b=startB;
            const range={minOverride:cfg.minOverride??0,maxOverride:cfg.maxOverride??Math.max(peak,1e-6)},renderView={...view,...range};
            stage='Checking the rendered loop';await yield_task(true);
            const phases=[...new Set([0,1,period-1,...Array.from({length:12},(_,i)=>Math.floor(i*period/12))])].filter(n=>n<period).sort((x,y)=>x-y);
            let previous=0,firstImage=null,visibleMotion=0,visibleRms=0;
            for(const phase of phases){
                system.restore_checkpoint(a);await advance(phase-previous);const nextA=point();if(a!==start)release(a);a=nextA;system.draw(renderView);const image=pixels(system);
                if(!firstImage)firstImage=image;else{const change=pixel_errors(firstImage,image);visibleMotion=Math.max(visibleMotion,change.peak);visibleRms=Math.max(visibleRms,change.rms);}
                system.restore_checkpoint(b);await advance(phase-previous);const nextB=point();if(b!==startB)release(b);b=nextB;system.draw(renderView);const visual=pixel_errors(image,pixels(system));
                if(visual.rms>2/255||visual.peak>12/255)return null;
                previous=phase;await yield_task();
            }
            if(visibleMotion<2/255||visibleRms<.00001)throw new Error('The selected colors and view produce a static or nearly static image. No visible moving loop was found.');
            system.restore_checkpoint(start);const snapshot=system.snapshot();keep=true;
            return {startStep:start.step,startFrame:start.step+1,frames:period,sourceStep:start.sourceStep,checkpoint:start,snapshot,range,error:maxError};
        }finally{if(a!==start)release(a);if(b&&b!==startB)release(b);if(startB)release(startB);if(!keep)release(start);}
    }
    try{
        check();system.reset({...cfg,step:0,sourceStep:0});
        if(!system.domain.active)throw new Error('The boundary contains no active cells. Increase the grid size or adjust its dimensions.');
        const after=Math.max(cfg.source_history?.at(-1)?.step||0,cfg.domain_history?.at(-1)?.step||0);
        if(after>=maxSteps)throw new Error('The last source or simulation view change is beyond the search budget. Increase Search steps.');
        await advance(after);stage='Looking for a repeating state';await yield_task(true);
        const period=source_period(cfg,maxPeriod,system.domain);
        if(period===null)throw new Error('No common source period fits the maximum loop length. Increase it or use source frequencies with a shorter common period.');
        if(period){
            let previous=point(),streak=0,cycles=0;
            try{for(;;){
                await advance(period);cycles++;const m=system.measure(previous);worstError=loop_errors(m).rms;streak=matches_loop(m,tolerance)?streak+1:0;release(previous);previous=point();
                if(streak>=3){result=await verify(period);if(result)break;streak=0;release(previous);previous=point();stage='Continuing search';}
                // Check longer recurrences as well as the shortest source period.
                if(cycles%12===0&&period*2<=maxPeriod){for(let multiple=2;multiple<=Math.min(4,Math.floor(maxPeriod/period));multiple++){if(await confirm(period*multiple)){result=await verify(period*multiple);if(result)break;}}if(result)break;release(previous);previous=point();streak=0;}
                await yield_task();
            }}finally{release(previous);}
        }else{
            // Unforced or constant-force motion has no known clock. Small global
            // fingerprints propose periods; full-grid verification decides acceptance.
            const history=[],cooldown=new Map();
            for(;;){
                const values=signature(system.measure());history.push({step:system.step,values});while(history.length&&system.step-history[0].step>maxPeriod)history.shift();
                const candidate=[...history].reverse().find(item=>{const p=system.step-item.step;return p>=2&&(cooldown.get(p)||0)<=work&&signature_match(values,item.values,tolerance*4);});
                if(candidate){const p=system.step-candidate.step;if(await confirm(p)){result=await verify(p);if(result)break;}cooldown.set(p,work+maxPeriod);history.length=0;stage='Continuing search';}
                await advance(1);await yield_task();
            }
        }
        check();success=true;report();return result;
    }finally{for(const p of points)if(!success||p!==result?.checkpoint)system.release_checkpoint(p);}
}
