import { RULE_DEFAULTS, validate_rules, direct_value } from './rules.js';
import { validate_domain_view, validate_domain_history, open_domain_layout } from './domain.js';
import { validate_outline } from './shapes.js';
// Continuous-valued cellular waves on square or hexagonal lattices. The browser runs the
// same update on the GPU; this reference is also used for numerical checks.
import { validate_walls, build_wall_domain, wall_clearance, first_wall_hit, reflect_wall_path } from './walls.js';
import { TAU, rotate_point, boundary_geometry, inside_boundary, reflect_boundary_path } from './geometry.js';
export { TAU, rotate_point, boundary_geometry, inside_boundary, screen_to_world, boundary_view_bounds, boundary_fully_visible, crop_view_config, linked_dimensions } from './geometry.js';
export const MAX_SOURCES = 32;
export const MAX_POINTS = 4096;
export const STATE_LIMIT = 10000;
export const BOUNDARIES = ['None', 'Circle', 'Ellipse', 'Binary Split', 'Triangle', 'Square', 'Rectangle', 'Pentagon', 'Pentagram', 'Hexagon', 'Hexagram', 'Septagon', 'Octagon', '9-sides', '10-sides', '11-sides', '12-sides', 'Heart', 'Custom', 'Freehand'];
export const CELL_RULES = ['Circular ripples', 'Soft Gaussian waves', 'Cardinal waves', 'Diagonal waves', 'Horizontal waves', 'Vertical waves', 'Gaussian diffusion', 'Mexican hat waves', 'Custom'];

export function default_config() {
    const cfg = {
        ...structuredClone(RULE_DEFAULTS),
        app: 'Cymatics.art/Particles', version: 1, playing: true, advanced: false,
        numResonators: 1, distance: 0, amplitude: 1, frequency: 1, phase_multiplier: -1,
        sourcesPlaying: true, sourcePulsing: true, pulseOnSteps: 60, pulseOffSteps: 120, source_history: [], sourceStep: 0,
        waves_list: [],
        resonatorRotationDegrees: 0, speed: 60, steps: 60, sourceRadius: 1.5,
        boundary: 'Rectangle', radius: 9, sides: 7, boundaryWidth: 20, boundaryHeight: 12.36, boundaryRotationDegrees: 0,
        boundaryCenterX: 0, boundaryCenterY: 0, boundaryPoints: [],
        walls_list: [], reflectionPower: 100, gridWidth: 512, gridHeight: 512,
        defaultValue: 0, starting_points: [], domain_view: null, domain_history: [],
        cellShape: 'square', cellRule: 'Circular ripples', kernelWidth: 5, kernelHeight: 5, kernelRadius: 1,
        custom_hex_kernel: preset_hex_kernel('Circular ripples', 1),
        custom_kernel: preset_kernel('Circular ripples', 5, 5), coupling: 1, damping: 0.006,
        smoothing: 75, minOverride: 0, maxOverride: 1, rotationDegrees: 0,
        backgroundColor: '#0e1116', boundaryBorderColor: '#000000', boundaryBorderWidth: 2, colorMap: 'gnuplot2', reverseColor: true, invertColor: false,
        colorStart: 0, colorCycles: 1, hueShiftDegrees: 0, saturationPercent: 0, luminosityPercent: 0,
        xCenter: 0, yCenter: 0, yHeight: 18, step: 0
    };
    cfg.waves_list = generate_sources(cfg);
    return cfg;
}

export function finite(value, name, min = -1e6, max = 1e6, integer = false) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw new Error(`${name} must be ${integer ? 'an integer' : 'a finite number'} between ${min} and ${max}.`);
    return value;
}

export function validate_grid_size(value, name) {
    if(!Number.isSafeInteger(value) || value<16) throw new Error(`${name} must be a whole number of at least 16 cells.`);
    return value;
}

export function validate_source(r) {
    if (!r || typeof r !== 'object') throw new Error('Invalid wave source.');
    return { x: finite(r.x, 'X'), y: finite(r.y, 'Y'), amplitude: finite(r.amplitude, 'Amplitude', -1000, 1000), frequency: finite(r.frequency, 'Frequency', 0, 1000), phase_multiplier: finite(r.phase_multiplier, 'Phase multiplier', -1000, 1000), phase_offset: finite(r.phase_offset, 'Phase offset', 0, TAU), waveform: 'sine' };
}

export function validate_point(p) {
    if (!p || typeof p !== 'object') throw new Error('Invalid starting point.');
    return { x: finite(p.x, 'X'), y: finite(p.y, 'Y'), value: finite(p.value, 'Starting value', -STATE_LIMIT, STATE_LIMIT) };
}

