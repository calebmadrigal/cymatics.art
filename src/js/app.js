import { view_domain } from './domain.js';
import { editable_slider } from './slider.js';
// Nanostores + DOM listeners follow Cymatics.art and FuzzyGraph's coding style.
import { map } from 'nanostores';
import { version as APP_VERSION } from '../../package.json';
import { matplotlibColorData, getMatplotlibColormap } from './ga_color.js';
import { TAU, MAX_SOURCES, MAX_POINTS, CELL_RULES, source_force_at, record_source_toggle, validate_source, validate_point, circle_points, preset_kernel, resize_kernel, preset_hex_kernel, resize_hex_kernel, hex_kernel_cells, kernel_values,
    rotated_sources, world_cell, cell_world, cell_index, screen_to_world, boundary_view_bounds, crop_view_config, linked_dimensions } from './cellular.js';
import { wall_points, wall_capsules, capsule_distance, validate_walls, simplify_stroke, MAX_WALL_ITEMS, MAX_WALL_SEGMENTS } from './walls.js';
import { find_particle_loop } from './loops.js';
import { create_system } from './cellular_glsl.js';
import { default_config as continuous_defaults, validate_resonator, config_with_patch, build_sources, evaluate_field, rotated_resonators, inside_boundary, reflection_limit, phase_at_step, BOUNDARIES as CONTINUOUS_BOUNDARIES } from './cymatics.js';
import { BOUNDARIES as PARTICLE_BOUNDARIES } from './cellular.js';
import { create_renderer } from './cymatics_glsl.js';
import { default_document, read_document, validate_mode, serialize_document } from './settings.js';
import { add_sources, freehand_points } from './sources.js';
import { create_scene_editor } from './scene_editor.js';
import { add_png_config, read_png_config } from './png.js';
import { supported_video_formats, video_export_formats, video_plan, video_phase, even_video_dimensions, video_filename, record_video } from './video.js';
const $ = id => document.getElementById(id);
$('appVersion').textContent = APP_VERSION;
const offlineDocument = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
const config = map(continuous_defaults());
const canvases = { continuous: $('mainCanvas'), particles: $('particleCanvas') };
let mode = 'continuous', canvas = canvases.continuous;
let advancedMode = false;
let sessions = null;
sessions = make_sessions(default_document());
function make_sessions(doc) {
    return Object.fromEntries(['continuous','particles'].map(key => [key, { cfg: doc[key], renderer: sessions?.[key]?.renderer||null, scene: null, sceneKey: '', needsReset: true, target: 0, selectedIndex: 0, scrollTop: 0 }]));
}
let hudPointer=null;
let renderer = null, scene = null, sceneKey = '', listKey = '', pointsKey = '', colorsKey = '';
let editIndex = null, selectedIndex = 0, pointIndex = 0, editPointIndex = null, frameRequested = false, toastTimer;
let sampledRange = { min: 0, max: 1 }, saveCropBounds = null, saveView = null, saveZoomReference = 1, saveCropApplied = false;
let loopBusy=false,loopController=null,loopSession=null,appliedLoop=null,loopPreviewFrame=null;
let videoController = null, saveBusy = false, videoSummaryRequest = 0, restoring = false, restoreEpoch = 0;
const physicalKeys = ['sourcePulsing','pulseOnSteps','pulseOffSteps','walls_list','waves_list','resonatorRotationDegrees','steps','sourceRadius','boundary','radius','sides','boundaryWidth','boundaryHeight','boundaryRotationDegrees','boundaryCenterX','boundaryCenterY','boundaryPoints','reflectionPower','gridWidth','gridHeight','defaultValue','starting_points','cellShape','cellRule','kernelWidth','kernelHeight','kernelRadius','custom_kernel','custom_hex_kernel','coupling','damping'];
function toast(message) { $('toast').textContent=message; $('toast').hidden=false; clearTimeout(toastTimer); toastTimer=setTimeout(()=>{$('toast').hidden=true;},3500); }
function physical_key(cfg) { return JSON.stringify(physicalKeys.map(name=>cfg[name])); }
function continuous_key(cfg) { return JSON.stringify(['waves_list','resonatorRotationDegrees','boundary','radius','sides','boundaryRotationDegrees','boundaryWidth','boundaryHeight','maxReflections'].map(key=>cfg[key])); }
function particle_view(cfg) {
    const bounds=$('mainView').getBoundingClientRect();return view_domain(cfg,Math.max(1,bounds.width)/Math.max(1,bounds.height));
}
function prepare_session(key, session) {
    let cfg=session.cfg;
    if(key==='particles'&&cfg.boundary==='None'&&!cfg.domain_view&&!cfg.snapshot&&!cfg.step)cfg=session.cfg={...cfg,domain_view:particle_view(cfg)};
    if(!session.renderer) session.renderer=key==='particles'?create_system(canvases[key]):create_renderer(canvases[key]);
    if(key==='particles' && session.needsReset) {
        session.renderer.reset(cfg,cfg.snapshot||null);
        session.target=cfg.snapshot?0:cfg.step;
        session.scene={geometry:session.renderer.domain.geometry}; session.sceneKey=physical_key(cfg);
        session.cfg={...cfg}; delete session.cfg.snapshot; session.cfg.step=0; session.cfg.sourceStep=0;
        session.renderer.configure(session.cfg);
    } else if(key==='continuous' && (session.needsReset || !session.scene)) {
        session.scene=build_sources(cfg); session.sceneKey=continuous_key(cfg);
    }
    session.needsReset=false;
}
function activate_mode(nextMode) {
    const session=sessions[nextMode];
    prepare_session(nextMode,session);
    if(renderer) { sessions[mode].cfg=config.get(); sessions[mode].renderer=renderer; sessions[mode].scene=scene; sessions[mode].sceneKey=sceneKey;sessions[mode].selectedIndex=selectedIndex;sessions[mode].scrollTop=document.querySelector('.sidebar-content').scrollTop; }
    restoreEpoch++; restoring=false;
    mode=nextMode;canvas=canvases[mode];renderer=session.renderer;scene=session.scene;sceneKey=session.sceneKey;
    for(const key of ['continuous','particles']) { canvases[key].hidden=key!==mode;canvases[key].id=key===mode?'mainCanvas':key+'Canvas'; }
    hudPointer=null;$('coordinates').hidden=true;pointers.clear();previousGesture=null;elapsed=0;previousTime=null;listKey=pointsKey='';
    selectedIndex=session.selectedIndex;config.set(session.cfg);document.querySelector('.sidebar-content').scrollTop=session.scrollTop;
    if(mode==='particles' && session.target>renderer.step) { restoring=true;const epoch=restoreEpoch;requestAnimationFrame(()=>restore_to_step(session.target,epoch)); }
    request_render();
}
function load_document(candidate) {
    const doc=read_document(candidate), next=make_sessions(doc);
    for(const key of ['continuous','particles']) if(!Object.hasOwn(matplotlibColorData,doc[key].colorMap)) throw new Error('Unknown color map.');
    // GPU reset is transactional; do it before replacing the current document.
    prepare_session(doc.mode,next[doc.mode]);
    restoreEpoch++;restoring=false;renderer=null;sessions=next;activate_mode(doc.mode);
}
function apply_config(candidate, restore=false) {
    const next=validate_mode(mode,candidate);
    if(!Object.hasOwn(matplotlibColorData,next.colorMap)) throw new Error('Unknown color map.');
    if(mode==='particles') {
        const key=physical_key(next), snapshot=next.snapshot, target=next.step;
        if(renderer && (restore || sceneKey!==key)) {
            const resetCfg={...next,...(!restore?{source_history:[],domain_history:[],domain_view:next.boundary==='None'?particle_view(next):null}: {})};
            renderer.reset(resetCfg,restore?snapshot:null);
            restoreEpoch++;restoring=false;sceneKey=key;scene={geometry:renderer.domain.geometry};
            if(!restore){next.source_history=[];Object.assign(next,renderer.domain_settings());}
            sessions.particles.target=restore&&!snapshot?target:0;
            if(sessions.particles.target>renderer.step) { restoring=true;const epoch=restoreEpoch;requestAnimationFrame(()=>restore_to_step(target,epoch)); }
        }
        delete next.snapshot;next.step=0;next.sourceStep=0;renderer?.configure(next);
    } else {
        const key=continuous_key(next);
        if(key!==sceneKey) { scene=build_sources(next);sceneKey=key; }
    }
    sessions[mode].cfg=next;sessions[mode].scene=scene;sessions[mode].sceneKey=sceneKey;
    config.set(next);
}
async function restore_to_step(target,epoch) {
    try {
        while(renderer && mode==='particles' && renderer.step<target && epoch===restoreEpoch) {
            renderer.advance(Math.min(16,target-renderer.step)); request_render();
            await new Promise(resolve=>requestAnimationFrame(resolve));
        }
        if(epoch===restoreEpoch) { sessions.particles.target=0;restoring=false;toast(`Restored Step ${renderer.step}.`);request_render(); }
    } catch(error) { if(epoch===restoreEpoch) {restoring=false;show_error(error);} }
}
function update_config(patch) {
    const cfg=config.get();
    if(mode==='particles' && Object.hasOwn(patch,'sourcesPlaying')&&patch.sourcesPlaying!==cfg.sourcesPlaying) {
        restoreEpoch++;restoring=false;sessions.particles.target=0;
        patch={...patch,source_history:record_source_toggle(cfg,renderer?.step||0,patch.sourcesPlaying)};
    }
    apply_config(mode==='continuous'?config_with_patch(cfg,patch):{...cfg,...patch,step:0,sourceStep:0});
}
function export_mode(key,includeCells=true) {
    const session=sessions[key],cfg=key===mode?config.get():session.cfg;
    if(key==='continuous') return {...cfg};
    if(session.needsReset || !session.renderer) {
        const copy={...cfg};if(!includeCells) delete copy.snapshot;return copy;
    }
    return {...cfg,...session.renderer.domain_settings(includeCells?session.renderer.step:session.target||session.renderer.step),step:includeCells?session.renderer.step:session.target||session.renderer.step,sourceStep:session.renderer.sourceStep,...(includeCells?{snapshot:session.renderer.snapshot()}: {})};
}
function export_config(includeCells=true,view=null) {
    const modes=Object.fromEntries(['continuous','particles'].map(key=>[key,export_mode(key,includeCells)]));
    if(view) modes[mode]={...modes[mode],...view};
    return serialize_document(mode,modes);
}
function set_switch(id,value) { $(id).setAttribute('aria-checked',String(value)); }
for(const name of Object.keys(matplotlibColorData).sort((a,b)=>a.localeCompare(b))) { const option=document.createElement('option'); option.value=name; option.textContent=name; $('colorMap').append(option); }
for(const name of CELL_RULES) { const option=document.createElement('option'); option.value=name; option.textContent=name; $('cellRule').append(option); }

