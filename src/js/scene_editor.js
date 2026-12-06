import { scene_grid, snapped_starting_point, set_starting_cells, draw_scene_cells } from './scene_grid.js';
// Draft-only scene editing. The preview is 2D; the simulation is rebuilt once on Apply.
import { rotate_point, boundary_geometry } from './geometry.js';
import { SCENE_SHAPES, shape_path, validate_shape, validate_outline } from './shapes.js';
import { wall_points, simplify_stroke, MAX_WALL_ITEMS, MAX_WALL_SEGMENTS } from './walls.js';
import { validate_source, validate_point, MAX_SOURCES, MAX_POINTS } from './cellular.js';
import { scene_walls, apply_scene_walls, append_scene_points, arrangement_points, describe_wall, scene_wall_path } from './scene.js';
const $=id=>document.getElementById(id), clone=value=>structuredClone(value);
const names={sources:'Wave Sources',walls:'Walls',starting:'Starting Values'};
const position=p=>`(${+p.x.toFixed(3)}, ${+p.y.toFixed(3)})`;

export function draw_scene(surface,cfg,walls,{extent=null,category='',selected=-1,gesture=null,thumbnail=false,center={x:0,y:0},grid=null,hover=null}={}) {
    const w=surface.clientWidth,h=surface.clientHeight;
    if(w<=0||h<=0)return null;
    const density=Math.min(window.devicePixelRatio||1,2),width=Math.round(w*density),height=Math.round(h*density);
    if(surface.width!==width||surface.height!==height){surface.width=width;surface.height=height;}
    const ctx=surface.getContext('2d');ctx.setTransform(density,0,0,density,0,0);
    const sources=cfg.waves_list.map(p=>rotate_point(p,cfg.resonatorRotationDegrees)),starting=cfg.starting_points;
    const paths=walls.map(wall=>wall.type==='legacy'?boundary_geometry(cfg).edges.flat():scene_wall_path(wall,cfg));
    const all=[...sources,...starting,...paths.flat()];
    extent=extent??Math.max(1,walls.length?0:cfg.radius,...all.map(p=>Math.max(Math.abs(p.x),Math.abs(p.y))))*1.15;
    const scale=Math.min(w,h)/(2*extent),xy=p=>[w/2+(p.x-center.x)*scale,h/2-(p.y-center.y)*scale];
    ctx.clearRect(0,0,w,h);ctx.fillStyle='#f3f4f6';ctx.fillRect(0,0,w,h);
    const limiting=walls.findIndex(w=>w.outer&&w.type!=='legacy');
    if(limiting>=0&&paths[limiting].length){
        ctx.beginPath();ctx.rect(0,0,w,h);paths[limiting].forEach((p,i)=>i?ctx.lineTo(...xy(p)):ctx.moveTo(...xy(p)));ctx.closePath();ctx.fillStyle='#d1d5db';ctx.fill('evenodd');
    }
    const cells=grid?draw_scene_cells(ctx,grid,{width:w,height:h,scale,center,starting,defaultValue:cfg.defaultValue,hover}):null;
    const zero=xy({x:0,y:0});
    ctx.strokeStyle='#d1d5db';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(zero[0],0);ctx.lineTo(zero[0],h);ctx.moveTo(0,zero[1]);ctx.lineTo(w,zero[1]);ctx.stroke();
    function path(points,color,width=2,fill=false) {
        if(!points.length)return;
        ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();
        points.forEach((p,i)=>i?ctx.lineTo(...xy(p)):ctx.moveTo(...xy(p)));
        if(points.length===1){ctx.arc(...xy(points[0]),Math.max(2,width/2),0,Math.PI*2);ctx.fillStyle=color;ctx.fill();}
        else {if(fill){ctx.closePath();ctx.fillStyle='#9ca3af18';ctx.fill();}ctx.stroke();}
    }
    walls.forEach((wall,i)=>{
        ctx.globalAlpha=category&&category!=='walls'?.4:1;
        const color=category==='walls'&&selected===i?'#2563eb':cfg.boundaryBorderColor,width=category==='walls'&&selected===i?3:2;
        if(wall.type==='legacy')boundary_geometry(cfg).edges.forEach(edge=>path(edge,color,width));
        else path(paths[i],color,width);
    });
    ctx.globalAlpha=category&&category!=='starting'?.35:1;
    starting.forEach((p,i)=>{
        const [x,y]=xy(grid?(snapped_starting_point(p,grid)||p):p);ctx.fillStyle=p.value<0?'#c76115':'#028477';ctx.beginPath();ctx.moveTo(x,y-4);ctx.lineTo(x+4,y);ctx.lineTo(x,y+4);ctx.lineTo(x-4,y);ctx.closePath();ctx.fill();
        if(category==='starting'&&selected===i){ctx.strokeStyle='#2563eb';ctx.lineWidth=2;ctx.strokeRect(x-7,y-7,14,14);}
    });
    ctx.globalAlpha=category&&category!=='sources'?.35:1;
    sources.forEach((p,i)=>{
        const [x,y]=xy(p);ctx.fillStyle='#ae1daf';ctx.beginPath();ctx.arc(x,y,thumbnail?3:5,0,Math.PI*2);ctx.fill();
        if(category==='sources'&&selected===i){ctx.strokeStyle='#2563eb';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,9,0,Math.PI*2);ctx.stroke();}
        if(!thumbnail&&sources.length<=32){ctx.fillStyle='#6b216d';ctx.font='11px ui-sans-serif, system-ui';ctx.fillText(String(i+1),x+8,y-6);}
    });
    ctx.globalAlpha=1;
    if(gesture?.points?.length)path(gesture.points,category==='walls'?'#2563eb':category==='sources'?'#df33e0':'#028477',2);
    return {extent,scale,cells,pointAt(clientX,clientY){const bounds=surface.getBoundingClientRect();return {x:center.x+(clientX-bounds.left-surface.clientLeft-w/2)/scale,y:center.y+(h/2-clientY+bounds.top+surface.clientTop)/scale};}};
}