export function validate_config(input) {
    if (!input || input.app !== 'Cymatics.art/Particles' || input.version !== 1) throw new Error('Please open a Cymatics.art/Particles configuration. The wave-equation app uses a different simulation.');
    const cfg = default_config();
    for (const key of Object.keys(cfg)) if (Object.hasOwn(input, key)) cfg[key] = input[key];
    if(cfg.updateModel==='direct'&&!Object.hasOwn(input,'kernelScaling'))cfg.kernelScaling='raw';
    if(cfg.updateModel==='direct'&&!Object.hasOwn(input,'boundaryResponse'))cfg.boundaryResponse='fixed';
    validate_rules(cfg);
    // Earlier particle configurations only had the individual-source list.
    if (!Object.hasOwn(input, 'advanced') && Object.hasOwn(input, 'waves_list')) cfg.advanced = true;
    // Existing files predate pulsing: keep their original uninterrupted source drive.
    if (!Object.hasOwn(input, 'sourcePulsing')) cfg.sourcePulsing = false;
    if (!Object.hasOwn(input, 'pulseOnSteps')) cfg.pulseOnSteps = Math.max(1, Math.round(cfg.speed));
    if (!Object.hasOwn(input, 'pulseOffSteps')) cfg.pulseOffSteps = 2 * cfg.pulseOnSteps;
    for (const key of ['playing', 'advanced', 'sourcesPlaying', 'sourcePulsing', 'reverseColor', 'invertColor']) if (typeof cfg[key] !== 'boolean') throw new Error(`Invalid ${key}.`);
    if (!['square','hexagon'].includes(cfg.cellShape)) throw new Error('Unknown cell shape.');
    if (!BOUNDARIES.includes(cfg.boundary) || !CELL_RULES.includes(cfg.cellRule)) throw new Error('Unknown boundary or cellular rule.');
    for (const key of ['resonatorRotationDegrees', 'boundaryRotationDegrees', 'rotationDegrees']) finite(cfg[key], key, -36000, 36000);
    finite(cfg.radius, 'Radius', .001, 10000); finite(cfg.sides, 'Sides', 3, 128, true);
    finite(cfg.boundaryWidth, 'Boundary width', .001, 10000); finite(cfg.boundaryHeight, 'Boundary height', .001, 10000);
    finite(cfg.boundaryCenterX, 'Boundary center X'); finite(cfg.boundaryCenterY, 'Boundary center Y');
    cfg.boundaryPoints=cfg.boundary==='Freehand'?validate_outline(cfg.boundaryPoints):[];
    validate_grid_size(cfg.gridWidth, 'Grid X'); validate_grid_size(cfg.gridHeight, 'Grid Y');
    if(!Number.isSafeInteger(cfg.gridWidth*cfg.gridHeight*4)) throw new Error('Grid dimensions exceed the numeric array capacity.');
    finite(cfg.numResonators, 'Number of wave sources', 1, MAX_SOURCES, true);
    finite(cfg.distance, 'Distance from center', 0, 10000); finite(cfg.amplitude, 'Amplitude', -1000, 1000);
    finite(cfg.frequency, 'Frequency', 0, 1000); finite(cfg.phase_multiplier, 'Phase multiplier', -1000, 1000);
    finite(cfg.reflectionPower, 'Reflection power', 0, Number.MAX_VALUE);
    finite(cfg.speed, 'Speed', .1, 240); finite(cfg.steps, 'Phase steps', 1, 10000, true); finite(cfg.sourceRadius, 'Source radius', 0, 12);
    finite(cfg.pulseOnSteps, 'On for steps', 1, 1e9, true); finite(cfg.pulseOffSteps, 'Off for steps', 1, 1e9, true);
    finite(cfg.defaultValue, 'Default starting value', -STATE_LIMIT, STATE_LIMIT);
    finite(cfg.kernelRadius, 'Kernel radius', 0, 7, true);
    finite(cfg.kernelWidth, 'Kernel width', 1, 15, true); finite(cfg.kernelHeight, 'Kernel height', 1, 15, true);
    finite(cfg.coupling, 'Coupling', 0, 2); finite(cfg.damping, 'Damping', 0, 1); finite(cfg.smoothing, 'Smoothing', 0, 100);
    finite(cfg.xCenter, 'Center X'); finite(cfg.yCenter, 'Center Y'); finite(cfg.yHeight, 'View height', .0001, 100000);
    finite(cfg.step, 'Step', 0, 1e9, true);
    if (!Array.isArray(cfg.source_history) || cfg.source_history.length > 10000) throw new Error('Invalid wave source playback history.');
    cfg.source_history = cfg.source_history.map((event, i, list) => {
        if (!event || typeof event.playing !== 'boolean' || (i === 0 && event.step !== 0) || (i > 0 && event.step <= list[i-1].step)) throw new Error('Invalid wave source playback history.');
        return { step: finite(event.step, 'Source event step', 0, 1e9, true), playing: event.playing };
    });
    if (cfg.source_history.length && cfg.source_history.at(-1).playing !== cfg.sourcesPlaying) throw new Error('Source playback history must match its current mode.');
    if (!Object.hasOwn(input, 'sourceStep')) cfg.sourceStep = source_step_at(cfg, cfg.step);
    finite(cfg.sourceStep, 'Source step', 0, cfg.step, true);
    for (const key of ['minOverride', 'maxOverride']) if (cfg[key] !== null) finite(cfg[key], key, key === 'minOverride' ? -1e20 : 0, 1e20);
    if (cfg.minOverride !== null && cfg.maxOverride !== null && cfg.minOverride >= cfg.maxOverride) throw new Error('Min Override must be less than Max Override.');
    if (typeof cfg.backgroundColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(cfg.backgroundColor)) throw new Error('Background Color must be a six-digit hex color.');
    finite(cfg.boundaryBorderWidth, 'Boundary Border Width', 0, Number.MAX_VALUE);
    if (typeof cfg.boundaryBorderColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(cfg.boundaryBorderColor)) throw new Error('Boundary Border Color must be a six-digit hex color.');
    if (typeof cfg.colorMap !== 'string') throw new Error('Invalid color map.');
    finite(cfg.colorStart, 'Color start', 0, 255); finite(cfg.colorCycles, 'Color cycles', 0.01, 100);
    finite(cfg.hueShiftDegrees, 'Hue shift', -360, 360); finite(cfg.saturationPercent, 'Saturation', -100, 100); finite(cfg.luminosityPercent, 'Luminosity', -100, 100);
    if (!Array.isArray(cfg.waves_list) || cfg.waves_list.length > MAX_SOURCES) throw new Error(`Use at most ${MAX_SOURCES} wave sources.`);
    cfg.waves_list = cfg.waves_list.map(validate_source);
    cfg.walls_list = validate_walls(cfg.walls_list);
    if (!Array.isArray(cfg.starting_points) || cfg.starting_points.length > MAX_POINTS) throw new Error(`Use at most ${MAX_POINTS} starting points.`);
    cfg.starting_points = cfg.starting_points.map(validate_point);
    if (!Array.isArray(cfg.custom_kernel) || cfg.custom_kernel.length !== cfg.kernelWidth * cfg.kernelHeight) throw new Error('The custom kernel must have exactly Width × Height values.');
    cfg.custom_kernel = cfg.custom_kernel.map(v => finite(v, 'Kernel value', -1000, 1000));
    if (!Array.isArray(cfg.custom_hex_kernel) || cfg.custom_hex_kernel.length !== 1+3*cfg.kernelRadius*(cfg.kernelRadius+1)) throw new Error('The hexagonal kernel must have exactly 1 + 3 × radius × (radius + 1) values.');
    cfg.custom_hex_kernel = cfg.custom_hex_kernel.map(v => finite(v, 'Hexagonal kernel value', -1000, 1000));
    if(cfg.kernelScaling==='unit-sum'&&Math.abs(kernel_values(cfg).reduce((sum,v)=>sum+v,0))<1e-12)throw new Error('Unit-sum scaling needs a kernel with a nonzero sum.');
    cfg.domain_view=validate_domain_view(cfg.domain_view);cfg.domain_history=cfg.updateModel==='direct'?[]:validate_domain_history(cfg.domain_history,cfg.domain_view);
    if (input.snapshot !== undefined) {
        const s = input.snapshot,layout=open_domain_layout(cfg),width=layout?.width??cfg.gridWidth,height=layout?.height??cfg.gridHeight;
        if (!s || s.width !== width || s.height !== height || typeof s.data !== 'string' || s.data.length !== Math.ceil(width * height * 8 / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s.data)) throw new Error('Invalid simulation snapshot.');
        decode_snapshot(s); cfg.snapshot = { width: s.width, height: s.height, data: s.data };
    }
    return cfg;
}