function update_position_preview(cfg,{preview=$('resonatorCanvas'),caption=$('resonatorCaption'),extent:fixedExtent=null,selectedWall=-1,draftStart=null}={}) {
    const ctx=preview.getContext('2d'),items=mode==='particles'?(cfg.walls_list||[]):[],capsules=mode==='particles'?wall_capsules(items,renderer.domain,world_cell,cell_world):[];
    const bounds = preview.getBoundingClientRect();
    const cssWidth = bounds.width - 2 * preview.clientLeft, cssHeight = bounds.height - 2 * preview.clientTop;
    if (cssWidth <= 0 || cssHeight <= 0) return;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(cssWidth * density)), height = Math.max(1, Math.round(cssHeight * density));
    if (preview.width !== width || preview.height !== height) { preview.width = width; preview.height = height; }
    // Preserve the original drawing scale, with equal graph-unit sizes on screen.
    const displayScale = Math.min(cssWidth / 480, cssHeight / 340);
    const w = cssWidth / displayScale, h = cssHeight / displayScale;
    ctx.setTransform(preview.width / w, 0, 0, preview.height / h, 0, 0);
    const extent = fixedExtent ?? Math.max(['Rectangle','Ellipse'].includes(cfg.boundary) ? Math.hypot(cfg.boundaryWidth, cfg.boundaryHeight) / 2 : cfg.boundary === 'None' ? 0 : cfg.radius, ...cfg.waves_list.map(r => Math.hypot(r.x, r.y)), ...items.flatMap(w=>wall_points(w).map(p=>Math.hypot(p.x,p.y))), 1) * 1.2;
    const scale = Math.min(w, h) / (2 * extent);
    const xy = p => [w / 2 + p.x * scale, h / 2 - p.y * scale];
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#f3f4f6'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d1d5db'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.stroke();
    ctx.strokeStyle = cfg.boundaryBorderColor; ctx.fillStyle = '#e5e7eb80'; ctx.lineWidth = Math.min(cfg.boundaryBorderWidth,1e6) / displayScale;
    ctx.beginPath();
    if (scene.geometry.kind === 2) {
        const n = scene.geometry.normal, t = { x: -n.y, y: n.x };
        for (const side of [-1, 1]) {
            ctx.moveTo(...xy({ x: side * cfg.radius * n.x - 3 * extent * t.x, y: side * cfg.radius * n.y - 3 * extent * t.y }));
            ctx.lineTo(...xy({ x: side * cfg.radius * n.x + 3 * extent * t.x, y: side * cfg.radius * n.y + 3 * extent * t.y }));
        }
    } else if (scene.geometry.vertices.length) {
        scene.geometry.vertices.forEach((p, i) => i === 0 ? ctx.moveTo(...xy(p)) : ctx.lineTo(...xy(p)));
        ctx.closePath(); ctx.fill();
    }
    if(cfg.boundaryBorderWidth>0) ctx.stroke();
    for(const [index,item]of items.entries()){
        const parts=wall_capsules([item],renderer.domain,world_cell,cell_world);ctx.strokeStyle=ctx.fillStyle=index===selectedWall?'#2563eb':cfg.boundaryBorderColor;ctx.lineWidth=Math.max(renderer.domain.cellSize*scale,3/displayScale);ctx.lineCap='round';ctx.lineJoin='round';
        for(const wall of parts){ctx.beginPath();if(wall.ax===wall.bx&&wall.ay===wall.by){ctx.arc(...xy({x:wall.ax,y:wall.ay}),Math.max(renderer.domain.cellSize*scale/2,2.5/displayScale),0,TAU);ctx.fill();}else{ctx.moveTo(...xy({x:wall.ax,y:wall.ay}));ctx.lineTo(...xy({x:wall.bx,y:wall.by}));ctx.stroke();}}
    }
    ctx.lineCap='butt';
    let outside = 0;
    (mode==='particles'?rotated_sources(cfg):rotated_resonators(cfg)).forEach((r, i) => {
        const [x, y] = xy(r), isInside = (() => { if(mode==='continuous') return inside_boundary(r,scene.geometry,cfg.radius); const c=world_cell(r,renderer.domain),i=cell_index(c.x,c.y,renderer.domain); return i>=0&&inside_boundary(r,scene.geometry,cfg.radius)&&capsules.every(w=>capsule_distance(r,w)>renderer.domain.cellSize/2); })();
        if (!isInside) outside++;
        if (i === selectedIndex) {
            ctx.beginPath(); ctx.strokeStyle = '#3b82f6'; ctx.lineWidth = 2; ctx.arc(x, y, 11, 0, TAU); ctx.stroke();
        }
        ctx.fillStyle = !isInside ? '#dc2626' : draftStart!==null&&i>=draftStart ? '#df33e0' : '#1f2937';
        ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
        ctx.font = '18px ui-sans-serif, system-ui'; ctx.fillText(String(i + 1), x + 9, y - 8);
    });
    ctx.fillStyle = '#9ca3af'; ctx.font = '16px ui-monospace, monospace'; ctx.fillText('0', w / 2 + 6, h / 2 + 19);
    if(caption) caption.textContent = outside ? `${outside} source${outside === 1 ? '' : 's'} outside the active area or on a wall (red).` : 'Wave source positions · centered at (0, 0)';
    return {extent,pointAt(clientX,clientY){const bounds=preview.getBoundingClientRect(),px=(clientX-bounds.left-preview.clientLeft)/displayScale,py=(clientY-bounds.top-preview.clientTop)/displayScale;return {x:(px-w/2)/scale,y:(h/2-py)/scale};}};
}

function update_color_preview(cfg) {
    const key = JSON.stringify([cfg.colorMap, cfg.reverseColor, cfg.invertColor, cfg.colorStart, cfg.colorCycles, cfg.hueShiftDegrees, cfg.saturationPercent, cfg.luminosityPercent]);
    if (colorsKey === key) return;
    colorsKey = key;
    const ctx = $('colorPreview').getContext('2d');
    const color = getMatplotlibColormap(0, 1, cfg.colorMap, cfg.reverseColor, cfg.invertColor, cfg.colorCycles, cfg.colorStart, 1, cfg.hueShiftDegrees, cfg.saturationPercent, cfg.luminosityPercent);
    for (let x = 0; x < 256; x++) { ctx.fillStyle = `rgb(${color(x / 255).join(',')})`; ctx.fillRect(x, 0, 1, 10); }
}