export function create_scene_editor({getConfig,getGridConfig=value=>value,apply,isAdvanced,openDialog,onApplied}) {
    let cfg=null,walls=[],selection=-1,undo=[],extent=null,mapping=null,gesture=null,thumbnailKey='',selectionBase=null,lastCategory='sources',lastTool='point',viewCells=false,gridCache=null,gridKey='',center={x:0,y:0},hover=null;
    const category=()=>lastCategory,tool=()=>lastTool;
    const default_tool=()=>category()==='walls'?$('sceneShape').value:'point';
    function effective_tool() {
        if(tool()!=='edit'||selection<0)return tool();
        const item=list()[selection];if(category()!=='walls')return 'point';
        return item?.type==='shape'?item.shape:item?.type==='stroke'?'freehand':item?.type==='line'?'line':item?.type==='point'?'point':'edit';
    }
    const list=()=>category()==='sources'?cfg.waves_list:category()==='walls'?walls:cfg.starting_points;
    const fail=error=>{$('sceneError').textContent=error.message||String(error);};
    const clearError=()=>{$('sceneError').textContent='';};
    const controls=['sceneX','sceneY','sceneEndX','sceneEndY','sceneRadius','sceneWidth','sceneHeight','sceneRotation','sceneSides','sceneCount','sceneSpacing','sceneAmplitude','sceneFrequency','sceneMultiplier','sceneOffset','sceneValue'];
    $('sceneShape').append(...SCENE_SHAPES.map(shape=>new Option(shape==='Custom'?'Custom polygon':shape,shape)));
    const selection_values=()=>JSON.stringify([...controls.map(id=>$(id).value),$('sceneOuter').checked]);
    function flush_selected() {
        if(selectionBase!==null&&selection>=0&&tool()==='edit'&&selection_values()!==selectionBase){
            const before={cfg:clone(cfg),walls:clone(walls),selection};
            try{place(null,selection);selectionBase=selection_values();undo.push(before);if(undo.length>50)undo.shift();}
            catch(error){cfg=before.cfg;walls=before.walls;selection=before.selection;throw error;}
        }
    }
    function fields() {
        const values={};
        for(const id of controls){const input=$(id);if(!input.closest('[hidden]')&&(!input.value||!input.checkValidity()))throw new Error(`Enter a valid ${input.parentElement.firstChild.textContent.toLowerCase()}.`);values[id]=Number(input.value);}
        return {x:values.sceneX,y:values.sceneY,endX:values.sceneEndX,endY:values.sceneEndY,radius:values.sceneRadius,width:values.sceneWidth,height:values.sceneHeight,rotation:values.sceneRotation,sides:values.sceneSides,count:values.sceneCount,spacing:values.sceneSpacing,amplitude:values.sceneAmplitude,frequency:values.sceneFrequency,phase_multiplier:values.sceneMultiplier,phase_offset:values.sceneOffset,value:values.sceneValue};
    }
    function get_grid(){
        if(!viewCells||!cfg)return null;
        const next=getGridConfig(apply_scene_walls(cfg,walls)),keys=['boundary','radius','sides','boundaryWidth','boundaryHeight','boundaryRotationDegrees','boundaryCenterX','boundaryCenterY','boundaryPoints','walls_list','gridWidth','gridHeight','cellShape','kernelWidth','kernelHeight','kernelRadius','sourceRadius','domain_view','updateModel'];
        const key=JSON.stringify(keys.map(k=>next[k]));
        if(key!==gridKey||!gridCache){gridCache=scene_grid(next);gridKey=key;}
        return gridCache;
    }
    function fit_cells(){
        const grid=get_grid();if(!grid||!mapping||grid.cellSize*mapping.scale>=10)return;
        let focus=category()==='starting'&&selection>=0?cfg.starting_points[selection]:center;
        if(!snapped_starting_point(focus,grid)){const points=grid.geometry.vertices;focus=points.length?{x:points.reduce((sum,p)=>sum+p.x,0)/points.length,y:points.reduce((sum,p)=>sum+p.y,0)/points.length}:{x:grid.minX+grid.worldWidth/2,y:grid.minY+grid.worldHeight/2};}
        center={x:focus.x,y:focus.y};extent=Math.max(1e-9,Math.min($('sceneCanvas').clientWidth,$('sceneCanvas').clientHeight)*grid.cellSize/20);draw();
    }
    function draw() {
        if(!cfg||!$('sceneModal').open)return;
        try {
            const grid=get_grid();mapping=draw_scene($('sceneCanvas'),cfg,walls,{extent,category:category(),selected:selection,gesture,center,grid,hover});if(mapping)extent=mapping.extent;
            $('sceneCellHint').hidden=!viewCells;
            if(grid)$('sceneCellHint').textContent=`${grid.width} × ${grid.height} ${grid.cellShape==='hexagon'?'hexagonal':'square'} cells. Starting values snap to active cell centers. ${mapping?.cells?.tooDense?'Zoom in to see individual cells. ':''}Scroll to zoom; use Pan or Shift-drag to move.`;
        }catch(error){fail(error);}
    }
    function properties() {
        if(!cfg)return;
        const c=category(),t=effective_tool(),shape=SCENE_SHAPES.includes(t),closed=shape||t==='freehand';
        $('scenePropertiesTitle').textContent=names[c];
        const tools=$('sceneTool'),shapeButton=tools.querySelector('[data-scene-tool=shape]');
        if(c==='walls'&&tools.firstElementChild!==shapeButton)tools.prepend(shapeButton);
        else if(c!=='walls'&&tools.lastElementChild!==shapeButton)tools.append(shapeButton);
        for(const tab of $('sceneCategory').querySelectorAll('[data-scene-category]')){
            const active=tab.dataset.sceneCategory===c;tab.hidden=tab.dataset.sceneCategory==='starting'&&!isAdvanced();tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;if(active)$('sceneEditorPanel').setAttribute('aria-labelledby',tab.id);
        }
        for(const button of $('sceneModal').querySelectorAll('[data-scene-tool]'))button.setAttribute('aria-pressed',String(button.dataset.sceneTool===(SCENE_SHAPES.includes(tool())?'shape':tool())));
        $('sceneShapePicker').hidden=!SCENE_SHAPES.includes(tool());if(!$('sceneShapePicker').hidden)$('sceneShape').value=tool();
        const inspecting=selection>=0&&tool()==='edit',placing=!['edit','pan'].includes(tool()),noun=c==='sources'?'source':c==='walls'?'wall':'starting value';
        $('scenePlacementTitle').hidden=!inspecting&&!placing;$('scenePlacementTitle').textContent=inspecting?`Selected ${noun}`:`New ${noun}${t==='point'?'':'s'}`;
        $('sceneClear').textContent=`Clear ${c==='sources'?'sources':c==='walls'?'walls':'starting values'}`;
        $('sceneItems').setAttribute('aria-label',names[c]);
        $('sceneSourceSettings').hidden=c!=='sources';$('sceneSourceRadiusField').hidden=!isAdvanced();
        $('scene_reflectionPower').disabled=!!cfg.boundaryResponse&&cfg.boundaryResponse!=='reflect';
        $('scene_reflectionPower').title=$('scene_reflectionPower').disabled?'Reflection power applies to the Reflect response in Advanced Cell Rules.':'';
        $('sceneWallSettings').hidden=c!=='walls';$('sceneStartingSettings').hidden=c!=='starting';$('sceneBorderSettings').hidden=c!=='walls';
        $('scenePlacement').hidden=t==='edit'||t==='pan';$('sceneSourceFields').hidden=c!=='sources'||!inspecting&&!placing;$('sceneValueField').hidden=c!=='starting'||!inspecting&&!placing;
        $('sceneLineFields').hidden=t!=='line';$('sceneShapeFields').hidden=!shape;
        $('sceneDimensionFields').hidden=!['Rectangle','Ellipse'].includes(t);$('sceneRadius').parentElement.hidden=['Rectangle','Ellipse'].includes(t);
        $('sceneSidesField').hidden=t!=='Custom';$('sceneCountField').hidden=c==='walls'||!shape&&t!=='line';
        $('sceneSpacingField').hidden=c==='walls'||t!=='freehand';$('sceneOuterField').hidden=c!=='walls'||!closed;
        $('sceneCount').max=c==='sources'?MAX_SOURCES:MAX_POINTS;
        $('sceneAdd').disabled=['edit','pan'].includes(tool())||t==='freehand';
        $('sceneUpdate').disabled=selection<0||['edit','pan'].includes(t)||(t==='freehand'&&c!=='walls');
        $('sceneDrawHint').textContent=t==='pan'?'Drag the preview to move around the scene.':viewCells&&c==='starting'&&t==='point'&&tool()!=='edit'?'Click an active cell to set its starting value. Clicking it again updates that cell.':tool()==='edit'?`Edit the selected ${noun}, or choose another item in the list. Choose a drawing tool to add new elements.`:t==='point'?'Click to place a point, or enter X and Y and choose Add.':t==='line'?'Drag from the start to the end, or enter both endpoints and choose Add.':t==='freehand'?c==='walls'?'Draw a connected wall; a click makes a point. Enable Limit simulation to inside to close a freehand outline.':'Draw a path of points at the chosen spacing; a click places one point.':'Click for the configured shape, or drag from its center to set its size. Sources and starting values are spaced evenly around the outline.';
    }
    function sync() {
        if(!cfg)return;
        properties();
        for(const input of document.querySelectorAll('[data-scene-config]'))input.value=cfg[input.dataset.sceneConfig];
        const items=list();$('sceneItems').replaceChildren(...items.map((item,i)=>{
            const row=document.createElement('button');row.type='button';row.id='scene-item-'+i;row.dataset.index=i;row.setAttribute('role','option');row.tabIndex=-1;row.setAttribute('aria-selected',String(i===selection));
            row.textContent=`${i+1}. `+(category()==='walls'?describe_wall(item):category()==='sources'?`${position(rotate_point(item,cfg.resonatorRotationDegrees))} · A ${item.amplitude} · f ${item.frequency}`:`${position(item)} = ${item.value}`);row.title=row.textContent;return row;
        }));
        if(selection>=0)$('sceneItems').setAttribute('aria-activedescendant','scene-item-'+selection);else $('sceneItems').removeAttribute('aria-activedescendant');
        $('sceneRemove').disabled=selection<0;$('sceneClear').disabled=!items.length;$('sceneUndo').disabled=!undo.length;
        const segments=walls.filter(w=>!w.outer&&w.type!=='legacy').reduce((n,w)=>n+Math.max(1,wall_points(w).length-1),0);
        $('sceneBudget').textContent=`${cfg.waves_list.length} / ${MAX_SOURCES} sources · ${walls.length} walls · ${segments} / ${MAX_WALL_SEGMENTS} wall segments · ${cfg.starting_points.length} / ${MAX_POINTS} starting values`;
        draw();
    }
    function change(action) {
        if(!cfg)return;
        clearError();const before={cfg:clone(cfg),walls:clone(walls),selection};
        try {action();undo.push(before);if(undo.length>50)undo.shift();sync();}
        catch(error){cfg=before.cfg;walls=before.walls;selection=before.selection;fail(error);draw();}
    }
    function select(index) {
        if(!cfg)return;
        try{flush_selected();}catch(error){fail(error);return;}
        lastTool='edit';selection=index;const item=list()[index];if(!item){lastTool=default_tool();selectionBase=null;sync();return;}
        const c=category();let f={};
        if(c==='walls'){
            lastTool='edit';
            if(item.type==='shape')f={sceneX:item.x,sceneY:item.y,sceneRadius:item.radius,sceneWidth:item.width,sceneHeight:item.height,sceneRotation:item.rotation,sceneSides:item.sides};
            else if(item.type==='point')f={sceneX:item.x,sceneY:item.y};
            else if(item.type==='line')f={sceneX:item.x1,sceneY:item.y1,sceneEndX:item.x2,sceneEndY:item.y2};
            $('sceneOuter').checked=!!item.outer;
        }else{
            lastTool='edit';const p=c==='sources'?rotate_point(item,cfg.resonatorRotationDegrees):item;
            f={sceneX:p.x,sceneY:p.y,...(c==='sources'?{sceneAmplitude:item.amplitude,sceneFrequency:item.frequency,sceneMultiplier:item.phase_multiplier,sceneOffset:item.phase_offset}:{sceneValue:item.value})};
        }
        for(const [id,value]of Object.entries(f))$(id).value=value;
        sync();selectionBase=selection_values();
    }
    function put_wall(item,index=null) {
        const closed=item.type==='shape'||item.type==='stroke'&&item.points.length>=3,outer=closed&&$('sceneOuter').checked;
        if(outer&&item.type==='stroke')item={...item,points:validate_outline(item.points)};
        else if(item.type==='stroke'&&index!==null&&walls[index]?.outer)item={...item,points:[...item.points,{...item.points[0]}]};
        const next=walls.map((wall,i)=>{
            if(i===index||!outer||!wall.outer)return clone(wall);
            if(wall.type==='legacy')throw new Error('Remove the legacy Binary Split before choosing a different limiting wall.');
            // Closing an enclosure is implicit; keep that closing edge on demotion.
            return {...clone(wall),outer:false,...(wall.type==='stroke'?{points:[...clone(wall.points),{...wall.points[0]}]}:{})};
        });
        item={...item,outer};if(index===null)next.push(item);else next[index]=item;
        if(next.length>MAX_WALL_ITEMS+1)throw new Error(`Use at most ${MAX_WALL_ITEMS} internal walls and one wall that limits the simulation.`);
        apply_scene_walls(cfg,next);walls=next;selection=index??walls.length-1;
    }
    function place(path=null,index=null) {
        const f=fields(),t=effective_tool(),c=category();
        if(c==='walls'){
            const item=t==='point'?{type:'point',x:f.x,y:f.y}:t==='line'?{type:'line',x1:f.x,y1:f.y,x2:f.endX,y2:f.endY}:t==='freehand'?(path?.length===1?{type:'point',...path[0]}:{type:'stroke',points:path||walls[index]?.points}):validate_shape({...f,shape:t});
            put_wall(item,index);
        }else if(c==='starting'&&viewCells){
            const grid=get_grid(),positions=index!==null?[{x:f.x,y:f.y}]:arrangement_points(t,f,path,MAX_POINTS);
            const result=set_starting_cells(cfg.starting_points,positions,f.value,grid,index);cfg={...cfg,starting_points:result.points};selection=result.selectedIndex;
            if(t==='point'){$('sceneX').value=cfg.starting_points[selection].x;$('sceneY').value=cfg.starting_points[selection].y;}
        }else if(index!==null){
            const key=c==='sources'?'waves_list':'starting_points',point=c==='sources'?validate_source({...f,...rotate_point(f,-cfg.resonatorRotationDegrees)}):validate_point(f);
            cfg={...cfg,[key]:cfg[key].map((p,i)=>i===index?point:p)};selection=index;
        }else {cfg=append_scene_points(cfg,c,t,f,path);selection=list().length-1;}
    }
    function open_scene(next=lastCategory){
        cfg=clone(getConfig());walls=scene_walls(cfg);selection=-1;undo=[];extent=null;center={x:0,y:0};hover=null;gridCache=null;gridKey='';gesture=null;selectionBase=null;clearError();
        lastCategory=next==='starting'&&!isAdvanced()?'sources':next;lastTool=default_tool();$('sceneOuter').checked=false;$('sceneOuterField').open=false;
        $('sceneViewCells').setAttribute('aria-checked',String(viewCells));openDialog('sceneModal');sync();if(viewCells)fit_cells();
    }
    for(const button of document.querySelectorAll('[data-open-scene]'))button.addEventListener('click',()=>open_scene(button.dataset.openScene));
    $('sceneThumbnail').addEventListener('click',()=>open_scene());
    $('sceneThumbnail').addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();open_scene();}});
    function set_category(next){
        if(!cfg)return false;
        if(next==='starting'&&!isAdvanced())return false;
        try{flush_selected();}catch(error){fail(error);return false;}
        lastCategory=next;selectionBase=null;gesture=null;selection=-1;lastTool=default_tool();$('sceneOuter').checked=false;$('sceneOuterField').open=false;hover=null;clearError();sync();return true;
    }
    for(const tab of $('sceneCategory').querySelectorAll('[data-scene-category]'))tab.addEventListener('click',()=>set_category(tab.dataset.sceneCategory));
    $('sceneCategory').addEventListener('keydown',event=>{
        if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();
        const tabs=[...$('sceneCategory').querySelectorAll('[data-scene-category]')].filter(tab=>!tab.hidden),current=tabs.findIndex(tab=>tab.dataset.sceneCategory===lastCategory);
        const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(current+(event.key==='ArrowLeft'?-1:1)+tabs.length)%tabs.length;
        if(set_category(tabs[next].dataset.sceneCategory))tabs[next].focus();
    });
    function set_tool(next){
        if(!cfg)return;
        try{flush_selected();}catch(error){fail(error);return;}
        lastTool=next;selection=-1;selectionBase=null;clearError();gesture=null;$('sceneOuter').checked=false;$('sceneOuterField').open=false;properties();sync();
    }
    for(const button of $('sceneModal').querySelectorAll('[data-scene-tool]'))button.addEventListener('click',()=>set_tool(button.dataset.sceneTool==='shape'?$('sceneShape').value:button.dataset.sceneTool));
    $('sceneShape').addEventListener('change',()=>set_tool($('sceneShape').value));
    $('sceneAdd').addEventListener('click',()=>change(()=>place()));
    $('sceneUpdate').addEventListener('click',()=>{if(selection>=0)change(()=>{place(null,selection);selectionBase=selection_values();});});
    $('sceneRemove').addEventListener('click',()=>{if(selection<0)return;change(()=>{const items=list().filter((_,i)=>i!==selection);if(category()==='walls')walls=items;else cfg={...cfg,[category()==='sources'?'waves_list':'starting_points']:items};selection=-1;selectionBase=null;lastTool=default_tool();});});
    $('sceneClear').addEventListener('click',()=>change(()=>{if(category()==='walls')walls=[];else cfg={...cfg,[category()==='sources'?'waves_list':'starting_points']:[]};selection=-1;selectionBase=null;lastTool=default_tool();}));
    $('sceneUndo').addEventListener('click',()=>{const previous=undo.pop();if(previous){cfg=previous.cfg;walls=previous.walls;selection=-1;selectionBase=null;lastTool=default_tool();clearError();sync();}});
    $('sceneItems').addEventListener('click',event=>{const row=event.target.closest('[data-index]');if(row){select(Number(row.dataset.index));$('sceneItems').focus({preventScroll:true});}});
    $('sceneItems').addEventListener('keydown',event=>{
        if(!['ArrowDown','ArrowUp','Home','End','Delete','Backspace'].includes(event.key)||!list().length)return;
        event.preventDefault();if(event.key==='Delete'||event.key==='Backspace'){$('sceneRemove').click();return;}
        select(event.key==='Home'?0:event.key==='End'?list().length-1:Math.max(0,Math.min(list().length-1,selection+(event.key==='ArrowUp'?-1:1))));$('sceneItems').children[selection]?.scrollIntoView({block:'nearest'});
    });
    for(const input of document.querySelectorAll('[data-scene-config]'))input.addEventListener('change',()=>{
        if(!cfg)return;
        if(!input.value||!input.checkValidity()){fail(new Error('Enter a valid '+input.parentElement.firstChild.textContent+'.'));return;}
        const key=input.dataset.sceneConfig,value=input.type==='color'?input.value:Number(input.value);
        if(cfg[key]===value)return;
        if(key==='resonatorRotationDegrees')try{flush_selected();}catch(error){fail(error);input.value=cfg[key];return;}
        change(()=>{cfg={...cfg,[key]:value};});
        if(key==='resonatorRotationDegrees'&&selection>=0&&tool()==='edit')select(selection);
    });
    $('sceneViewCells').addEventListener('click',()=>{
        if(!cfg)return;
        viewCells=!viewCells;hover=null;$('sceneViewCells').setAttribute('aria-checked',String(viewCells));clearError();
        if(viewCells&&category()==='starting'&&tool()==='edit'&&selection<0){lastTool='point';selectionBase=null;}
        properties();draw();if(viewCells)fit_cells();
    });
    function zoom(factor,anchor=null){
        if(!mapping)return;const before=anchor?mapping.pointAt(anchor.x,anchor.y):null;extent=Math.max(1e-9,Math.min(1e7,mapping.extent*factor));
        if(before){const canvas=$('sceneCanvas'),r=canvas.getBoundingClientRect(),scale=Math.min(canvas.clientWidth,canvas.clientHeight)/(2*extent);center={x:before.x-(anchor.x-r.left-canvas.clientLeft-canvas.clientWidth/2)/scale,y:before.y+(anchor.y-r.top-canvas.clientTop-canvas.clientHeight/2)/scale};}
        hover=null;draw();
    }
    $('sceneZoomIn').addEventListener('click',()=>zoom(.8));$('sceneZoomOut').addEventListener('click',()=>zoom(1.25));$('sceneFit').addEventListener('click',()=>{extent=null;center={x:0,y:0};hover=null;draw();});
    function nearest(p) {
        let distance=14/(mapping?.scale||1),index=-1;
        list().forEach((item,i)=>{
            const points=category()==='walls'?scene_wall_path(item,cfg):[category()==='sources'?rotate_point(item,cfg.resonatorRotationDegrees):viewCells?(snapped_starting_point(item,get_grid())||item):item];
            let d=Infinity;for(let j=0;j<points.length;j++){
                const a=points[j],b=points[Math.min(j+1,points.length-1)],dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l)):0;
                d=Math.min(d,Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy));
            }
            if(d<=distance){distance=d;index=i;}
        });return index;
    }
    const surface=$('sceneCanvas');
    function pointer_position(event){return mapping?.pointAt(event.clientX,event.clientY);}
    surface.addEventListener('wheel',event=>{event.preventDefault();zoom(Math.exp(Math.max(-1,Math.min(1,event.deltaY*.001))),{x:event.clientX,y:event.clientY});},{passive:false});
    surface.addEventListener('pointerdown',event=>{
        if(![0,1].includes(event.button)||!mapping||gesture)return;event.preventDefault();let p=pointer_position(event);
        if(tool()==='pan'||event.shiftKey||event.button===1){gesture={pan:true,id:event.pointerId,clientX:event.clientX,clientY:event.clientY,center:{...center}};surface.setPointerCapture(event.pointerId);return;}
        if(tool()==='edit'){select(nearest(p));return;}
        if(viewCells&&category()==='starting'&&tool()==='point'){
            const snapped=snapped_starting_point(p,get_grid());if(!snapped){fail(new Error('Choose an active cell inside the boundary and away from walls.'));return;}p={x:snapped.x,y:snapped.y};
        }
        gesture={id:event.pointerId,points:[p],start:p,last:p,moved:false};surface.setPointerCapture(event.pointerId);draw();
    });
    surface.addEventListener('pointermove',event=>{
        const p=pointer_position(event);if(!p)return;
        const previousHover=hover,cell=viewCells?snapped_starting_point(p,get_grid()):null;hover=cell;
        const display=cell&&category()==='starting'?cell:p;
        $('sceneCoordinates').textContent=cell?`x: ${display.x.toPrecision(6)} · y: ${display.y.toPrecision(6)} · cell: ${cell.column}, ${cell.row}`:`x: ${p.x.toFixed(3)} · y: ${p.y.toFixed(3)}`;
        if(gesture?.pan&&gesture.id===event.pointerId){center={x:gesture.center.x-(event.clientX-gesture.clientX)/mapping.scale,y:gesture.center.y+(event.clientY-gesture.clientY)/mapping.scale};hover=null;draw();return;}
        if(!gesture||gesture.id!==event.pointerId){if(viewCells&&(previousHover?.column!==hover?.column||previousHover?.row!==hover?.row))draw();return;}gesture.last=p;gesture.moved||=Math.hypot(p.x-gesture.start.x,p.y-gesture.start.y)*mapping.scale>4;
        if(tool()==='freehand'){const last=gesture.points.at(-1);if(Math.hypot(p.x-last.x,p.y-last.y)*mapping.scale>2)gesture.points.push(p);}
        else if(tool()==='line')gesture.points=[gesture.start,p];
        else if(SCENE_SHAPES.includes(tool())){
            try{const f=fields();gesture.points=shape_path({...f,shape:tool(),x:gesture.start.x,y:gesture.start.y,radius:Math.max(.001,Math.hypot(p.x-gesture.start.x,p.y-gesture.start.y)),width:Math.max(.001,2*Math.abs(p.x-gesture.start.x)),height:Math.max(.001,2*Math.abs(p.y-gesture.start.y))});}catch{}
        }
        draw();
    });
    surface.addEventListener('pointerup',event=>{
        if(!gesture||gesture.id!==event.pointerId)return;const active=gesture;gesture=null;
        if(surface.hasPointerCapture(event.pointerId))surface.releasePointerCapture(event.pointerId);
        if(active.pan){draw();return;}
        if(!active.moved)active.points=[active.start];
        $('sceneX').value=active.start.x;$('sceneY').value=active.start.y;
        if(tool()==='line'){$('sceneEndX').value=active.last.x;$('sceneEndY').value=active.last.y;}
        if(SCENE_SHAPES.includes(tool())&&active.moved){$('sceneRadius').value=Math.max(.001,Math.hypot(active.last.x-active.start.x,active.last.y-active.start.y));$('sceneWidth').value=Math.max(.001,2*Math.abs(active.last.x-active.start.x));$('sceneHeight').value=Math.max(.001,2*Math.abs(active.last.y-active.start.y));}
        let path=active.points;
        if(tool()==='freehand'&&category()==='walls'&&path.length>1)path=simplify_stroke(path,Math.max(.001,extent/300));
        change(()=>place(path));
    });
    function cancelGesture(){gesture=null;draw();}
    surface.addEventListener('pointercancel',cancelGesture);surface.addEventListener('lostpointercapture',()=>{if(gesture)cancelGesture();});
    $('sceneForm').addEventListener('submit',event=>{
        event.preventDefault();clearError();try{
            flush_selected();
            if(gesture)throw new Error('Finish the drawing before applying.');
            for(const input of document.querySelectorAll('[data-scene-config]'))if(!input.closest('[hidden]')&&(!input.value||!input.checkValidity()))throw new Error('Enter valid scene settings.');
            const next=apply_scene_walls(cfg,walls);apply(next);$('sceneModal').close();onApplied?.();
        }catch(error){fail(error);}
    });
    $('sceneModal').addEventListener('close',()=>{cfg=null;walls=[];undo=[];gesture=null;mapping=null;gridCache=null;gridKey='';hover=null;});
    new ResizeObserver(()=>{draw();updateThumbnail(getConfig(),true);}).observe(surface);
    function updateThumbnail(current,force=false) {
        const key=JSON.stringify([current.waves_list,current.resonatorRotationDegrees,current.starting_points,current.boundary,current.radius,current.sides,current.boundaryWidth,current.boundaryHeight,current.boundaryRotationDegrees,current.boundaryCenterX,current.boundaryCenterY,current.boundaryPoints,current.walls_list,current.boundaryBorderColor]);
        if(!force&&key===thumbnailKey)return;thumbnailKey=key;
        if(!Array.isArray(current.starting_points))return;
        draw_scene($('sceneThumbnail'),current,scene_walls(current),{thumbnail:true});
        $('sceneSummary').textContent=`${current.waves_list.length} wave sources · ${(current.boundary==='None'?0:1)+current.walls_list.length} walls · ${current.starting_points.length} starting values`;
    }
    new ResizeObserver(()=>updateThumbnail(getConfig(),true)).observe($('sceneThumbnail'));
    return {updateThumbnail};
}