// Basic layouts retain the same radial arrangement as the wave-equation app.
export function generate_sources(cfg) {
    return Array.from({ length: cfg.numResonators }, (_, i) => ({
        x: cfg.numResonators === 1 ? 0 : cfg.distance * Math.cos(TAU*i/cfg.numResonators),
        y: cfg.numResonators === 1 ? 0 : cfg.distance * Math.sin(TAU*i/cfg.numResonators),
        amplitude: cfg.amplitude, frequency: cfg.frequency, phase_multiplier: cfg.phase_multiplier, phase_offset: 0, waveform: 'sine'
    }));
}

export function source_playing_at(cfg, step) {
    let playing = cfg.sourcesPlaying ?? true;
    for (const event of cfg.source_history || []) { if (event.step > step) break; playing = event.playing; }
    return playing;
}

// Gate force with the simulation clock; automatic off intervals do not stop phase.
export function source_pulse_at(cfg, step) {
    return !cfg.sourcePulsing || step % (cfg.pulseOnSteps + cfg.pulseOffSteps) < cfg.pulseOnSteps;
}
export function source_force_at(cfg, step) { return source_playing_at(cfg, step) && source_pulse_at(cfg, step); }

export function source_step_at(cfg, step) {
    const history = cfg.source_history || [];
    if (!history.length) return cfg.sourcesPlaying === false ? 0 : step;
    let clock = 0, previous = 0, playing = history[0].playing;
    for (const event of history) {
        if (event.step > step) break;
        if (playing) clock += event.step - previous;
        previous = event.step; playing = event.playing;
    }
    return clock + (playing ? step - previous : 0);
}

