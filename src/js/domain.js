// Open scenes follow the camera, with a hidden absorbing guard region. The
// lattice keeps equal cell spacing; its row/column counts fit the view's aspect.
export function validate_domain_view(view) {
    if(view===null)return null;
    if(!view||typeof view!=='object')throw new Error('Invalid simulation view.');
    const out={};
    for(const [key,min,max]of [['xCenter',-1e6,1e6],['yCenter',-1e6,1e6],['yHeight',.0001,100000],['aspect',.00001,100000],['rotationDegrees',-36000,36000]]){
        const value=view[key];if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw new Error(`Invalid simulation view ${key}.`);out[key]=value;
    }return out;
}
export function view_domain(cfg,aspect) {return validate_domain_view({xCenter:cfg.xCenter,yCenter:cfg.yCenter,yHeight:cfg.yHeight,rotationDegrees:cfg.rotationDegrees,aspect});}
export function same_domain_view(a,b) {return a===b||!!a&&!!b&&Object.keys(a).every(k=>Math.abs(a[k]-b[k])<1e-10*Math.max(1,Math.abs(a[k])));}
export function validate_domain_history(history,view) {
    if(!Array.isArray(history)||history.length>10000)throw new Error('Invalid simulation view history.');
    const result=history.map((event,i)=>{
        if(!event||!Number.isInteger(event.step)||event.step<0||event.step>1e9||(i===0&&event.step!==0)||(i>0&&event.step<history[i-1].step))throw new Error('Invalid simulation view history.');
        return {step:event.step,view:validate_domain_view(event.view)};
    });
    if(result.length&&!same_domain_view(result.at(-1).view,view))throw new Error('Simulation view history must match the current grid.');return result;
}
export function open_domain_layout(cfg) {
    if(cfg.boundary!=='None'||!cfg.domain_view)return null;
    const v=cfg.domain_view,a=v.rotationDegrees*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
    const viewWidth=v.yHeight*(v.aspect*c+s),viewHeight=v.yHeight*(c+v.aspect*s),hex=cfg.cellShape==='hexagon',ratio=hex?Math.sqrt(3)/2:1;
    if(cfg.updateModel==='direct'){
        const cellSize=Math.max(viewWidth/cfg.gridWidth,viewHeight/(cfg.gridHeight*ratio)),rowStep=cellSize*ratio;
        return {width:cfg.gridWidth,height:cfg.gridHeight,cellSize,rowStep,minX:v.xCenter-cfg.gridWidth*cellSize/2,minY:v.yCenter-cfg.gridHeight*rowStep/2,worldWidth:(cfg.gridWidth+(hex?.5:0))*cellSize,worldHeight:hex?(cfg.gridHeight-1)*rowStep+2*cellSize/Math.sqrt(3):cfg.gridHeight*cellSize,openPadding:0};
    }
    const padding=Math.max(3,Math.min(32,Math.floor(Math.min(cfg.gridWidth,cfg.gridHeight)/6)));
    const cellSize=Math.max(viewWidth/(cfg.gridWidth-2*padding),viewHeight/((cfg.gridHeight-2*padding)*ratio)),rowStep=cellSize*ratio;
    const width=Math.min(cfg.gridWidth,Math.max(16,Math.ceil(viewWidth/cellSize)+2*padding)),height=Math.min(cfg.gridHeight,Math.max(16,Math.ceil(viewHeight/rowStep)+2*padding));
    return {width,height,cellSize,rowStep,minX:v.xCenter-width*cellSize/2,minY:v.yCenter-height*rowStep/2,worldWidth:(width+(hex?.5:0))*cellSize,worldHeight:hex?(height-1)*rowStep+2*cellSize/Math.sqrt(3):height*cellSize,openPadding:padding*ratio};
}