// Control detail changes visibility only, without resetting either simulation.
function sync_control_visibility() {
    for(const element of document.querySelectorAll('[data-mode], [data-advanced], [data-basic]')) {
        const advancedOnly=element.hasAttribute('data-advanced')&&(!element.dataset.advanced||element.dataset.advanced===mode);
        element.hidden=!!(element.dataset.mode&&element.dataset.mode!==mode)||(!advancedMode&&advancedOnly)||(advancedMode&&element.hasAttribute('data-basic'));
    }
    set_switch('advancedModeToggle',advancedMode);$('controlsModeLabel').textContent=advancedMode?'Advanced':'Basic';
}
function sync_source_selection() {
    $('resonatorsList').value=selectedIndex;
    for(const row of $('mobileSourcesList').children)row.setAttribute('aria-selected',String(Number(row.dataset.sourceIndex)===selectedIndex));
    const row=$('mobileSourcesList').children[selectedIndex];
    if(row)$('mobileSourcesList').setAttribute('aria-activedescendant',row.id);else $('mobileSourcesList').removeAttribute('aria-activedescendant');
}
function sync_mobile_sources() {
    $('mobileSourcesList').replaceChildren(...Array.from($('resonatorsList').options,option=>{
        const row=document.createElement('button');row.type='button';row.id='mobile-source-'+option.value;row.dataset.sourceIndex=option.value;row.tabIndex=-1;row.setAttribute('role','option');row.textContent=option.textContent;row.title=option.title;return row;
    }));
    sync_source_selection();
}
function sync_ui(cfg) {
    for(const input of document.querySelectorAll('[data-config]')) {
        if(!Object.hasOwn(cfg,input.dataset.config)) continue;
        if(document.activeElement!==input) input.value=cfg[input.dataset.config];
        const output=$(input.id+'Display'); if(output) output.textContent=cfg[input.dataset.config];
    }
    for(const button of document.querySelectorAll('[data-switch]')) if(Object.hasOwn(cfg,button.dataset.switch)) set_switch(button.id,cfg[button.dataset.switch]);
    const particle=mode==='particles';
    sync_control_visibility();
    set_switch('modeToggle',!particle);$('modeLabel').textContent=particle?'Particles':'Continuous';
    const names=particle?PARTICLE_BOUNDARIES.filter(name=>name!=='Binary Split'):CONTINUOUS_BOUNDARIES;
    if($('boundary').dataset.boundaryMode!==mode) {
        $('boundary').replaceChildren(...names.map(name=>{const option=document.createElement('option');option.value=option.textContent=name;return option;}));
        if(particle && cfg.boundary==='Binary Split') {const legacy=new Option('Legacy Binary Split','Binary Split');legacy.disabled=true;$('boundary').append(legacy);}
        $('boundary').dataset.boundaryMode=mode;
    }
    $('boundary').value=cfg.boundary;
    $('pulseSettings').hidden=!particle||!cfg.sourcePulsing;
    const timingParent=particle?$('particleTiming'):$('animatedPhase');
    if($('phaseTiming').parentElement!==timingParent) timingParent.append($('phaseTiming'));
    $('speed').max=particle?240:120;
    if(!particle) {
        $('fixedPhase').hidden=cfg.phaseMode!=='fixed';$('animatedPhase').hidden=cfg.phaseMode!=='animated';
        document.querySelectorAll('[name=phaseMode]').forEach(radio=>{radio.checked=radio.value===cfg.phaseMode;});
        $('maxReflections').max=reflection_limit(cfg);$('maxReflections').disabled=cfg.boundary==='None';
        $('reflectionBudgetHint').textContent=scene.limited?`Using ${scene.effectiveDepth} of ${scene.requestedDepth} reflections within the ${scene.pathBudget.toLocaleString()}-path budget.`:`${scene.pathCount.toLocaleString()} / ${scene.pathBudget.toLocaleString()} total paths · up to ${scene.effectiveDepth} reflections.`;
        $('boundaryHint').textContent=cfg.boundary==='None'?'Unbounded waves · no reflections.':cfg.boundary==='Binary Split'?'Parallel walls · rotate around the origin.':cfg.boundary==='Circle'?'Circular wall · 64-segment reflection model.':cfg.boundary==='Ellipse'?'Elliptical wall · 64-segment reflection model. Width and height are measured before rotation.':'Radius is measured from center to vertices; rectangles and ellipses use width and height.';
    }
    $('customSides').hidden=cfg.boundary!=='Custom'; $('rectangleDimensions').hidden=!['Rectangle','Ellipse'].includes(cfg.boundary); $('radiusField').hidden=['Rectangle','Ellipse'].includes(cfg.boundary);
    $('radius').disabled=cfg.boundary==='None';$('boundaryRotationDegrees').disabled=cfg.boundary==='None'; $('reflectionPower').disabled=cfg.boundary==='None'&&!(particle&&cfg.walls_list.length);
    const playing=particle?cfg.playing:cfg.phaseMode==='animated';
    $('playPauseButton').setAttribute('aria-label',playing?'Pause':'Play'); $('playPauseButton').title=playing?'Pause':'Play'; $('playPauseButton').setAttribute('aria-pressed',String(playing));
    $('pauseIcon').toggleAttribute('hidden',!playing); $('playIcon').toggleAttribute('hidden',playing);
    for(const key of ['minOverride','maxOverride']) { const enabled=cfg[key]!==null; $(key).disabled=!enabled; set_switch(key+'Toggle',enabled); if(document.activeElement!==$(key)) $(key).value=cfg[key]??''; }
    const nextListKey=JSON.stringify(cfg.waves_list);
    if(nextListKey!==listKey) {
        listKey=nextListKey; selectedIndex=Math.max(0,Math.min(selectedIndex,cfg.waves_list.length-1));
        $('resonatorsList').replaceChildren(...cfg.waves_list.map((r,i)=>{ const option=document.createElement('option'); option.value=i; option.textContent=`${i+1}. ${r.waveform} (${+r.x.toFixed(2)}, ${+r.y.toFixed(2)})`; option.title=`Amplitude ${r.amplitude}, frequency ${r.frequency}, phase ×${r.phase_multiplier} + ${r.phase_offset}`; return option; }));
        sync_mobile_sources();
    }
    $('addResonatorButton').disabled=cfg.waves_list.length>=MAX_SOURCES; $('editResonatorButton').disabled=!cfg.waves_list.length;$('removeResonatorButton').disabled=!cfg.waves_list.length;
    if(particle) {
    $('wallsSummary').textContent=cfg.walls_list.length?`${cfg.walls_list.length} interior wall item${cfg.walls_list.length===1?'':'s'}`:'No interior walls';
    const nextPointsKey=JSON.stringify(cfg.starting_points);
    if(nextPointsKey!==pointsKey) {
        pointsKey=nextPointsKey; pointIndex=Math.max(0,Math.min(pointIndex,cfg.starting_points.length-1));
        $('startingPointsList').replaceChildren(...cfg.starting_points.map((p,i)=>{ const option=document.createElement('option'); option.value=i; option.textContent=`${i+1}. (${+p.x.toFixed(2)}, ${+p.y.toFixed(2)}) = ${p.value}`; return option; })); $('startingPointsList').value=pointIndex;
    }
    $('addPointButton').disabled=cfg.starting_points.length>=MAX_POINTS; $('editPointButton').disabled=$('removePointButton').disabled=!cfg.starting_points.length;
    $('customKernel').hidden=cfg.cellRule!=='Custom';
    const hex=cfg.cellShape==='hexagon';
    set_switch('cellShapeToggle',hex);$('squareKernelDimensions').hidden=hex;$('hexKernelDimensions').hidden=!hex;
    $('kernelSummary').textContent=hex?`${1+3*cfg.kernelRadius*(cfg.kernelRadius+1)} hexagons · ${cfg.kernelRadius} neighbor ring${cfg.kernelRadius===1?'':'s'}`:`${cfg.kernelWidth} × ${cfg.kernelHeight} · ${cfg.kernelWidth*cfg.kernelHeight} cells`;
    $('ruleHint').textContent=cfg.cellRule==='Custom'?'Custom convolution; signed weights and an unbalanced center can amplify motion.':cfg.cellRule==='Gaussian diffusion'?'First-order diffusion smooths cell values. Other rules evolve displacement and velocity.':cfg.cellRule==='Mexican hat waves'?'Signed inner and outer rings create growing, textured interactions.':'Normalized neighbor coupling produces waves. A radial kernel reduces visible lattice directions.';
    if(renderer?.domain) {
        const d=renderer.domain; $('gridHint').textContent=`${d.width} × ${d.height} ${d.cellShape==='hexagon'?'hexagonal':'square'} cells · ${d.active.toLocaleString()} active · ${d.cellSize.toPrecision(3)} graph units / cell`;
        $('boundaryHint').textContent=cfg.reflectionPower>100?'Reflection power above 100% amplifies returning waves.':cfg.boundary==='None'?'Open scene · the simulation follows the view.':cfg.boundary==='Binary Split'?'This file uses legacy Binary Split walls. Choose a shape above to replace them.':'Cells outside the boundary are inactive.';
    }
    }
    if(particle)sceneEditor.updateThumbnail(cfg);
    else if(renderer&&scene) update_position_preview(cfg);
    update_color_preview(cfg); request_render();
}
function render() {
    frameRequested=false; if(!renderer||!scene) return;
    const bounds=canvas.getBoundingClientRect(), ratio=Math.min(window.devicePixelRatio||1,1.5);
    const width=Math.max(1,Math.round(bounds.width*ratio)),height=Math.max(1,Math.round(bounds.height*ratio));
    if(canvas.width!==width||canvas.height!==height) { canvas.width=width; canvas.height=height; }
    try {
        if(mode==='particles'&&!restoring)renderer.reframe(particle_view(config.get()));
        sampledRange=renderer.draw(config.get(),scene); $('minDisplay').textContent=sampledRange.min.toPrecision(3); $('maxDisplay').textContent=sampledRange.max.toPrecision(3);
        if(mode==='particles'){const status=`Wave Sources: ${source_force_at(config.get(),renderer.step)?'On':'Off'}`;if($('sourceStatus').textContent!==status)$('sourceStatus').textContent=status;}
        $('renderStatus').textContent=mode==='particles'?`Step: ${renderer.step}`:`${config.get().waves_list.length} wave sources · ${scene.sources.length-config.get().waves_list.length} reflected paths`;
        $('currentPhase').textContent=`Phase: ${(mode==='particles'?(renderer.sourceStep/config.get().steps*TAU)%TAU:config.get().phase).toFixed(3)} rad${restoring?' · restoring…':''}`;
        if(hudPointer){
            const point=screen_to_world(hudPointer.x-bounds.left,hudPointer.y-bounds.top,bounds.width,bounds.height,config.get());
            const value=mode==='particles'?renderer.value_at(point):evaluate_field(point,scene,config.get());
            $('coordinates').textContent=`x: ${point.x.toFixed(4)}  y: ${point.y.toFixed(4)}  value: ${value===null?'—':Number.isFinite(value)?value.toPrecision(6):String(value)}`;$('coordinates').hidden=false;
        }
        $('errorBanner').hidden=true;
    } catch(error) { show_error(error); }
}
function request_render() { if(!frameRequested) { frameRequested=true; requestAnimationFrame(render); } }
function show_error(error) { $('errorBanner').textContent=error.message||String(error); $('errorBanner').hidden=false; }
for(const input of document.querySelectorAll('[data-config]')) {
    function commit() {
        input.setCustomValidity(''); if(input.value===''||!input.checkValidity()) return;
        const key=input.dataset.config, value=(input.tagName==='SELECT'||input.type==='color')?input.value:Number(input.value), cfg=config.get();
        const patch={ [key]:value };
        if(key==='kernelWidth'||key==='kernelHeight') patch.custom_kernel=resize_kernel(cfg.custom_kernel,cfg.kernelWidth,cfg.kernelHeight,key==='kernelWidth'?value:cfg.kernelWidth,key==='kernelHeight'?value:cfg.kernelHeight);
        if(key==='kernelRadius') patch.custom_hex_kernel=resize_hex_kernel(cfg.custom_hex_kernel,cfg.kernelRadius,value);
        if(key==='cellRule'&&value==='Custom'&&cfg.cellRule!=='Custom') { if(cfg.cellShape==='hexagon') patch.custom_hex_kernel=preset_hex_kernel(cfg.cellRule,cfg.kernelRadius); else patch.custom_kernel=preset_kernel(cfg.cellRule,cfg.kernelWidth,cfg.kernelHeight); }
        try { update_config(patch); } catch(error) { input.setCustomValidity(error.message); }
    }
    input.addEventListener('input',commit); input.addEventListener('change',()=>{ commit(); if(!input.checkValidity()||input.value==='') { toast(input.validationMessage||'A value is required.'); input.setCustomValidity(''); input.value=config.get()[input.dataset.config]; } });
}
for(const button of document.querySelectorAll('[data-slider-value]')) {
    const input=$(button.dataset.sliderValue);editable_slider(input,button,{getValue:()=>config.get()[input.dataset.config],commit:value=>update_config({[input.dataset.config]:value})});
}
for(const button of document.querySelectorAll('[data-switch]')) button.addEventListener('click',()=>update_config({[button.dataset.switch]:!config.get()[button.dataset.switch]}));
$('playPauseButton').addEventListener('click',()=>update_config(mode==='particles'?{playing:!config.get().playing}:{phaseMode:config.get().phaseMode==='animated'?'fixed':'animated'}));
$('advancedModeToggle').addEventListener('click',()=>{advancedMode=!advancedMode;sync_control_visibility();});
$('modeToggle').addEventListener('click',()=>{try{activate_mode(mode==='continuous'?'particles':'continuous');}catch(error){toast(error.message);}});
document.querySelectorAll('[name=phaseMode]').forEach(radio=>radio.addEventListener('change',()=>update_config({phaseMode:radio.value})));
$('cellShapeToggle').addEventListener('click',()=>update_config({cellShape:config.get().cellShape==='hexagon'?'square':'hexagon'}));
function restart() { restoreEpoch++; restoring=false; if(renderer) { apply_config({...config.get(),step:0,sourceStep:0,source_history:[]},true); request_render(); } }
$('restartButton').addEventListener('click',restart); $('resetSimulationButton').addEventListener('click',restart);

for (const key of ['minOverride', 'maxOverride']) {
    $(key + 'Toggle').addEventListener('click', () => {
        const enabled = config.get()[key] !== null;
        const value = enabled ? null : sampledRange[key === 'minOverride' ? 'min' : 'max'];
        try { update_config({ [key]: value }); } catch (error) { toast(error.message); }
    });
    $(key).addEventListener('change', () => {
        try {
            if ($(key).value === '' || !$(key).checkValidity()) throw new Error('Enter a nonnegative override.');
            update_config({ [key]: Number($(key).value) });
        } catch (error) { toast(error.message); $(key).value = config.get()[key] ?? ''; }
    });
}

function open_dialog(id) {
    $('navigation').classList.remove('menu-open'); $('mobileMenuButton').setAttribute('aria-expanded', 'false');
    $(id).showModal();
}
for (const button of document.querySelectorAll('.close-modal, [data-close]')) button.addEventListener('click', () => button.closest('dialog').close());
for (const dialog of document.querySelectorAll('dialog')) {
    let startedOnBackdrop = false;
    function on_backdrop(event) {
        const bounds = dialog.getBoundingClientRect();
        return event.target === dialog && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom);
    }
    dialog.addEventListener('pointerdown', event => { startedOnBackdrop = event.button === 0 && on_backdrop(event); });
    dialog.addEventListener('pointercancel', () => { startedOnBackdrop = false; });
    dialog.addEventListener('close', () => { startedOnBackdrop = false; });
    dialog.addEventListener('click', event => {
        const dismiss = startedOnBackdrop && on_backdrop(event);
        startedOnBackdrop = false;
        if (dismiss) dialog.close();
    });
}