export function record_source_toggle(cfg, step, playing) {
    const history = cfg.source_history.length ? cfg.source_history.filter(event => event.step <= step) : [{ step: 0, playing: cfg.sourcesPlaying }];
    const event = { step, playing };
    if (history.at(-1).step === step) history[history.length-1] = event; else history.push(event);
    return history;
}

export function preset_kernel(rule, width, height) {
    const radius = Math.max(1, Math.min(width, height) / 2), sigma = rule === 'Soft Gaussian waves' ? Math.max(width, height) / 2 : Math.max(0.75, Math.min(width, height) / 4);
    const values = Array.from({ length: width * height }, (_, i) => {
        const x = i % width - Math.floor(width / 2), y = Math.floor(i / width) - Math.floor(height / 2), d2 = x*x + y*y;
        if (!d2) return 0;
        if (rule === 'Cardinal waves') return Math.abs(x) + Math.abs(y) === 1 ? 1 : 0;
        if (rule === 'Diagonal waves') return Math.abs(x) === 1 && Math.abs(y) === 1 ? 1 : 0;
        if (rule === 'Horizontal waves') return y === 0 ? Math.exp(-x*x / (2*sigma*sigma)) : 0;
        if (rule === 'Vertical waves') return x === 0 ? Math.exp(-y*y / (2*sigma*sigma)) : 0;
        if (rule === 'Mexican hat waves') return (1 - d2 / (2*sigma*sigma)) * Math.exp(-d2 / (2*sigma*sigma));
        if (rule === 'Circular ripples' && d2 > radius*radius) return 0;
        return Math.exp(-d2 / (2*sigma*sigma));
    });
    const center = Math.floor(height/2)*width + Math.floor(width/2);
    values[center] = -values.reduce((sum,v) => sum+v,0);
    return values;
}

export function resize_kernel(values, oldWidth, oldHeight, width, height) {
    return Array.from({ length: width * height }, (_, i) => {
        const x = i % width - Math.floor(width/2) + Math.floor(oldWidth/2), y = Math.floor(i/width) - Math.floor(height/2) + Math.floor(oldHeight/2);
        return x >= 0 && y >= 0 && x < oldWidth && y < oldHeight ? values[y*oldWidth+x] : 0;
    });
}

export const HEX_ROW_RATIO = Math.sqrt(3)/2;

// Axial q/r coordinates describe kernel rings; grid textures use odd-row offsets.
export function hex_kernel_cells(radius) {
    const cells=[];
    for(let r=-radius;r<=radius;r++) for(let q=Math.max(-radius,-r-radius);q<=Math.min(radius,-r+radius);q++) cells.push({q,r,index:cells.length});
    return cells;
}

