// Cell responses operate on simulation state; color limits remain display-only.
export const RULE_DEFAULTS = {
    updateModel:'wave', directOperation:'replace', cellularStepSize:1, kernelScaling:'wave',
    cellResponse:'linear', responseThreshold:.5, responseLower:.5, responseUpper:1.5,
    onValue:1, offValue:0, activeThreshold:.5, birthCounts:[3], survivalCounts:[2,3],
    valueHandling:'none', valueMin:0, valueMax:1, resetBelow:false, resetAbove:true, resetValue:0,
    boundaryResponse:'reflect', fixedOutsideValue:0
};
export const RULE_KEYS=Object.keys(RULE_DEFAULTS);
export const UPDATE_MODELS=['wave','direct'];
export const KERNEL_SCALINGS=['wave','raw','unit-sum'];
export const CELL_RESPONSES=['linear','threshold','band-pass','birth-survival'];
export const VALUE_HANDLINGS=['none','clamp','wrap','reset'];
export const BOUNDARY_RESPONSES=['reflect','absorb','fixed'];
function number(value,name,min=-1e12,max=1e12){if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw new Error(`${name} must be a finite number between ${min} and ${max}.`);}
export function parse_counts(value) {
    const counts=typeof value==='string'?(value.trim()?value.split(',').map(s=>s.trim()):[]):value;
    if(!Array.isArray(counts)||counts.some(n=>!['number','string'].includes(typeof n)||n===''||!Number.isInteger(Number(n))||Number(n)<0||Number(n)>224))throw new Error('Neighbor counts must be comma-separated whole numbers from 0 to 224, or empty for none.');
    return [...new Set(counts.map(Number))].sort((a,b)=>a-b);
}
export function validate_rules(cfg) {
    for(const [key,options]of Object.entries({updateModel:UPDATE_MODELS,directOperation:['replace','accumulate'],kernelScaling:KERNEL_SCALINGS,cellResponse:CELL_RESPONSES,valueHandling:VALUE_HANDLINGS,boundaryResponse:BOUNDARY_RESPONSES}))if(!options.includes(cfg[key]))throw new Error(`Unknown ${key}.`);
    for(const key of ['responseThreshold','responseLower','responseUpper','activeThreshold'])number(cfg[key],key);
    for(const key of ['onValue','offValue','valueMin','valueMax','resetValue','fixedOutsideValue'])number(cfg[key],key,-10000,10000);
    number(cfg.cellularStepSize,'Step size',0,1000);
    if(cfg.responseLower>cfg.responseUpper)throw new Error('Response lower limit must not exceed the upper limit.');
    if(['clamp','wrap'].includes(cfg.valueHandling)&&cfg.valueMin>=cfg.valueMax)throw new Error('Value minimum must be less than its maximum.');
    if(cfg.valueHandling==='reset'&&cfg.resetBelow&&cfg.resetAbove&&cfg.valueMin>cfg.valueMax)throw new Error('Reset lower limit must not exceed the upper limit.');
    for(const key of ['resetBelow','resetAbove'])if(typeof cfg[key]!=='boolean')throw new Error(`Invalid ${key}.`);
    cfg.birthCounts=parse_counts(cfg.birthCounts);cfg.survivalCounts=parse_counts(cfg.survivalCounts);
    return cfg;
}
export function cell_response(sum,current,activeCount,cfg) {
    if(cfg.cellResponse==='linear')return sum;
    let on;
    if(cfg.cellResponse==='threshold')on=sum>=cfg.responseThreshold;
    else if(cfg.cellResponse==='band-pass')on=sum>=cfg.responseLower&&sum<=cfg.responseUpper;
    else on=(current>cfg.activeThreshold?cfg.survivalCounts:cfg.birthCounts).includes(activeCount);
    return on?cfg.onValue:cfg.offValue;
}
export function handle_value(value,cfg) {
    if(cfg.valueHandling==='clamp')value=Math.max(cfg.valueMin,Math.min(cfg.valueMax,value));
    else if(cfg.valueHandling==='wrap'){
        const range=cfg.valueMax-cfg.valueMin;value=((value-cfg.valueMin)%range+range)%range+cfg.valueMin;
    }else if(cfg.valueHandling==='reset'&&((cfg.resetBelow&&value<cfg.valueMin)||(cfg.resetAbove&&value>cfg.valueMax)))value=cfg.resetValue;
    return Number.isNaN(value)?0:Math.max(-10000,Math.min(10000,value));
}
export function direct_value(sum,current,count,force,cfg,attenuation=1) {
    const response=cell_response(sum,current,count,cfg);
    return handle_value(((cfg.directOperation==='accumulate'?current+cfg.cellularStepSize*response:response)+force)*attenuation,cfg);
}