// The wall modal edits a draft; only Apply changes the live particle simulation.
let wallsDraft=null,wallsSelection=-1,wallsUndo=[],wallsExtent=null,wallsMapping=null,wallsGesture=null;
function wall_draft_config(){return {...config.get(),walls_list:wallsDraft||[]};}
function draw_walls_editor(){
    if(!wallsDraft||!$('wallsModal').open)return;
    let list=wallsDraft;
    if(wallsGesture?.points.length){const p=wallsGesture.points;list=wallsGesture.tool==='points'?[...list,...p.map(point=>({type:'point',...point}))]:[...list,p.length===1?{type:'point',...p[0]}:{type:'stroke',points:p}];}
    wallsMapping=update_position_preview({...wall_draft_config(),walls_list:list},{preview:$('wallsCanvas'),caption:null,extent:wallsExtent,selectedWall:wallsGesture?list.length-1:wallsSelection});
    if(wallsExtent===null)wallsExtent=wallsMapping?.extent||10;
}
function sync_walls_list(){
    $('wallsList').replaceChildren(...wallsDraft.map((wall,i)=>{const option=document.createElement('option'),n=value=>+value.toFixed(3);option.value=i;option.textContent=wall.type==='point'?`${i+1}. Point (${n(wall.x)}, ${n(wall.y)})`:wall.type==='line'?`${i+1}. Line (${n(wall.x1)}, ${n(wall.y1)}) → (${n(wall.x2)}, ${n(wall.y2)})`:`${i+1}. Stroke · ${wall.points.length} points`;return option;}));
    wallsSelection=Math.min(wallsSelection,wallsDraft.length-1);$('wallsList').value=wallsSelection;
    $('removeWallButton').disabled=wallsSelection<0;$('updateWallButton').disabled=wallsSelection<0||wallsDraft[wallsSelection]?.type==='stroke';$('undoWallButton').disabled=!wallsUndo.length;$('clearWallsButton').disabled=!wallsDraft.length;
    const segments=wallsDraft.reduce((n,w)=>n+(w.type==='stroke'?w.points.length-1:1),0);$('wallsBudget').textContent=`${wallsDraft.length} / ${MAX_WALL_ITEMS} items · ${segments} / ${MAX_WALL_SEGMENTS} points/segments`;
    draw_walls_editor();
}
function set_walls_draft(next,remember=true){
    const valid=validate_walls(next);
    if(remember){wallsUndo.push(structuredClone(wallsDraft));if(wallsUndo.length>40)wallsUndo.shift();}
    wallsDraft=valid;$('wallsError').textContent='';sync_walls_list();
}
function sync_wall_coordinates(){const line=$('wallCoordinateType').value==='line';$('wallLineEnd').hidden=!line;for(const input of $('wallLineEnd').querySelectorAll('input'))input.disabled=!line;$('wallStartXLabel').textContent=line?'Starting X':'X';$('wallStartYLabel').textContent=line?'Starting Y':'Y';}
function coordinate_wall(){
    const number=id=>{const input=$(id);if(!input.value||!input.checkValidity())throw new Error('Complete each wall coordinate with a finite number.');return Number(input.value);};
    const x=number('wallX'),y=number('wallY');return $('wallCoordinateType').value==='line'?{type:'line',x1:x,y1:y,x2:number('wallEndX'),y2:number('wallEndY')}:{type:'point',x,y};
}
$('wallsButton').addEventListener('click',()=>{
    if(mode!=='particles')return;
    wallsDraft=structuredClone(config.get().walls_list);wallsSelection=-1;wallsUndo=[];wallsExtent=null;wallsGesture=null;$('wallsError').textContent='';sync_wall_coordinates();open_dialog('wallsModal');sync_walls_list();
});
$('wallCoordinateType').addEventListener('change',sync_wall_coordinates);
$('addWallButton').addEventListener('click',()=>{const previous=wallsSelection;try{const wall=coordinate_wall();wallsSelection=wallsDraft.length;set_walls_draft([...wallsDraft,wall]);wallsExtent=null;draw_walls_editor();}catch(error){wallsSelection=previous;$('wallsError').textContent=error.message;}});
$('updateWallButton').addEventListener('click',()=>{try{if(wallsSelection<0)return;const list=[...wallsDraft];list[wallsSelection]=coordinate_wall();set_walls_draft(list);}catch(error){$('wallsError').textContent=error.message;}});
$('wallsList').addEventListener('change',()=>{
    wallsSelection=Number($('wallsList').value);const wall=wallsDraft[wallsSelection];if(wall&&wall.type!=='stroke'){$('wallCoordinateType').value=wall.type;$('wallX').value=wall.type==='point'?wall.x:wall.x1;$('wallY').value=wall.type==='point'?wall.y:wall.y1;if(wall.type==='line'){$('wallEndX').value=wall.x2;$('wallEndY').value=wall.y2;}sync_wall_coordinates();}sync_walls_list();
});
$('removeWallButton').addEventListener('click',()=>{if(wallsSelection>=0)set_walls_draft(wallsDraft.filter((_,i)=>i!==wallsSelection));});
$('undoWallButton').addEventListener('click',()=>{if(wallsUndo.length){wallsDraft=wallsUndo.pop();wallsSelection=-1;sync_walls_list();}});
$('clearWallsButton').addEventListener('click',()=>{wallsSelection=-1;set_walls_draft([]);});
for(const [id,factor]of [['wallsZoomIn',1/1.5],['wallsZoomOut',1.5]])$(id).addEventListener('click',()=>{wallsExtent=Math.max(.001,Math.min(2e6,(wallsExtent||10)*factor));draw_walls_editor();});
$('wallsHome').addEventListener('click',()=>{wallsExtent=null;draw_walls_editor();});
$('wallsCanvas').addEventListener('pointerdown',event=>{
    if(event.button!==0||!wallsDraft||!wallsMapping||wallsGesture)return;
    event.preventDefault();$('wallsCanvas').setPointerCapture(event.pointerId);const point=wallsMapping.pointAt(event.clientX,event.clientY);wallsGesture={pointer:event.pointerId,tool:$('wallDrawTool').value,points:[point],mapping:wallsMapping};draw_walls_editor();
});
$('wallsCanvas').addEventListener('pointermove',event=>{
    if(!wallsMapping)return;const mapping=wallsGesture?.mapping||wallsMapping,point=mapping.pointAt(event.clientX,event.clientY);$('wallsCoordinates').textContent=`x: ${point.x.toFixed(3)} · y: ${point.y.toFixed(3)}`;
    if(!wallsGesture||wallsGesture.pointer!==event.pointerId)return;
    const points=wallsGesture.points,last=points.at(-1),minimum=(renderer?.domain.cellSize||.1)*.25;
    if(wallsGesture.tool==='line'){if(points.length===1)points.push(point);else points[1]=point;}
    else if(Math.hypot(point.x-last.x,point.y-last.y)>minimum&&points.length<8192)points.push(point);
    draw_walls_editor();
});
function finish_wall_gesture(event,cancel=false){
    if(!wallsGesture||wallsGesture.pointer!==event.pointerId)return;
    const gesture=wallsGesture;wallsGesture=null;
    if(cancel){draw_walls_editor();return;}
    try{
        const points=simplify_stroke(gesture.points,(renderer?.domain.cellSize||.1)*.2);let added;
        if(gesture.tool==='points'){const used=new Set();added=gesture.points.filter(p=>{const c=world_cell(p,renderer.domain),key=c.x+','+c.y;if(used.has(key))return false;used.add(key);return true;}).map(p=>({type:'point',...p}));}
        else if(points.length===1||points.every(p=>Math.hypot(p.x-points[0].x,p.y-points[0].y)<(renderer?.domain.cellSize||.1)*.15))added=[{type:'point',...points[0]}];
        else if(gesture.tool==='line')added=[{type:'line',x1:points[0].x,y1:points[0].y,x2:points.at(-1).x,y2:points.at(-1).y}];
        else added=[{type:'stroke',points}];
        wallsSelection=wallsDraft.length;set_walls_draft([...wallsDraft,...added]);
    }catch(error){$('wallsError').textContent=error.message;draw_walls_editor();}
}
$('wallsCanvas').addEventListener('pointerup',event=>finish_wall_gesture(event));$('wallsCanvas').addEventListener('pointercancel',event=>finish_wall_gesture(event,true));
$('wallsForm').addEventListener('submit',event=>{
    event.preventDefault();try{if(wallsGesture)throw new Error('Finish the current stroke before applying.');const list=validate_walls(wallsDraft),changed=JSON.stringify(list)!==JSON.stringify(config.get().walls_list);update_config({walls_list:list});$('wallsModal').close();toast(changed?'Walls applied. The simulation restarted at Step 0.':'Walls are unchanged.');}catch(error){$('wallsError').textContent=error.message;}
});
$('wallsCoordinatesForm').addEventListener('submit',event=>event.preventDefault());
$('wallsModal').addEventListener('close',()=>{wallsGesture=null;wallsDraft=null;wallsUndo=[];wallsMapping=null;});
new ResizeObserver(draw_walls_editor).observe($('wallsCanvas'));

let kernelDraft=null;
$('editKernelButton').addEventListener('click',()=>{
    const cfg=config.get(),hex=cfg.cellShape==='hexagon';kernelDraft={shape:cfg.cellShape,values:[...kernel_values(cfg)]};
    $('kernelTitle').textContent=hex?'Custom hexagonal kernel':'Custom square kernel';
    const contentWidth=hex?(2*cfg.kernelRadius+1)*82-6:cfg.kernelWidth*75-5;
    $('kernelModal').style.width=`min(${Math.max(540,Math.min(940,contentWidth+56))}px, calc(100vw - 40px))`;
    $('kernelEditorHint').textContent=hex?`Radius ${cfg.kernelRadius} · ${kernelDraft.values.length} hexagons. Rows follow the hexagonal lattice; the center has coordinates Q 0, R 0.`:`${cfg.kernelWidth} × ${cfg.kernelHeight} cells. Rows run from positive Y at the top to negative Y at the bottom.`;
    $('kernelError').textContent='';$('kernelGrid').classList.toggle('hexagonal',hex);$('kernelGrid').style.gridTemplateColumns=hex?'':`repeat(${cfg.kernelWidth},70px)`;
    function input(index,a,b) {
        const field=document.createElement('input');field.type='number';field.step='any';field.min=-1000;field.max=1000;field.required=true;field.value=kernelDraft.values[index];field.dataset.kernelIndex=index;
        field.setAttribute('aria-label',hex?`Kernel Q ${a}, R ${b}`:`Kernel X ${a}, Y ${b}`);if(a===0&&b===0)field.classList.add('kernel-center');return field;
    }
    const nodes=[];
    if(hex) {
        const cells=hex_kernel_cells(cfg.kernelRadius);
        for(let r=cfg.kernelRadius;r>=-cfg.kernelRadius;r--) {
            const row=document.createElement('div');row.className='hex-kernel-row';
            for(const p of cells.filter(p=>p.r===r)) {
                const cell=document.createElement('div');cell.className='hex-kernel-cell'+(p.q===0&&p.r===0?' kernel-center':'');
                const inner=document.createElement('label');inner.className='hex-kernel-inner';inner.append(input(p.index,p.q,p.r));cell.append(inner);row.append(cell);
            }
            nodes.push(row);
        }
    } else for(let y=cfg.kernelHeight-1;y>=0;y--)for(let x=0;x<cfg.kernelWidth;x++)nodes.push(input(y*cfg.kernelWidth+x,x-Math.floor(cfg.kernelWidth/2),y-Math.floor(cfg.kernelHeight/2)));
    $('kernelGrid').replaceChildren(...nodes);open_dialog('kernelModal');
    const scroll=$('kernelScroll');scroll.scrollLeft=Math.max(0,(scroll.scrollWidth-scroll.clientWidth)/2);scroll.scrollTop=Math.max(0,(scroll.scrollHeight-scroll.clientHeight)/2);
});
$('kernelForm').addEventListener('submit',event=>{
    event.preventDefault();
    try {
        if(!kernelDraft) return;
        const values=[...kernelDraft.values];
        for(const field of $('kernelGrid').querySelectorAll('input')) {if(field.value===''||!field.checkValidity())throw new Error('Enter a value from −1000 to 1000 in every cell.');values[Number(field.dataset.kernelIndex)]=Number(field.value);}
        update_config(kernelDraft.shape==='hexagon'?{custom_hex_kernel:values}:{custom_kernel:values});$('kernelModal').close();
    }catch(error){$('kernelError').textContent=error.message;}
});
$('kernelModal').addEventListener('close',()=>{kernelDraft=null;});