export function preset_hex_kernel(rule,radius) {
    const cells=hex_kernel_cells(radius),sigma=rule==='Soft Gaussian waves'?Math.max(.75,radius):Math.max(.75,radius/2);
    const values=cells.map(({q,r})=>{
        const distance=Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r));if(!distance)return 0;
        const x=q+r/2,y=HEX_ROW_RATIO*r,d2=x*x+y*y,g=Math.exp(-d2/(2*sigma*sigma));
        if(rule==='Cardinal waves') return distance===1?1:0;
        if(rule==='Diagonal waves') return distance===1&&r!==0?1:0;
        if(rule==='Horizontal waves') return r===0?(radius===1?1:g):0;
        if(rule==='Vertical waves') return r!==0?(radius===1?1:g*Math.exp(-x*x/(2*sigma*sigma))):0;
        if(rule==='Mexican hat waves') return (1-d2/(2*sigma*sigma))*g;
        return radius===1?1:g;
    });
    const center=cells.findIndex(p=>p.q===0&&p.r===0);values[center]=-values.reduce((sum,v)=>sum+v,0);
    return values;
}

export function resize_hex_kernel(values,oldRadius,radius) {
    const previous=new Map(hex_kernel_cells(oldRadius).map((p,i)=>[p.q+','+p.r,values[i]]));
    return hex_kernel_cells(radius).map(p=>previous.get(p.q+','+p.r)??0);
}

export function kernel_dimensions(cfg) {
    return cfg.cellShape==='hexagon'?{width:2*cfg.kernelRadius+1,height:2*cfg.kernelRadius+1}:{width:cfg.kernelWidth,height:cfg.kernelHeight};
}

export function kernel_values(cfg) {
    return cfg.cellShape==='hexagon'?(cfg.cellRule==='Custom'?cfg.custom_hex_kernel:preset_hex_kernel(cfg.cellRule,cfg.kernelRadius)):(cfg.cellRule==='Custom'?cfg.custom_kernel:preset_kernel(cfg.cellRule,cfg.kernelWidth,cfg.kernelHeight));
}

export function kernel_neighbor(x,y,q,r,d) {
    return {x:x+q+(d.cellShape==='hexagon'?Math.floor((y+r)/2)-Math.floor(y/2):0),y:y+r};
}

export function kernel_weights(cfg) {
    const dimensions=kernel_dimensions(cfg),center=Math.floor(dimensions.height/2)*dimensions.width+Math.floor(dimensions.width/2);
    let values=kernel_values(cfg);
    if(cfg.cellShape==='hexagon') {
        const dense=new Array(dimensions.width*dimensions.height).fill(0);
        hex_kernel_cells(cfg.kernelRadius).forEach((p,i)=>{dense[(p.r+cfg.kernelRadius)*dimensions.width+p.q+cfg.kernelRadius]=values[i];});values=dense;
    }
    // Balanced preset centers leave a uniform field unchanged in either lattice.
    const sum=cfg.kernelScaling==='raw'?1:cfg.kernelScaling==='unit-sum'?values.reduce((s,v)=>s+v,0):values.reduce((s,v,i)=>s+(i===center?0:Math.abs(v)),0);
    return new Float32Array(values.map(v=>v/(sum||1)));
}

export function circle_points(count, radius, value, x = 0, y = 0) {
    finite(count, 'Point count', 1, 512, true); finite(radius, 'Circle radius', 0, 10000);
    return Array.from({ length: count }, (_, i) => validate_point({ x: x + radius*Math.cos(TAU*i/count), y: y + radius*Math.sin(TAU*i/count), value }));
}

export function grid_layout(cfg) {
    const geometry = boundary_geometry(cfg);
    const walls = geometry.kind === 1 ? geometry.edges.map(([a,b]) => {
        const dx = b.x-a.x, dy = b.y-a.y, length = Math.hypot(dx,dy), nx = dy/length, ny = -dx/length;
        return [nx, ny, nx*a.x+ny*a.y];
    }) : geometry.kind === 2 ? [[geometry.normal.x, geometry.normal.y, cfg.radius], [-geometry.normal.x, -geometry.normal.y, cfg.radius]] : [];
    const extentX = geometry.kind === 1 ? Math.max(...geometry.vertices.map(v => Math.abs(v.x))) : cfg.radius;
    const extentY = geometry.kind === 1 ? Math.max(...geometry.vertices.map(v => Math.abs(v.y))) : cfg.radius;
    const hex=cfg.cellShape==='hexagon',ratio=hex?HEX_ROW_RATIO:1;
    const cellSize = Math.max(2*extentX/(cfg.gridWidth-12), 2*extentY/((cfg.gridHeight-12)*ratio)),rowStep=cellSize*ratio;
    const midRow=Math.floor(cfg.gridHeight/2),midColumn=Math.floor(cfg.gridWidth/2);
    const minX=hex?-(midColumn+.5+.5*(midRow&1))*cellSize:-cfg.gridWidth*cellSize/2;
    const minY=hex?-(midRow+.5)*rowStep:-cfg.gridHeight*cellSize/2;
    const layout=open_domain_layout(cfg)||{width:cfg.gridWidth,height:cfg.gridHeight,cellSize,rowStep,minX,minY,worldWidth:(cfg.gridWidth+(hex?.5:0))*cellSize,worldHeight:hex?(cfg.gridHeight-1)*rowStep+2*cellSize/Math.sqrt(3):cfg.gridHeight*cellSize,openPadding:0};
    return {...layout,cellShape:cfg.cellShape||'square',geometry,walls};
}

