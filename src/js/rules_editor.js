import { RULE_KEYS, parse_counts } from './rules.js';
import { cellular_preset } from './cellular_presets.js';
import { CELL_RULES, validate_config, preset_kernel, preset_hex_kernel, resize_kernel, resize_hex_kernel, hex_kernel_cells, kernel_values } from './cellular.js';
const $=id=>document.getElementById(id),clone=value=>structuredClone(value);
const keys=[...RULE_KEYS,'cellShape','cellRule','kernelWidth','kernelHeight','kernelRadius','custom_kernel','custom_hex_kernel','coupling','damping'];
// All controls edit a local draft. No GPU state is touched until Apply.
export function create_rules_editor({getConfig,apply,openDialog}) {
    let draft=null,example='',undo=[],kernelKey='';
    const fields=[...$('rulesForm').querySelectorAll('[data-rule-config]')];
    for(const name of CELL_RULES)$('cellRule').append(new Option(name,name));
    function fail(error){$('rulesError').textContent=error.message||String(error);}
    function grid(force=false){
        const hex=draft.cellShape==='hexagon',key=JSON.stringify([hex,draft.kernelWidth,draft.kernelHeight,draft.kernelRadius,draft.cellRule]);
        if(!force&&kernelKey===key)return;kernelKey=key;
        const values=kernel_values(draft);
        $('kernelEditorHint').textContent=hex?`Radius ${draft.kernelRadius} · ${values.length} hexagons. The center is Q 0, R 0.`:`${draft.kernelWidth} × ${draft.kernelHeight} cells. Positive Y is at the top.`;
        $('kernelGrid').classList.toggle('hexagonal',hex);$('kernelGrid').style.gridTemplateColumns=hex?'':`repeat(${draft.kernelWidth},70px)`;
        function input(index,a,b){
            const field=document.createElement('input');field.type='number';field.step='any';field.min=-1000;field.max=1000;field.required=true;field.value=values[index];field.dataset.kernelIndex=index;
            field.setAttribute('aria-label',hex?`Kernel Q ${a}, R ${b}`:`Kernel X ${a}, Y ${b}`);if(a===0&&b===0)field.classList.add('kernel-center');
            field.addEventListener('change',()=>{if(!field.value||!field.checkValidity()){fail(new Error('Enter a value from −1000 to 1000 in every kernel cell.'));return;}change(()=>{const name=hex?'custom_hex_kernel':'custom_kernel';draft[name]=[...draft[name]];draft[name][index]=Number(field.value);});});return field;
        }
        const nodes=[];
        if(hex){
            const cells=hex_kernel_cells(draft.kernelRadius);
            for(let r=draft.kernelRadius;r>=-draft.kernelRadius;r--){
                const row=document.createElement('div');row.className='hex-kernel-row';
                for(const p of cells.filter(p=>p.r===r)){
                    const cell=document.createElement('div');cell.className='hex-kernel-cell'+(p.q===0&&p.r===0?' kernel-center':'');
                    const inner=document.createElement('label');inner.className='hex-kernel-inner';inner.append(input(p.index,p.q,p.r));cell.append(inner);row.append(cell);
                }nodes.push(row);
            }
        }else for(let y=draft.kernelHeight-1;y>=0;y--)for(let x=0;x<draft.kernelWidth;x++)nodes.push(input(y*draft.kernelWidth+x,x-Math.floor(draft.kernelWidth/2),y-Math.floor(draft.kernelHeight/2)));
        $('kernelGrid').replaceChildren(...nodes);
        const scroll=$('kernelScroll');scroll.scrollLeft=Math.max(0,(scroll.scrollWidth-scroll.clientWidth)/2);scroll.scrollTop=Math.max(0,(scroll.scrollHeight-scroll.clientHeight)/2);
    }
    function render(force=false){
        for(const field of fields){if(document.activeElement!==field||force){field.value=draft[field.dataset.ruleConfig];field.setCustomValidity('');}}
        for(const button of $('rulesForm').querySelectorAll('[data-rule-switch]'))button.setAttribute('aria-checked',String(draft[button.dataset.ruleSwitch]));
        const hex=draft.cellShape==='hexagon',direct=draft.updateModel==='direct',response=draft.cellResponse,handling=draft.valueHandling;
        $('cellShapeToggle').setAttribute('aria-checked',String(hex));$('squareKernelDimensions').hidden=hex;$('hexKernelDimensions').hidden=!hex;
        $('kernelSummary').textContent=hex?`${1+3*draft.kernelRadius*(draft.kernelRadius+1)} hexagons · ${draft.kernelRadius} neighbor rings`:`${draft.kernelWidth} × ${draft.kernelHeight} · ${draft.kernelWidth*draft.kernelHeight} cells`;
        $('customKernel').hidden=draft.cellRule!=='Custom';grid(force);
        $('waveRuleControls').hidden=direct;$('directOperationControls').hidden=!direct;$('directRuleControls').hidden=!direct;$('directValueControls').hidden=!direct;
        $('cellularStepSizeField').hidden=draft.directOperation!=='accumulate';
        $('responseThresholdFields').hidden=response!=='threshold';$('responseBandFields').hidden=response!=='band-pass';$('responseBirthFields').hidden=response!=='birth-survival';$('responseLevels').hidden=response==='linear';
        $('valueResetFields').hidden=handling!=='reset';$('valueLimits').hidden=handling==='none';$('valueMinField').hidden=handling==='reset'&&!draft.resetBelow;$('valueMaxField').hidden=handling==='reset'&&!draft.resetAbove;
        $('fixedOutsideField').hidden=draft.boundaryResponse==='reflect';
        $('kernelScaling').querySelector('[value="unit-sum"]').disabled=Math.abs(kernel_values(draft).reduce((sum,v)=>sum+v,0))<1e-12;
        $('ruleHint').textContent=direct?(response==='birth-survival'?'Active neighbors are counted from the previous step. Nonzero kernel entries select neighbors; their magnitudes do not weight the counts.':'Kernel → response → replace or accumulate → value limits.'):draft.cellRule==='Gaussian diffusion'?'First-order diffusion smooths cell values.':'Wave updates evolve displacement and velocity. Coupling controls propagation; damping removes energy.';
        $('rulesUndo').disabled=!undo.length;$('ruleExampleStatus').textContent=example?`${example} is staged. Apply replaces the rule, scene, grid and colors; Cancel keeps your current setup.`:'';
    }
    function change(action){
        if(!draft)return;const before={draft:clone(draft),example};
        try{action();if(JSON.stringify(before.draft)!==JSON.stringify(draft)||before.example!==example){undo.push(before);if(undo.length>50)undo.shift();}$('rulesError').textContent='';render();}
        catch(error){draft=before.draft;example=before.example;fail(error);}
    }
    function commit(field){
        if(!draft)return;
        field.setCustomValidity('');const name=field.dataset.ruleConfig,counts=['birthCounts','survivalCounts'].includes(name);
        if((field.value===''&&!counts)||!field.checkValidity())throw new Error(`Enter a valid ${field.parentElement.firstChild.textContent.toLowerCase()}.`);
        const value=counts?parse_counts(field.value):field.tagName==='SELECT'?field.value:Number(field.value);
        if(JSON.stringify(draft[name])===JSON.stringify(value))return;
        change(()=>{
            if(name==='kernelWidth'||name==='kernelHeight')draft.custom_kernel=resize_kernel(draft.custom_kernel,draft.kernelWidth,draft.kernelHeight,name==='kernelWidth'?value:draft.kernelWidth,name==='kernelHeight'?value:draft.kernelHeight);
            if(name==='kernelRadius')draft.custom_hex_kernel=resize_hex_kernel(draft.custom_hex_kernel,draft.kernelRadius,value);
            if(name==='cellRule'&&value==='Custom'&&draft.cellRule!=='Custom'){
                if(draft.cellShape==='hexagon')draft.custom_hex_kernel=preset_hex_kernel(draft.cellRule,draft.kernelRadius);else draft.custom_kernel=preset_kernel(draft.cellRule,draft.kernelWidth,draft.kernelHeight);
            }
            draft[name]=value;
            if(name==='updateModel'){draft.kernelScaling=value==='direct'?'raw':'wave';draft.boundaryResponse=value==='direct'?'fixed':'reflect';}
        });
    }
    for(const field of fields)field.addEventListener('change',()=>{try{commit(field);}catch(error){fail(error);}});
    for(const button of $('rulesForm').querySelectorAll('[data-rule-switch]'))button.addEventListener('click',()=>change(()=>{draft[button.dataset.ruleSwitch]=!draft[button.dataset.ruleSwitch];}));
    $('cellShapeToggle').addEventListener('click',()=>change(()=>{draft.cellShape=draft.cellShape==='hexagon'?'square':'hexagon';}));
    $('rulePreset').addEventListener('change',()=>{$('loadRulePresetButton').disabled=!$('rulePreset').value;});
    $('loadRulePresetButton').addEventListener('click',()=>change(()=>{draft=cellular_preset($('rulePreset').value,draft);example=$('rulePreset').selectedOptions[0].textContent;}));
    $('rulesUndo').addEventListener('click',()=>{const previous=undo.pop();if(previous){draft=previous.draft;example=previous.example;$('rulesError').textContent='';render(true);}});
    $('editRulesButton').addEventListener('click',()=>{
        draft=clone(getConfig());example='';undo=[];kernelKey='';$('rulePreset').value='';$('loadRulePresetButton').disabled=true;$('ruleExamples').open=false;$('rulesError').textContent='';openDialog('rulesModal');render(true);
    });
    $('rulesForm').addEventListener('submit',event=>{
        event.preventDefault();try{
            for(const field of fields)if(!field.closest('[hidden]'))commit(field);
            if(draft.cellRule==='Custom')for(const field of $('kernelGrid').querySelectorAll('input')){
                if(!field.value||!field.checkValidity())throw new Error('Enter a value from −1000 to 1000 in every kernel cell.');
                const name=draft.cellShape==='hexagon'?'custom_hex_kernel':'custom_kernel';draft[name][Number(field.dataset.kernelIndex)]=Number(field.value);
            }
            const next=validate_config(draft),current=getConfig(),patch={};
            for(const key of keys)if(JSON.stringify(next[key])!==JSON.stringify(current[key]))patch[key]=next[key];
            if(example)apply(next,true);else if(Object.keys(patch).length)apply(patch,false);
            $('rulesModal').close();
        }catch(error){fail(error);}
    });
    $('rulesModal').addEventListener('close',()=>{draft=null;undo=[];kernelKey='';});
    function updateSummary(cfg){
        const response=cfg.cellResponse==='birth-survival'?`B${cfg.birthCounts.join(',')}/S${cfg.survivalCounts.join(',')}`:cfg.cellResponse==='threshold'?'Threshold':cfg.cellResponse==='band-pass'?'Band-pass':cfg.cellRule;
        $('rulesSummary').textContent=`${cfg.updateModel==='direct'?'Direct cellular':'Wave'} · ${cfg.updateModel==='direct'?response:cfg.cellRule} · ${cfg.cellShape==='hexagon'?'Hexagonal':'Square'} cells`;
    }
    return {updateSummary};
}