// Freehand additions are a modal draft, stored as ordinary sources only on Apply.
let sourceStrokes=[],sourceGesture=null,sourceDrawMapping=null,sourceDrawExtent=null;
function source_drawing() { return sourceGesture ? [...sourceStrokes,sourceGesture.points] : sourceStrokes; }
function draw_source_editor() {
    if(!$('resonatorModal').open || $('sourceFreehand').hidden) return;
    const cfg=config.get(),available=MAX_SOURCES-cfg.waves_list.length;
    let points=[],overflow=false,error='';
    try { ({points,overflow}=freehand_points(source_drawing(),Number($('sourceSpacing').value),available)); }
    catch(e) { error=e.message; }
    const template={amplitude:1,frequency:2,phase_multiplier:-1,phase_offset:0,waveform:'sine'};
    sourceDrawMapping=update_position_preview({...cfg,waves_list:[...cfg.waves_list,...points.map(p=>({...template,...p}))]},{preview:$('sourceDrawCanvas'),caption:null,extent:sourceDrawExtent,draftStart:cfg.waves_list.length});
    if(sourceDrawExtent===null)sourceDrawExtent=sourceDrawMapping?.extent||10;
    $('sourceDrawBudget').textContent=error || (overflow?`Drawing exceeds the ${available} available source${available===1?'':'s'}. Increase Source spacing or undo a stroke.`:`${points.length} new sources · ${cfg.waves_list.length} existing · ${MAX_SOURCES} maximum`);
    $('sourceDrawBudget').classList.toggle('form-error',!!error||overflow);
    $('sourceDrawUndo').disabled=!sourceStrokes.length||!!sourceGesture;$('sourceDrawClear').disabled=!sourceStrokes.length||!!sourceGesture;
    $('sourceApplyButton').disabled=!!error||overflow||!points.length||!!sourceGesture;
}
function sync_source_pattern() {
    const pattern=editIndex===null?$('sourcePattern').value:'single';
    $('sourceCountField').hidden=!['circle','line'].includes(pattern);$('sourceCircle').hidden=pattern!=='circle';$('sourceLine').hidden=pattern!=='line';$('sourceCenter').hidden=!['single','circle'].includes(pattern);$('sourceFreehand').hidden=pattern!=='freehand';
    for(const id of ['sourceCountField','sourceCircle','sourceLine','sourceCenter','sourceFreehand']) for(const input of $(id).querySelectorAll('input')) input.disabled=$(id).hidden;
    $('sourcePatternField').hidden=editIndex!==null;
    $('edit_x').parentElement.firstChild.textContent=pattern==='circle'?'Center X':'X';$('edit_y').parentElement.firstChild.textContent=pattern==='circle'?'Center Y':'Y';
    $('sourceApplyButton').disabled=false;$('resonatorError').textContent='';draw_source_editor();
}
function source_pointer(event,mapping) {
    const bounds=$('sourceDrawCanvas').getBoundingClientRect(),p=mapping.pointAt(Math.max(bounds.left+1,Math.min(bounds.right-1,event.clientX)),Math.max(bounds.top+1,Math.min(bounds.bottom-1,event.clientY)));
    $('sourceDrawCoordinates').textContent=`x: ${p.x.toFixed(3)} · y: ${p.y.toFixed(3)}`;
    // The preview shows rotated positions; store the inverse so Apply stays under the pointer.
    const a=config.get().resonatorRotationDegrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    return {x:p.x*c+p.y*s,y:-p.x*s+p.y*c};
}
$('sourceSpacing').addEventListener('input',draw_source_editor);
$('sourceDrawUndo').addEventListener('click',()=>{sourceStrokes.pop();$('resonatorError').textContent='';draw_source_editor();});
$('sourceDrawClear').addEventListener('click',()=>{sourceStrokes=[];$('resonatorError').textContent='';draw_source_editor();});
for(const [id,factor]of [['sourceDrawZoomIn',1/1.5],['sourceDrawZoomOut',1.5]])$(id).addEventListener('click',()=>{sourceDrawExtent=Math.max(.001,Math.min(2e6,(sourceDrawExtent||10)*factor));draw_source_editor();});
$('sourceDrawHome').addEventListener('click',()=>{sourceDrawExtent=null;draw_source_editor();});
$('sourceDrawCanvas').addEventListener('pointerdown',event=>{
    if(event.button!==0||!sourceDrawMapping||sourceGesture)return;
    event.preventDefault();$('sourceDrawCanvas').setPointerCapture(event.pointerId);sourceGesture={pointer:event.pointerId,mapping:sourceDrawMapping,points:[source_pointer(event,sourceDrawMapping)]};$('resonatorError').textContent='';draw_source_editor();
});
$('sourceDrawCanvas').addEventListener('pointermove',event=>{
    const mapping=sourceGesture?.mapping||sourceDrawMapping;if(!mapping)return;
    const p=source_pointer(event,mapping);if(!sourceGesture||sourceGesture.pointer!==event.pointerId)return;
    const points=sourceGesture.points,last=points.at(-1),minimum=mapping.extent/Math.max(1,$('sourceDrawCanvas').clientHeight);
    if(Math.hypot(p.x-last.x,p.y-last.y)>minimum) {
        if(points.length>=8192)sourceGesture.error='This stroke is too long. Draw shorter strokes.';
        else points.push(p);
    }
    draw_source_editor();
});
function finish_source_gesture(event,cancel=false) {
    if(!sourceGesture||sourceGesture.pointer!==event.pointerId)return;
    const gesture=sourceGesture;sourceGesture=null;
    if(!cancel&&!gesture.error){const p=source_pointer(event,gesture.mapping),last=gesture.points.at(-1);if(p.x!==last.x||p.y!==last.y)gesture.points.push(p);sourceStrokes.push(gesture.points);}
    if(gesture.error)$('resonatorError').textContent=gesture.error;
    draw_source_editor();
}
$('sourceDrawCanvas').addEventListener('pointerup',event=>finish_source_gesture(event));$('sourceDrawCanvas').addEventListener('pointercancel',event=>finish_source_gesture(event,true));
$('sourceDrawCanvas').addEventListener('lostpointercapture',event=>finish_source_gesture(event,true));
$('resonatorModal').addEventListener('close',()=>{sourceStrokes=[];sourceGesture=null;sourceDrawMapping=null;sourceDrawExtent=null;});
new ResizeObserver(draw_source_editor).observe($('sourceDrawCanvas'));
$('sourcePattern').addEventListener('change',sync_source_pattern);
function edit_resonator(index=null) {
    editIndex=index;sourceStrokes=[];sourceGesture=null;sourceDrawMapping=null;sourceDrawExtent=null;
    const r=index===null?{...(config.get().waves_list[0]||{amplitude:1,frequency:2,phase_multiplier:-1,phase_offset:0,waveform:mode==='particles'?'sine':'sinc'}),x:0,y:0}:config.get().waves_list[index];
    for(const key of ['x','y','amplitude','frequency','phase_multiplier','phase_offset','waveform']) $('edit_'+key).value=r[key];
    $('sourcePattern').value='single';sync_source_pattern();
    $('resonatorError').textContent='';$('resonatorModalTitle').textContent=index===null?'Add wave sources':`Edit wave source ${index+1}`;open_dialog('resonatorModal');
}
$('resonatorsList').addEventListener('change',()=>{selectedIndex=Number($('resonatorsList').value);sync_source_selection();update_position_preview(config.get());});
$('resonatorsList').addEventListener('dblclick',()=>{if(config.get().waves_list.length)edit_resonator(selectedIndex);});
$('mobileSourcesList').addEventListener('click',event=>{
    const row=event.target.closest('[data-source-index]');if(!row)return;
    selectedIndex=Number(row.dataset.sourceIndex);sync_source_selection();$('mobileSourcesList').focus({preventScroll:true});update_position_preview(config.get());
});
$('mobileSourcesList').addEventListener('keydown',event=>{
    const count=config.get().waves_list.length;if(!count)return;
    if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
        event.preventDefault();selectedIndex=event.key==='Home'?0:event.key==='End'?count-1:Math.max(0,Math.min(count-1,selectedIndex+(event.key==='ArrowDown'?1:-1)));sync_source_selection();$('mobileSourcesList').children[selectedIndex].scrollIntoView({block:'nearest'});update_position_preview(config.get());
    }
});
$('mobileSourcesList').addEventListener('dblclick',()=>{if(config.get().waves_list.length)edit_resonator(selectedIndex);});
$('addResonatorButton').addEventListener('click',()=>edit_resonator());$('editResonatorButton').addEventListener('click',()=>edit_resonator(selectedIndex));
$('removeResonatorButton').addEventListener('click',()=>update_config({waves_list:config.get().waves_list.filter((_,i)=>i!==selectedIndex)}));
$('resonatorForm').addEventListener('submit',event=>{
    event.preventDefault();
    try {
        if(sourceGesture)throw new Error('Finish the current stroke before applying.');
        const r={};
        for(const key of ['x','y','amplitude','frequency','phase_multiplier','phase_offset']) {if(!$('edit_'+key).disabled&&$('edit_'+key).value==='')throw new Error('Complete every wave source field.');r[key]=Number($('edit_'+key).value);}
        r.waveform=mode==='particles'?'sine':$('edit_waveform').value;
        let list;
        if(editIndex===null) {
            list=add_sources(config.get().waves_list,mode,$('sourcePattern').value,r,{
                count:Number($('sourceCount').value),radius:Number($('sourceCircleRadius').value),rotation:Number($('sourceCircleRotation').value),
                startX:Number($('sourceStartX').value),startY:Number($('sourceStartY').value),endX:Number($('sourceEndX').value),endY:Number($('sourceEndY').value),
                strokes:sourceStrokes,spacing:Number($('sourceSpacing').value)
            });selectedIndex=config.get().waves_list.length;
        } else {list=[...config.get().waves_list];list[editIndex]=(mode==='particles'?validate_source:validate_resonator)(r);}
        update_config({waves_list:list});$('resonatorModal').close();
    } catch(error) {$('resonatorError').textContent=error.message;}
});
function edit_point(index=null) {
    editPointIndex=index; const p=index===null?{x:0,y:0,value:1}:config.get().starting_points[index];
    $('pointX').value=p.x; $('pointY').value=p.y; $('pointValue').value=p.value; $('pointError').textContent=''; $('pointTitle').textContent=index===null?'Add starting point':`Edit starting point ${index+1}`; open_dialog('pointModal');
}
$('startingPointsList').addEventListener('change',()=>{pointIndex=Number($('startingPointsList').value);});
$('startingPointsList').addEventListener('dblclick',()=>{if(config.get().starting_points.length) edit_point(pointIndex);});
$('addPointButton').addEventListener('click',()=>edit_point()); $('editPointButton').addEventListener('click',()=>edit_point(pointIndex));
$('removePointButton').addEventListener('click',()=>update_config({starting_points:config.get().starting_points.filter((_,i)=>i!==pointIndex)}));
$('pointForm').addEventListener('submit',event=>{
    event.preventDefault();
    try {
        const p=validate_point({x:Number($('pointX').value),y:Number($('pointY').value),value:Number($('pointValue').value)}), list=[...config.get().starting_points];
        if(editPointIndex===null) {list.push(p);pointIndex=list.length-1;} else list[editPointIndex]=p;
        update_config({starting_points:list}); $('pointModal').close();
    } catch(error) { $('pointError').textContent=error.message; }
});
$('addCircleButton').addEventListener('click',()=>{$('circleError').textContent='';open_dialog('circleModal');});
$('circleForm').addEventListener('submit',event=>{
    event.preventDefault();
    try {
        const points=circle_points(Number($('circleCount').value),Number($('circleRadius').value),Number($('circleValue').value),Number($('circleX').value),Number($('circleY').value));
        const list=[...config.get().starting_points,...points]; pointIndex=config.get().starting_points.length; update_config({starting_points:list}); $('circleModal').close();
    } catch(error) { $('circleError').textContent=error.message; }
});