export function grid_domain(cfg) {
    const layout=grid_layout(cfg),{geometry,walls}=layout,ratio=cfg.cellShape==='hexagon'?HEX_ROW_RATIO:1,hex=cfg.cellShape==='hexagon';
    const domain={...layout,mask:new Uint8Array(layout.width*layout.height),info:new Float32Array(layout.width*layout.height*4),active:0};
    domain.interior=build_wall_domain(cfg.walls_list,domain,world_cell,cell_world,cfg);
    for (let y=0; y<domain.height; y++) for (let x=0; x<domain.width; x++) {
        const px = domain.minX+(x+.5+(hex?.5*(y&1):0))*domain.cellSize, py = domain.minY+(y+.5)*domain.rowStep, index = y*domain.width+x;
        let distance = 1e6;
        if(geometry.concave) {
            for(const [a,b] of geometry.edges) {
                const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((px-a.x)*dx+(py-a.y)*dy)/(dx*dx+dy*dy)));
                distance=Math.min(distance,Math.hypot(px-a.x-t*dx,py-a.y-t*dy)/domain.cellSize);
            }
            if(!inside_boundary({x:px,y:py},geometry,cfg.radius)) distance=-Math.max(distance,1e-5);
        } else for (const wall of walls) distance = Math.min(distance, (wall[2]-wall[0]*px-wall[1]*py)/domain.cellSize);
        const inner=domain.interior?wall_clearance({x:px,y:py},domain)/domain.cellSize:Infinity;
        const active = distance >= -1e-6 && inner>1e-6, offset = index*4;
        distance=Math.min(distance,inner);
        domain.mask[index] = active ? 1 : 0; domain.active += active ? 1 : 0;
        domain.info[offset] = active ? 1 : 0; domain.info[offset+1] = distance; domain.info[offset+3]=domain.interior?Math.min(inner,1e6):0;
        domain.info[offset+2] = Math.min(x,y*ratio,domain.width-1-x,(domain.height-1-y)*ratio);
    }
    return domain;
}

export function cell_world(x,y,d) { return {x:d.minX+(x+.5+(d.cellShape==='hexagon'?.5*(y&1):0))*d.cellSize,y:d.minY+(y+.5)*(d.rowStep||d.cellSize)}; }
export function world_cell(p,d,tieTolerance=0) {
    if(d.cellShape!=='hexagon') return {x:Math.floor((p.x-d.minX)/d.cellSize+tieTolerance),y:Math.floor((p.y-d.minY)/d.cellSize+tieTolerance)};
    const r=(p.y-d.minY)/d.rowStep-.5,q=(p.x-d.minX)/d.cellSize-.5-r/2,s=-q-r;
    let rq=Math.floor(q+.5+tieTolerance),rr=Math.floor(r+.5+tieTolerance),rs=Math.floor(s+.5+tieTolerance);
    const dq=Math.abs(rq-q),dr=Math.abs(rr-r),ds=Math.abs(rs-s);
    if(dq>dr+tieTolerance&&dq>ds+tieTolerance)rq=-rr-rs;else if(dr>ds+tieTolerance)rr=-rq-rs;
    return {x:rq+Math.floor(rr/2),y:rr};
}
export function cell_index(x,y,d) { return x>=0 && y>=0 && x<d.width && y<d.height ? y*d.width+x : -1; }
export function rotated_sources(cfg) { return cfg.waves_list.map(r => ({ ...r, ...rotate_point(r,cfg.resonatorRotationDegrees) })); }
export function source_drive(source, step, cfg) { return source.amplitude * Math.sin(TAU*step/cfg.steps*source.frequency*source.phase_multiplier + source.phase_offset); }

export function initial_state(cfg,d=grid_domain(cfg)) {
    const state = new Float32Array(d.width*d.height*4);
    for (let i=0; i<d.mask.length; i++) if (d.mask[i]) state[i*4] = cfg.defaultValue;
    for (const p of cfg.starting_points) {
        const cell = world_cell(p,d), index = cell_index(cell.x,cell.y,d);
        if (index >= 0 && d.mask[index]) state[index*4] = p.value;
    }
    return state;
}

