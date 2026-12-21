import { source_playing_at, source_step_at } from './cellular.js';
import { same_domain_view } from './domain.js';
export function start_step(value,fallback) {
    const step=value===''||value===null||value===undefined?fallback:Number(value);
    if(!Number.isSafeInteger(step)||step<0||step>1e9)throw new Error('Start at Step must be a whole number from 0 to 1,000,000,000.');
    return step;
}
// Reconstruct from initial values, keeping recorded events only through the
// chosen step. The current framing is retained when an open Wave grid follows it.
export function particle_at_step(configuration,step) {
    step=start_step(step,configuration.step);
    const cfg=structuredClone(configuration);
    if(step===cfg.step)return cfg;
    delete cfg.snapshot;
    cfg.sourcesPlaying=source_playing_at(cfg,step);
    cfg.source_history=(cfg.source_history||[]).filter(event=>event.step<=step);
    cfg.step=step;cfg.sourceStep=source_step_at(cfg,step);
    const history=(cfg.domain_history||[]).filter(event=>event.step<=step);
    if(history.length&&cfg.domain_view&&!same_domain_view(history.at(-1).view,cfg.domain_view)){
        if(history.at(-1).step===step)history[history.length-1]={step,view:structuredClone(cfg.domain_view)};
        else history.push({step,view:structuredClone(cfg.domain_view)});
    }
    cfg.domain_history=history;
    return cfg;
}
export function document_at_step(document,step) {
    const copy=structuredClone(document);
    if(copy.mode==='particles')copy.particles=particle_at_step(copy.particles,step);
    return copy;
}