// View navigation, including rotation-aware pan and cursor-anchored zoom.
function zoom(factor, anchor = null) {
    const cfg = config.get(), bounds = canvas.getBoundingClientRect();
    const x = anchor?.x ?? bounds.width / 2, y = anchor?.y ?? bounds.height / 2;
    const before = screen_to_world(x, y, bounds.width, bounds.height, cfg);
    const yHeight = Math.max(0.0001, Math.min(100000, cfg.yHeight * factor));
    const after = screen_to_world(x, y, bounds.width, bounds.height, { ...cfg, yHeight });
    update_config({ yHeight, xCenter: cfg.xCenter + before.x - after.x, yCenter: cfg.yCenter + before.y - after.y });
}
$('zoomInButton').addEventListener('click', () => zoom(1 / 1.5));
$('zoomOutButton').addEventListener('click', () => zoom(1.5));
$('homeButton').addEventListener('click',()=>{
    if(!renderer) return;
    const bounds=canvas.getBoundingClientRect(),cfg=config.get();
    if(mode==='particles'&&cfg.boundary==='None'){const extent=Math.max(3,...cfg.waves_list.map(p=>Math.hypot(p.x,p.y)),...cfg.walls_list.flatMap(w=>wall_points(w).map(p=>Math.hypot(p.x,p.y))),...cfg.starting_points.map(p=>Math.hypot(p.x,p.y)));update_config({xCenter:0,yCenter:0,yHeight:extent*2.4*Math.max(1,bounds.height/bounds.width),rotationDegrees:0});}
    else if(mode==='particles') {const d=renderer.domain;update_config({xCenter:0,yCenter:0,yHeight:1.08*Math.max(d.worldHeight,d.worldWidth*bounds.height/bounds.width),rotationDegrees:0});}
    else {const extent=Math.max(['Rectangle','Ellipse'].includes(cfg.boundary)?Math.hypot(cfg.boundaryWidth,cfg.boundaryHeight)/2:cfg.boundary==='None'?0:cfg.radius,...cfg.waves_list.map(r=>Math.hypot(r.x,r.y)),2);update_config({xCenter:0,yCenter:0,yHeight:extent*2.2*Math.max(1,bounds.height/bounds.width),rotationDegrees:0});}
});
for(const surface of Object.values(canvases)) surface.addEventListener('wheel', event => {
    event.preventDefault(); const bounds = canvas.getBoundingClientRect();
    zoom(Math.exp(Math.max(-1, Math.min(1, event.deltaY * .001))), { x: event.clientX - bounds.left, y: event.clientY - bounds.top });
}, { passive: false });
const pointers = new Map();
let previousGesture = null;
function gesture() {
    const values = [...pointers.values()];
    return { x: values.reduce((sum, p) => sum + p.x, 0) / values.length, y: values.reduce((sum, p) => sum + p.y, 0) / values.length,
        distance: values.length > 1 ? Math.hypot(values[0].x - values[1].x, values[0].y - values[1].y) : null };
}
for(const surface of Object.values(canvases)) surface.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId); pointers.set(event.pointerId, { x: event.clientX, y: event.clientY }); previousGesture = gesture();
});
for(const surface of Object.values(canvases)) surface.addEventListener('pointermove', event => {
    const bounds = canvas.getBoundingClientRect();
    hudPointer={x:event.clientX,y:event.clientY};request_render();
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const next = gesture(), cfg = config.get();
    if (previousGesture) {
        const before = screen_to_world(previousGesture.x - bounds.left, previousGesture.y - bounds.top, bounds.width, bounds.height, cfg);
        const after = screen_to_world(next.x - bounds.left, next.y - bounds.top, bounds.width, bounds.height, cfg);
        update_config({ xCenter: cfg.xCenter + before.x - after.x, yCenter: cfg.yCenter + before.y - after.y });
        if (next.distance && previousGesture.distance) zoom(previousGesture.distance / Math.max(1, next.distance), { x: next.x - bounds.left, y: next.y - bounds.top });
    }
    previousGesture = next;
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) for(const surface of Object.values(canvases)) surface.addEventListener(name, event => { pointers.delete(event.pointerId); previousGesture = pointers.size ? gesture() : null; });
for(const surface of Object.values(canvases)) surface.addEventListener('pointerleave', () => { hudPointer=null;$('coordinates').hidden = true; });
$('gotoButton').addEventListener('click', () => {
    const cfg = config.get(); $('gotoX').value = cfg.xCenter; $('gotoY').value = cfg.yCenter; $('gotoHeight').value = cfg.yHeight;
    $('gotoError').textContent = ''; open_dialog('gotoModal');
});
$('gotoForm').addEventListener('submit', event => {
    event.preventDefault();
    try { update_config({ xCenter: Number($('gotoX').value), yCenter: Number($('gotoY').value), yHeight: Number($('gotoHeight').value) }); $('gotoModal').close(); }
    catch (error) { $('gotoError').textContent = error.message; }
});
function set_sidebar_open(open) {
    document.body.classList.toggle('sidebar-hidden', !open);
    $('hideControlPanelButton').setAttribute('aria-expanded', String(open));
    $('openControlPanelButton').setAttribute('aria-expanded', String(open));
    $(open ? 'hideControlPanelButton' : 'openControlPanelButton').focus({ preventScroll: true });
    request_render();
}
$('hideControlPanelButton').addEventListener('click', () => set_sidebar_open(false));
$('openControlPanelButton').addEventListener('click', () => set_sidebar_open(true));
$('mobileMenuButton').addEventListener('click', () => { const open = $('navigation').classList.toggle('menu-open'); $('mobileMenuButton').setAttribute('aria-expanded', String(open)); });

// Keep the normal sidebar state so leaving fullscreen restores the prior layout.
let fullscreenRequested = false;
function set_fullscreen_layout(active) {
    const changed = document.body.classList.contains('fullscreen-mode') !== active;
    document.body.classList.toggle('fullscreen-mode', active);
    $('fullscreenButton').setAttribute('aria-pressed', String(active));
    $('fullscreenButton').setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
    $('fullscreenButton').title = active ? 'Exit fullscreen (Esc)' : 'Enter fullscreen';
    if (active) { $('navigation').classList.remove('menu-open'); $('mobileMenuButton').setAttribute('aria-expanded', 'false'); }
    if (changed && !document.querySelector('dialog[open]')) $('fullscreenButton').focus({ preventScroll: true });
    request_render();
}
async function exit_fullscreen() {
    fullscreenRequested = false; set_fullscreen_layout(false);
    if (document.fullscreenElement === document.documentElement) {
        try { await document.exitFullscreen(); }
        catch { fullscreenRequested = document.fullscreenElement === document.documentElement; set_fullscreen_layout(fullscreenRequested); }
    }
}
async function enter_fullscreen() {
    fullscreenRequested = true; set_fullscreen_layout(true);
    try {
        if (document.documentElement.requestFullscreen && document.fullscreenEnabled !== false) {
            await document.documentElement.requestFullscreen();
            if (!fullscreenRequested) await exit_fullscreen();
        }
    } catch {} // The full-view layout also works in browsers without native fullscreen.
}
$('fullscreenButton').addEventListener('click', () => {
    if (document.body.classList.contains('fullscreen-mode')) exit_fullscreen(); else enter_fullscreen();
});
document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement === document.documentElement) {
        if (fullscreenRequested) set_fullscreen_layout(true); else exit_fullscreen();
    } else { fullscreenRequested = false; set_fullscreen_layout(false); }
});
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && document.body.classList.contains('fullscreen-mode')) exit_fullscreen();
});