export function reflected_sample(state,x,y,self,d,cfg,origin=null,speed=null) {
    if(cfg.boundaryResponse&&cfg.boundaryResponse!=='reflect'){
        const index=cell_index(x,y,d);
        if(index<0||!d.mask[index])return cfg.fixedOutsideValue;
        if(origin&&(d.interior||d.geometry.concave)&&first_wall_hit(origin,cell_world(x,y,d),d))return cfg.fixedOutsideValue;
        return state[index*4];
    }
    if(d.interior && origin && (d.geometry.concave||wall_clearance(origin,d)<=Math.hypot(cell_world(x,y,d).x-origin.x,cell_world(x,y,d).y-origin.y)+d.cellSize*.01)) {
        const path=reflect_wall_path(origin,cell_world(x,y,d),d,cfg.reflectionPower),cell=world_cell(path.point,d,1e-4),index=cell_index(cell.x,cell.y,d);
        if(path.exhausted)return self*path.gain;if(index<0)return 0;return (d.mask[index]?state[index*4]:self)*path.gain;
    }
    if(d.geometry.concave) {
        const path=reflect_boundary_path(origin||{x:0,y:0},cell_world(x,y,d),d.geometry,d.cellSize*1e-4);
        const cell=world_cell(path.point,d),index=cell_index(cell.x,cell.y,d);
        if(index<0) return 0;
        return (d.mask[index]?state[index*4]:self)*Math.min(cfg.reflectionPower/100,10000)**path.reflections;
    }
    let index = cell_index(x,y,d);
    if (index >= 0 && d.mask[index]) return state[index*4];
    if (!d.walls.length) {
        if(!d.openPadding)return 0;
        const cx=Math.max(0,Math.min(d.width-1,x)),cy=Math.max(0,Math.min(d.height-1,y)),offset=(cy*d.width+cx)*4;
        const p=cell_world(x,y,d),edge=cell_world(cx,cy,d),distance=Math.hypot(p.x-edge.x,p.y-edge.y)/d.cellSize;
        return cfg.cellRule==='Gaussian diffusion'?state[offset]:Math.max(-STATE_LIMIT,Math.min(STATE_LIMIT,state[offset]-distance*.8*state[offset+1]/(speed??wave_speed(cfg))));
    }
    let p = cell_world(x,y,d), gain = 1;
    for (let bounce=0; bounce<8; bounce++) {
        let distance = -Infinity, wall = null;
        for (const w of d.walls) { const delta = w[0]*p.x+w[1]*p.y-w[2]; if (delta>distance) { distance=delta; wall=w; } }
        if (distance <= 1e-7) break;
        p = { x:p.x-2*distance*wall[0], y:p.y-2*distance*wall[1] };
        gain *= Math.min(cfg.reflectionPower/100, 10000);
    }
    const cell = world_cell(p,d); index=cell_index(cell.x,cell.y,d);
    if (index<0) return 0;
    return (d.mask[index] ? state[index*4] : self) * gain;
}

export function wave_speed(cfg) {
    const weights=kernel_weights(cfg),dim=kernel_dimensions(cfg);let xx=0,yy=0,xy=0;
    for(let y=0;y<dim.height;y++)for(let x=0;x<dim.width;x++){
        const dx=x-Math.floor(dim.width/2),dy=y-Math.floor(dim.height/2),px=cfg.cellShape==='hexagon'?dx+dy/2:dx,py=cfg.cellShape==='hexagon'?dy*Math.sqrt(3)/2:dy,w=weights[y*dim.width+x];
        xx+=w*px*px;yy+=w*py*py;xy+=w*px*py;
    }
    const moment=(xx+yy+Math.sqrt((xx-yy)**2+4*xy*xy))/4;
    return Math.max(.05,.8*Math.sqrt(Math.max(0,cfg.coupling*moment)));
}

