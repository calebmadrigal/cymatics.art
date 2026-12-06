import { default_config, grid_domain, cell_world } from './cellular.js';
import { RULE_DEFAULTS } from './rules.js';
export const CELLULAR_PRESETS=[['life','Game of Life (B3/S23)'],['hex_func27l','hex_func27l.py']];
// Presets include the scene and view so loading one demonstrates the rule immediately.
export function cellular_preset(name,current=default_config()) {
    if(!CELLULAR_PRESETS.some(([id])=>id===name))throw new Error('Unknown cellular preset.');
    const cfg={...current,...structuredClone(RULE_DEFAULTS),updateModel:'direct',kernelScaling:'raw',boundaryResponse:'fixed',fixedOutsideValue:0,
        directOperation:'replace',playing:current.playing,waves_list:[],sourcesPlaying:false,sourcePulsing:false,source_history:[],step:0,sourceStep:0,
        walls_list:[],starting_points:[],defaultValue:0,domain_view:null,domain_history:[],boundaryCenterX:0,boundaryCenterY:0,boundaryPoints:[],
        resonatorRotationDegrees:0,rotationDegrees:0,xCenter:0,yCenter:0,smoothing:0,minOverride:0,colorMap:'gray',reverseColor:false,invertColor:false,
        colorStart:0,colorCycles:1,hueShiftDegrees:0,saturationPercent:0,luminosityPercent:0,backgroundColor:'#000000',boundaryBorderWidth:0,damping:0,coupling:1,cellRule:'Custom'};
    delete cfg.snapshot;
    if(name==='life'){
        Object.assign(cfg,{cellShape:'square',gridWidth:96,gridHeight:96,boundary:'None',radius:8,kernelWidth:3,kernelHeight:3,custom_kernel:[1,1,1,1,0,1,1,1,1],cellResponse:'birth-survival',birthCounts:[3],survivalCounts:[2,3],onValue:1,offValue:0,activeThreshold:.5,maxOverride:1,yHeight:16,speed:12});
        cfg.domain_view={xCenter:0,yCenter:0,yHeight:16,aspect:1,rotationDegrees:0};
        const d=grid_domain(cfg),points=[[41,40],[42,41],[40,42],[41,42],[42,42],[30,54],[31,54],[32,54],[56,48],[57,48],[56,49],[57,49]];
        cfg.starting_points=points.map(([x,y])=>({...cell_world(x,y,d),value:1}));
    }else{
        Object.assign(cfg,{cellShape:'hexagon',gridWidth:908,gridHeight:908,boundary:'Hexagon',radius:9,boundaryRotationDegrees:90,kernelRadius:1,custom_hex_kernel:Array(7).fill(1),cellResponse:'linear',valueHandling:'reset',valueMin:0,valueMax:1000,resetAbove:true,resetBelow:false,resetValue:0,maxOverride:900,yHeight:7.4,speed:30});
        const cell=9/448,points=[{x:0,y:0,value:900}];
        for(const distance of [20,40,60])for(const [q,r]of [[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]])points.push({x:distance*(q+r/2)*cell,y:distance*r*Math.sqrt(3)/2*cell,value:900});
        cfg.starting_points=points;
    }
    return cfg;
}