function download_blob(blob, filename) {
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function share_url() {
    const url = new URL('https://cymatics.art/'); url.searchParams.set('config', JSON.stringify(export_config(false))); return url.href;
}
const actions = {
    share() { $('shareURL').value = share_url(); open_dialog('shareModal'); },
    save() {
        clear_loop_search();
        const cfg = config.get();
        saveCropBounds = boundary_view_bounds(cfg, scene.geometry);
        saveCropApplied = false; saveView = camera_view(cfg); saveZoomReference = default_document()[mode].yHeight;
        sync_save_zoom();
        $('cropMarginError').hidden = true;
        $('cropHint').textContent = saveCropBounds ? 'Crop fits the boundary by adjusting zoom and framing. Your output width and height stay unchanged.' : 'Crop requires a closed boundary. Zoom and output dimensions remain available.';
        sync_save_mode(true);
        $('saveError').textContent = ''; open_dialog('saveModal');
    },
    open() { $('openFileInput').value = ''; $('openError').textContent = ''; open_dialog('openModal'); },
    help() { open_dialog('helpModal'); }
};
function camera_view(cfg) { return {xCenter:cfg.xCenter,yCenter:cfg.yCenter,yHeight:cfg.yHeight,rotationDegrees:cfg.rotationDegrees}; }
function sync_save_zoom() { $('saveZoom').value=+(100*saveZoomReference/saveView.yHeight).toPrecision(12); }
function export_view(cfg) {
    const value=Number($('saveZoom').value);
    if(!$('saveZoom').value||!Number.isFinite(value)||value<=0||!Number.isFinite(saveView?.yHeight)||saveView.yHeight<.0001||saveView.yHeight>100000) throw new Error('Enter a positive zoom with a view height from 0.0001 to 100000 graph units.');
    return {...cfg,...saveView};
}
function crop_margin() {
    const value=Number($('cropMargin').value);
    if($('cropMargin').value===''||!Number.isInteger(value)||value<0||value>2047)throw new Error('Enter a whole-pixel margin from 0 to 2047.');
    return value;
}
function sync_crop_margin() {
    const active=$('saveType').value!=='html'&&!!saveCropBounds;
    $('cropMarginOptions').hidden=!active;
    $('cropMargin').disabled=!active||saveBusy||loopBusy;
    $('cropMarginHint').textContent=($('saveType').value==='video'?'Background':'Transparent')+' margin applied when you click Crop to boundary. Later size or zoom edits can change the margin.';
}
function validate_export_framing() {
    $('saveFramingError').hidden=true;
    try {
        const width=Number($('saveWidth').value),height=Number($('saveHeight').value);
        if(![width,height].every(v=>Number.isInteger(v)&&v>=1&&v<=4096)||width*height>12000000)throw new Error('Choose dimensions from 1 to 4096 px, up to 12 megapixels.');
        export_view(config.get());return true;
    }catch(error){$('saveFramingError').textContent=error.message;$('saveFramingError').hidden=false;return false;}
}
function set_export_size(size, even = true) {
    if(even&&$('saveType').value==='video')size=even_video_dimensions(size.width,size.height);
    $('saveWidth').value=size.width;$('saveHeight').value=size.height;
}
function set_save_dimensions() { set_export_size({width:Math.min(4096,Math.max(1,canvas.width)),height:Math.min(4096,Math.max(1,canvas.height))}); }
$('cropBoundary').addEventListener('click',()=>{
    if(!saveCropBounds||saveBusy||loopBusy)return;
    $('saveError').textContent='';$('cropMarginError').hidden=true;
    try {
        const width=Number($('saveWidth').value),height=Number($('saveHeight').value),margin=crop_margin();
        if(![width,height].every(v=>Number.isInteger(v)&&v>=1&&v<=4096)||width*height>12000000)throw new Error('Choose dimensions from 1 to 4096 px, up to 12 megapixels.');
        const view=crop_view_config(config.get(),saveCropBounds,width,height,margin);
        saveView=camera_view(view);saveCropApplied=true;sync_save_zoom();
        clear_loop_search();update_save_summary();
    }catch(error){$('cropMarginError').textContent=error.message;$('cropMarginError').hidden=false;}
});
$('cropMargin').addEventListener('input',()=>{$('cropMarginError').hidden=true;});
$('saveZoom').addEventListener('input',()=>{
    const zoom=Number($('saveZoom').value);
    saveView={...saveView,yHeight:$('saveZoom').value&&Number.isFinite(zoom)&&zoom>0?100*saveZoomReference/zoom:NaN};
    $('saveError').textContent='';clear_loop_search();update_save_summary();
});
for(const id of ['saveWidth','saveHeight']) {
    $(id).addEventListener('input',()=>{
        $('saveError').textContent='';if($('saveType').value==='video')$('videoResolution').value='custom';
        update_save_summary();
    });
    $(id).addEventListener('change',()=>{
        if($('saveType').value!=='video')return;
        set_export_size(even_video_dimensions(Number($('saveWidth').value),Number($('saveHeight').value)));update_save_summary();
    });
}

function video_supported() {
    return (typeof VideoEncoder === 'function' && typeof VideoFrame === 'function') || (supported_video_formats().length > 0 && typeof HTMLCanvasElement.prototype.captureStream === 'function');
}

function selected_video_plan() {
    const plan = video_plan({...config.get(),mode}, { width: Number($('saveWidth').value), height: Number($('saveHeight').value), fps: Number($('videoFps').value), cycles:Number($('videoCycles').value), frames: Number($('videoFrames').value), startFrame: Number($('videoStartFrame').value) });
    export_view(config.get());
    return plan;
}

async function update_save_summary() {
    const request = ++videoSummaryRequest;
    if ($('saveType').value === 'html') {
        $('saveImageButton').disabled = saveBusy || loopBusy;
        return;
    }
    const framingValid = validate_export_framing();
    if ($('saveType').value !== 'video') {
        $('saveImageButton').disabled = saveBusy || loopBusy || !framingValid;
        return;
    }
    $('saveImageButton').disabled = true;
    if (!framingValid) { $('videoSummary').textContent = $('saveFramingError').textContent; return; }
    if (!video_supported()) {
        $('videoSummary').textContent = 'Video export is unavailable in this browser. Image, HTML, and JSON saving are still available.';
        return;
    }
    try {
        const plan = selected_video_plan();
        $('videoSummary').textContent = 'Checking video support…';
        const [format] = await video_export_formats(plan);
        if (request !== videoSummaryRequest || $('saveType').value !== 'video') return;
        if (!format) throw new Error('No video encoder supports this resolution. Try a smaller size.');
        $('videoSummary').textContent = `${format.label} · ${plan.width} × ${plan.height} · ${plan.duration.toFixed(2)} seconds · ${plan.totalFrames} frames${mode==='particles'?` · starting frame ${plan.startFrame}`:` · ${plan.cycles} phase cycle${plan.cycles===1?'':'s'}`}${format.live ? ' · live recording' : ''}`;
        $('saveImageButton').disabled = saveBusy || loopBusy;
        $('saveFilename').value = video_filename($('saveFilename').value, format.extension);
    } catch (error) {
        if (request === videoSummaryRequest) $('videoSummary').textContent = error.message;
    }
}

function apply_video_resolution() {
    try {
        const selected = $('videoResolution').value;
        if (selected !== 'custom') {
            const width=Number($('saveWidth').value),height=Number($('saveHeight').value);
            const aspect=width>0&&height>0?width/height:canvas.width/canvas.height;
            set_export_size(linked_dimensions(Number(selected),aspect,'height'));
        } else {
            set_export_size(even_video_dimensions(Number($('saveWidth').value), Number($('saveHeight').value)));
        }
        update_save_summary();
    } catch (error) {
        ++videoSummaryRequest; $('videoSummary').textContent = error.message; $('saveImageButton').disabled = true;
    }
}

function sync_save_mode(resetDimensions = false) {
    const video = $('saveType').value === 'video', html = $('saveType').value === 'html', format = supported_video_formats()[0];
    $('saveFraming').hidden = html; $('saveDimensions').hidden = html;
    $('cropBoundary').disabled = html || saveBusy || loopBusy || !saveCropBounds;
    $('saveZoom').disabled=html||saveBusy||loopBusy;
    $('videoResolution').disabled = !video || saveBusy || loopBusy;
    for (const id of ['saveWidth', 'saveHeight']) $(id).disabled = html || saveBusy || loopBusy;
    $('videoOptions').hidden = !video;
    $('loopFinder').hidden=!video||mode!=='particles';
    for(const field of $('loopSearchSettings').querySelectorAll('input,select')) field.disabled=!video||mode!=='particles'||saveBusy||loopBusy;
    $('findLoopButton').disabled=saveBusy||loopBusy;
    $('useLoopButton').disabled=saveBusy||loopBusy;
    sync_crop_margin();
    for(const id of ['videoFps','videoFrames','videoStartFrame','videoCycles']) $(id).disabled=!video||saveBusy||loopBusy||(id==='videoCycles'?mode!=='continuous':id==='videoFrames'||id==='videoStartFrame'?mode!=='particles':false);
    $('saveJsonButton').hidden = video || html;
    $('saveDescription').textContent=html?'Save a self-contained HTML app with both modes, your settings, and the saved step. Particle mode reconstructs the simulation when opened.':video?(mode==='particles'?'Save consecutive cellular frames from the selected starting frame.':'Save complete phase cycles with evenly spaced frames.'):'Save a PNG with both modes and the complete particle state embedded.';
    $('saveViewHint').textContent=html?'Open the saved HTML file offline. Particle mode fast-forwards to the saved step, then resumes if it was playing.':video?'Exports the framing above and preserves the live simulation.':'Exports the framing above at the chosen size; both modes are included for reopening.';
    $('videoTimingHint').textContent=mode==='particles'?'Starting frame 1 is Step 0. Each output frame advances one cellular step; FPS sets playback speed.':'Phase cycles include equal steps around the full cycle without duplicating the endpoint.';
    $('videoTimingHint').textContent+=' MP4 is preferred, with WebM as a fallback. Keep this tab visible while exporting.';
    $('saveImageButton').textContent = saveBusy ? (video ? 'Exporting…' : 'Saving…') : html ? 'Save HTML' : video ? 'Save video' : 'Save image';
    $('saveImageButton').disabled = saveBusy || loopBusy || (video && !video_supported());
    $('saveFilename').value = video_filename($('saveFilename').value, html ? 'html' : video ? (format?.extension || 'webm') : 'png');
    for (const id of ['saveWidth', 'saveHeight']) { $(id).min = video ? '2' : '1'; $(id).step = video ? '2' : '1'; }
    if (resetDimensions && !html) { set_save_dimensions(); if (video) apply_video_resolution(); }
    update_save_summary();
}

function set_save_busy(busy, video) {
    saveBusy = busy; $('saveForm').setAttribute('aria-busy', String(busy));
    for (const id of ['saveType', 'videoResolution', 'videoFps', 'videoFrames', 'videoStartFrame', 'videoCycles', 'saveWidth', 'saveHeight', 'saveFilename', 'cropBoundary', 'cropMargin', 'saveZoom', 'saveJsonButton', 'loopLockColors']) $(id).disabled = busy;
    $('videoProgress').hidden = !busy || !video;
    if (busy && video) { $('videoProgressBar').value = 0; $('videoProgressText').textContent = 'Starting video encoder…'; }
    sync_save_mode(false);
}

$('saveType').addEventListener('change', () => { $('saveError').textContent = ''; sync_save_mode(false);if($('saveType').value==='video')apply_video_resolution(); });
$('videoResolution').addEventListener('change', apply_video_resolution);
for (const id of ['videoFps', 'videoFrames', 'videoStartFrame', 'videoCycles']) $(id).addEventListener('input', update_save_summary);
$('cancelVideoButton').addEventListener('click', () => videoController?.abort());
$('saveModal').addEventListener('close', () => {videoController?.abort();clear_loop_search();});

function loop_key(){const cfg=export_mode('particles',false);delete cfg.step;delete cfg.sourceStep;return JSON.stringify([cfg,$('saveWidth').value,$('saveHeight').value,saveView,saveCropApplied]);}
function applied_loop_valid(){return mode==='particles'&&appliedLoop&&appliedLoop.key===loop_key()&&Number($('videoStartFrame').value)===appliedLoop.startFrame&&Number($('videoFrames').value)===appliedLoop.frames;}
function stop_loop_preview(){if(loopPreviewFrame!==null)cancelAnimationFrame(loopPreviewFrame);loopPreviewFrame=null;}
function clear_loop_search(){
    loopController?.abort();stop_loop_preview();loopSession?.system.dispose();loopSession=null;appliedLoop=null;
    $('loopResult').hidden=true;$('loopPreview').replaceChildren();$('loopStatus').textContent='';
}
function set_loop_busy(busy){
    loopBusy=busy;$('loopFinder').setAttribute('aria-busy',String(busy));$('loopSearchProgress').hidden=!busy;
    for(const id of ['saveType','videoResolution','videoFps','videoFrames','videoStartFrame','saveWidth','saveHeight','saveFilename','cropBoundary','cropMargin','saveZoom','saveJsonButton'])$(id).disabled=busy;
    sync_save_mode(false);
}
function update_loop_summary(){
    if(!loopSession)return;const fps=Number($('videoFps').value)||30;
    $('loopResultSummary').textContent=`Verified loop · starting frame ${loopSession.startFrame.toLocaleString()} · ${loopSession.frames.toLocaleString()} frames · ${(loopSession.frames/fps).toFixed(2)} seconds · cycle difference ${(loopSession.error*100).toPrecision(2)}%.`;
}
function preview_loop(){
    stop_loop_preview();const session=loopSession;if(!session)return;
    let previous=null,elapsed=0,index=0;
    session.system.restore_checkpoint(session.checkpoint);
    function draw(time){
        if(loopSession!==session||!$('saveModal').open||$('saveType').value!=='video'||document.hidden)return;
        if(previous!==null){elapsed+=Math.min(250,time-previous);const fps=Number($('videoFps').value)||30,count=Math.floor(elapsed*fps/1000);if(count){elapsed-=count*1000/fps;for(let i=0;i<Math.min(count,session.frames);i++){index++;if(index>=session.frames){index=0;session.system.restore_checkpoint(session.checkpoint);}else session.system.advance();}}}
        previous=time;session.system.draw({...session.view,...($('loopLockColors').checked?session.range:{})});loopPreviewFrame=requestAnimationFrame(draw);
    }
    loopPreviewFrame=requestAnimationFrame(draw);
}
$('findLoopButton').addEventListener('click',async()=>{
    if(loopBusy||saveBusy||mode!=='particles')return;
    clear_loop_search();const controller=new AbortController();loopController=controller;let system;
    try{
        const cfg=export_mode('particles',false),fps=Number($('videoFps').value),width=Number($('saveWidth').value),height=Number($('saveHeight').value);
        video_plan({...cfg,mode:'particles'},{width,height,fps,frames:1,startFrame:1});
        for(const input of $('loopSearchSettings').querySelectorAll('input'))if(!input.value||!input.checkValidity())throw new Error('Complete the loop search settings with values inside their limits.');
        const view=export_view(cfg);
        const preview=document.createElement('canvas'),scale=Math.min(1,384/width,256/height);preview.width=Math.max(2,Math.round(width*scale));preview.height=Math.max(2,Math.round(height*scale));
        const key=loop_key();set_loop_busy(true);$('loopProgressBar').value=0;$('loopProgressText').textContent='Preparing a separate simulation…';
        await new Promise(resolve=>setTimeout(resolve,0));controller.signal.throwIfAborted();
        system=create_system(preview);
        const found=await find_particle_loop(system,cfg,{
            view,maxPeriod:Math.min(Number($('loopMaxFrames').value),18000,fps*300),maxSteps:Number($('loopMaxSteps').value),maxMilliseconds:Number($('loopMaxSeconds').value)*1000,tolerance:Number($('loopTolerance').value),signal:controller.signal,
            onProgress({stage,step,workSteps,maxSteps,elapsed,maxMilliseconds,error}){
                if(loopController!==controller)return;
                $('loopProgressBar').value=Math.min(1,Math.max(workSteps/maxSteps,elapsed/maxMilliseconds));
                $('loopProgressText').textContent=`${stage} · Step ${step.toLocaleString()} · ${workSteps.toLocaleString()} / ${maxSteps.toLocaleString()} search steps${Number.isFinite(error)&&error>0?` · state difference ${(error*100).toPrecision(2)}%`:''}`;
            }
        });
        controller.signal.throwIfAborted();if(loopController!==controller)return;
        loopSession={...found,system,view,key};system=null;$('loopLockColors').checked=true;$('loopLockRow').hidden=cfg.minOverride!==null&&cfg.maxOverride!==null;
        update_loop_summary();
        $('loopStatus').textContent='Preview the seam, then choose Use loop.';$('loopResult').hidden=false;$('loopPreview').replaceChildren(preview);preview_loop();
    }catch(error){if(loopController===controller)$('loopStatus').textContent=error.name==='AbortError'?'Search cancelled. Starting frame and Frames are unchanged.':error.message;}
    finally{system?.dispose();if(loopController===controller){loopController=null;set_loop_busy(false);}}
});
$('cancelLoopButton').addEventListener('click',()=>loopController?.abort());
$('useLoopButton').addEventListener('click',()=>{
    if(!loopSession||loopBusy||loopSession.key!==loop_key())return;
    $('videoStartFrame').value=loopSession.startFrame;$('videoFrames').value=loopSession.frames;
    appliedLoop={...loopSession,lockColors:$('loopLockColors').checked};$('loopStatus').textContent='Loop applied to Starting frame and Frames.';update_save_summary();
});
$('loopSearchForm').addEventListener('submit',event=>event.preventDefault());
$('loopLockColors').addEventListener('change',()=>{if(appliedLoop)appliedLoop.lockColors=$('loopLockColors').checked;preview_loop();});
for(const id of ['saveWidth','saveHeight','videoResolution','videoStartFrame','videoFrames']){
    $(id).addEventListener(id==='videoResolution'?'change':'input',()=>{if(loopBusy)return;clear_loop_search();});
}
$('saveType').addEventListener('change',()=>{if(!loopBusy)clear_loop_search();});
$('videoFps').addEventListener('input',()=>{
    if(!loopSession)return;
    const fps=Number($('videoFps').value);if(fps<1||fps>60||loopSession.frames/fps>300)clear_loop_search();else {update_loop_summary();preview_loop();}
});

document.addEventListener('visibilitychange',()=>{if(!document.hidden&&loopSession&&$('saveModal').open&&!saveBusy&&!loopBusy)preview_loop();});

document.querySelectorAll('[data-action]').forEach(button => button.addEventListener('click', actions[button.dataset.action]));
$('copyShareButton').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('shareURL').value); toast('Link copied.'); }
    catch { $('shareURL').focus(); $('shareURL').select(); toast('Select and copy the link with ⌘C / Ctrl+C.'); }
});
function save_html(filename, includeConfig = true) {
    const json = includeConfig ? JSON.stringify(export_config(false)).replace(/</g, '\\u003c') : 'null';
    const html = offlineDocument.replace(/(<script id="savedConfig" type="application\/json">)[\s\S]*?(<\/script>)/, (_, start, end) => start + json + end);
    download_blob(new Blob([html], { type: 'text/html' }), filename);
}
$('downloadAppButton').addEventListener('click', () => {
    save_html(`Cymatics.art_${APP_VERSION}.html`, false); toast('Downloaded the app with default settings.');
});
$('saveJsonButton').addEventListener('click', () => download_blob(new Blob([JSON.stringify(export_config(), null, 4)], { type: 'application/json' }), 'Cymatics.art.json'));