export function step_cpu(state, step, cfg, d=grid_domain(cfg)) {
    const speed=d.openPadding?wave_speed(cfg):0;
    const next = new Float32Array(state.length), weights=kernel_weights(cfg), dimensions=kernel_dimensions(cfg), sources=(source_force_at(cfg,step) ? rotated_sources(cfg) : []).map(r => ({ ...r, cell: world_cell(r,d), drive: source_drive(r,source_step_at(cfg,step)+1,cfg) }));
    for(let y=0;y<d.height;y++) for(let x=0;x<d.width;x++) {
        const i=y*d.width+x, offset=i*4;
        if (!d.mask[i]) continue;
        const self=state[offset], position=cell_world(x,y,d), origin=d.geometry.concave||d.interior?position:null; let lap=0, force=0, activeCount=0;
        for(let ky=0;ky<dimensions.height;ky++) for(let kx=0;kx<dimensions.width;kx++) {
            const weight=weights[ky*dimensions.width+kx]; if (!weight) continue;
            const target=kernel_neighbor(x,y,kx-Math.floor(dimensions.width/2),ky-Math.floor(dimensions.height/2),d);
            const sample=reflected_sample(state,target.x,target.y,self,d,cfg,origin,speed);
            lap+=weight*sample;
            if((kx!==Math.floor(dimensions.width/2)||ky!==Math.floor(dimensions.height/2))&&sample>cfg.activeThreshold)activeCount++;
        }
        for(const r of sources) {
            const center=world_cell(r,d), sourceIndex=cell_index(center.x,center.y,d);
            if (sourceIndex<0 || !d.mask[sourceIndex] || (d.interior&&wall_clearance(r,d)<=0)) continue;
            const dx=(position.x-r.x)/d.cellSize, dy=(position.y-r.y)/d.cellSize, d2=dx*dx+dy*dy;
            if(cfg.sourceRadius===0) { if(x===r.cell.x && y===r.cell.y) force+=r.drive; }
            else if(d2<=9*cfg.sourceRadius*cfg.sourceRadius && (!d.interior||!first_wall_hit(position,r,d))) force+=r.drive*Math.exp(-d2/(2*cfg.sourceRadius*cfg.sourceRadius));
        }
        if(cfg.updateModel==='direct'){
            const loss=cfg.boundaryResponse==='absorb'?.45*Math.max(Math.max(0,1-d.info[offset+2]/6)**2,Math.max(0,1-d.info[offset+1]/6)**2):0;
            next[offset]=direct_value(lap,self,activeCount,force,cfg,1-loss);next[offset+1]=0;continue;
        }
        const edgeLoss=cfg.boundaryResponse==='fixed'?0:cfg.boundaryResponse==='absorb'?.45*Math.max(Math.max(0,1-d.info[offset+2]/6)**2,Math.max(0,1-d.info[offset+1]/6)**2):d.openPadding?Math.max(1-Math.exp(-.1*Math.max(0,1-d.info[offset+2]/d.openPadding)**3),.45*(1-Math.min(1,cfg.reflectionPower/100))*Math.max(0,1-d.info[offset+1]/6)**2):.45*Math.max(Math.max(0,1-d.info[offset+2]/6)**2, (1-Math.min(1,cfg.reflectionPower/100))*Math.max(0,1-d.info[offset+1]/6)**2);
        const velocity=cfg.cellRule==='Gaussian diffusion' ? 0 : Math.max(-STATE_LIMIT,Math.min(STATE_LIMIT, (state[offset+1]+.8*(cfg.coupling*lap+.12*force))*(1-cfg.damping)*(1-edgeLoss)));
        const value=cfg.cellRule==='Gaussian diffusion' ? (self+.4*cfg.coupling*lap+.08*force)*(1-edgeLoss) : self+.8*velocity;
        next[offset]=Math.max(-STATE_LIMIT,Math.min(STATE_LIMIT,value)); next[offset+1]=velocity;
    }
    return next;
}

export function encode_snapshot(state,width,height) {
    const bytes = new Uint8Array(width*height*8), view = new DataView(bytes.buffer);
    for(let i=0;i<width*height;i++) { view.setFloat32(i*8,state[i*4],true); view.setFloat32(i*8+4,state[i*4+1],true); }
    let binary=''; for(let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return { width,height,data:btoa(binary) };
}

export function decode_snapshot(snapshot) {
    const binary=atob(snapshot.data), bytes=Uint8Array.from(binary,ch=>ch.charCodeAt(0));
    if(bytes.length!==snapshot.width*snapshot.height*8) throw new Error('Truncated simulation snapshot.');
    const view=new DataView(bytes.buffer), state=new Float32Array(snapshot.width*snapshot.height*4);
    for(let i=0;i<snapshot.width*snapshot.height;i++) {
        const u=view.getFloat32(i*8,true), v=view.getFloat32(i*8+4,true);
        if(!Number.isFinite(u)||!Number.isFinite(v)||Math.abs(u)>STATE_LIMIT||Math.abs(v)>STATE_LIMIT) throw new Error('Invalid cell value in snapshot.');
        state[i*4]=u; state[i*4+1]=v;
    }
    return state;
}