$('saveForm').addEventListener('submit',async event=>{
    event.preventDefault(); if(saveBusy||loopBusy) return;
    if ($('saveType').value === 'html') {
        $('saveError').textContent='';
        try {
            save_html(video_filename($('saveFilename').value, 'html'));
            $('saveModal').close(); toast('Saved an offline app with this pattern.');
        } catch(error) { $('saveError').textContent=error.message; }
        return;
    }
    if (!renderer) return;
    const video=$('saveType').value==='video'; $('saveError').textContent=''; let exportRenderer;
    try {
        const width=Number($('saveWidth').value),height=Number($('saveHeight').value),plan=video?selected_video_plan():null;
        if(![width,height].every(v=>Number.isInteger(v)&&v>=1&&v<=4096)||width*height>12000000) throw new Error('Choose dimensions from 1 to 4096 px, up to 12 megapixels.');
        stop_loop_preview();set_save_busy(true,video);
        const saved=export_mode(mode,!video), saveCanvas=document.createElement('canvas'); saveCanvas.width=width; saveCanvas.height=height;
        const crop=saveCropApplied;
        exportRenderer=mode==='particles'?create_system(saveCanvas,{transparentOutside:!video&&!!crop}):create_renderer(saveCanvas,{transparentOutside:!video&&!!crop}); if(mode==='particles') exportRenderer.reset(video&&applied_loop_valid()?{...saved,step:appliedLoop.startStep,sourceStep:appliedLoop.sourceStep}:saved,video?(applied_loop_valid()?appliedLoop.snapshot:null):saved.snapshot);
        let view=export_view(saved);
        if(video&&applied_loop_valid()&&appliedLoop.lockColors)view={...view,...appliedLoop.range};
        if(video) {
            videoController=new AbortController(); $('videoPreview').replaceChildren(saveCanvas);
            const signal=videoController.signal;
            while(mode==='particles'&&exportRenderer.step<plan.startStep) {
                signal.throwIfAborted();
                if(document.hidden) throw new Error('Keep this tab visible while preparing video.');
                exportRenderer.advance(Math.min(16,plan.startStep-exportRenderer.step));
                $('videoProgressText').textContent=`Preparing starting frame ${plan.startFrame} · Step ${exportRenderer.step} / ${plan.startStep}`;
                await new Promise(resolve=>setTimeout(resolve,0));
            }
            signal.throwIfAborted();
            const result=await record_video({canvas:saveCanvas,plan,signal,
                drawFrame(frame) { if(mode==='particles') { const target=plan.startStep+frame;if(exportRenderer.step<target)exportRenderer.advance(target-exportRenderer.step);exportRenderer.draw(view); } else exportRenderer.draw({...view,phase:video_phase(saved,frame,plan.framesPerCycle)},scene);exportRenderer.gl.flush(); },
                onFormat(format) { $('saveFilename').value=video_filename($('saveFilename').value,format.extension); },
                onProgress({frame,total}) { $('videoProgressBar').value=frame/total; $('videoProgressText').textContent=`Exporting · ${Math.round(frame/total*100)}% · frame ${frame} / ${total}`; }
            });
            download_blob(result.blob,video_filename($('saveFilename').value,result.format.extension)); videoController=null; $('saveModal').close(); toast(`Saved ${result.format.label} video.`);
        } else {
            exportRenderer.draw(view,scene);
            const png=await new Promise(resolve=>saveCanvas.toBlob(resolve,'image/png')); if(!png) throw new Error('The browser could not export this image. Try a smaller size.');
            const filename=$('saveFilename').value.trim()||'Cymatics.art.png';
            download_blob(await add_png_config(png,export_config(true,view)),filename.toLowerCase().endsWith('.png')?filename:filename+'.png'); $('saveModal').close(); toast('Saved image with both modes and complete particle state.');
        }
    } catch(error) { if(error.name==='AbortError') toast('Video export cancelled.'); else $('saveError').textContent=error.message; }
    finally { videoController=null; exportRenderer?.dispose(); $('videoPreview').replaceChildren(); set_save_busy(false,video);if(loopSession&&$('saveModal').open)preview_loop(); }
});

async function open_file(file) {
    if (!file) return;
    $('openError').textContent = '';
    try {
        if (file.size > 50 * 1024 * 1024) throw new Error('Please choose a file smaller than 50 MB.');
        const candidate = file.name.toLowerCase().endsWith('.json') ? JSON.parse(await file.text()) : await read_png_config(file);
        load_document(candidate); $('openModal').close(); toast('Pattern restored.');
    } catch (error) { $('openError').textContent = error.message; }
}
$('openFileInput').addEventListener('change', event => open_file(event.target.files[0]));
$('dropZone').addEventListener('dragover', event => { event.preventDefault(); $('dropZone').classList.add('drag-over'); });
$('dropZone').addEventListener('dragleave', () => $('dropZone').classList.remove('drag-over'));
$('dropZone').addEventListener('drop', event => { event.preventDefault(); $('dropZone').classList.remove('drag-over'); open_file(event.dataTransfer.files[0]); });


// A fixed step clock drives either discrete phase or cellular evolution.
let previousTime=null,elapsed=0;
function animate(time) {
    const cfg=config.get(),playing=mode==='particles'?cfg.playing:cfg.phaseMode==='animated';
    if(previousTime!==null&&renderer&&playing&&!restoring&&!document.hidden&&!document.querySelector('dialog[open]')) {
        elapsed=Math.min(1000,elapsed+Math.min(250,time-previousTime));
        const count=Math.min(8,Math.floor(elapsed*cfg.speed/1000));
        if(count>0) {
            elapsed-=count*1000/cfg.speed;
            if(mode==='particles') renderer.advance(count);
            else update_config({phase:phase_at_step(Math.round(cfg.phase/TAU*cfg.steps)+count,cfg.steps)});
            request_render();
        }
    } else elapsed=0;
    previousTime=time;requestAnimationFrame(animate);
}
for(const [key,surface] of Object.entries(canvases)) {
    surface.addEventListener('webglcontextlost',event=>{
        event.preventDefault();sessions[key].renderer=null;sessions[key].needsReset=true;
        if(mode===key){renderer=null;restoreEpoch++;restoring=false;show_error(new Error('Graphics context lost. Waiting for it to restore.'));}
    });
    surface.addEventListener('webglcontextrestored',()=>{
        if(mode!==key)return;
        try{activate_mode(key);toast('Graphics restored. The simulation restarted.');}catch(error){show_error(error);}
    });
}
const sceneEditor=create_scene_editor({getConfig:()=>config.get(),apply:update_config,isAdvanced:()=>advancedMode,openDialog:open_dialog,onApplied:()=>toast('Scene applied.')});
try {
    const params=new URLSearchParams(location.search),embedded=JSON.parse($('savedConfig').textContent);
    const candidate=params.has('config')?JSON.parse(params.get('config')):embedded;
    try {load_document(candidate);}catch(error){load_document(null);toast(`Could not restore settings: ${error.message}`);}
} catch(error) {show_error(error);}
config.subscribe(sync_ui);
new ResizeObserver(()=>{if(mode==='continuous'&&renderer&&scene)update_position_preview(config.get());}).observe($('resonatorCanvas'));
new ResizeObserver(request_render).observe($('mainView'));
requestAnimationFrame(animate);
