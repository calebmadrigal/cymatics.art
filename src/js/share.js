import { start_step, document_at_step } from './start_step.js';
// Match FuzzyGraph's anonymous D1 short links, with a self-contained fallback.
export async function shorten_share_url(shareURL, signal) {
    const url=new URL(shareURL);
    const response=await fetch('/api/links',{
        method:'POST',cache:'no-store',signal,
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({path:url.pathname+url.search}),
    });
    if(!response.ok)throw new Error('Short links are unavailable.');
    const data=await response.json();
    if(!/^\/s\/[a-f0-9]{12}$/.test(data?.url))throw new Error('Invalid short link.');
    const production=['https://cymatics.art','https://www.cymatics.art'].includes(location.origin);
    return new URL(data.url,production?'https://cymatics.art':location.origin).href;
}
export function create_share_dialog({getURL,getStep,openDialog}) {
    const $=id=>document.getElementById(id),dialog=$('shareModal');
    const mode=document.querySelector('meta[name="cymatics-online"]')?.content;
    const hosted=['https://cymatics.art','https://www.cymatics.art'].includes(location.origin);
    const enabled=window.isSecureContext&&['http:','https:'].includes(location.protocol)&&(mode==='enabled'||mode==='standalone'&&hosted);
    let fullURL='',baseURL=null,baseDocument=null,capturedStep=0,useFull=false,pending=null,timer=null;
    function display(url){
        $('shareURL').value=url;$('shareURL').placeholder=url?'':'Creating short link…';$('copyShareButton').disabled=!url;
        $('useFullShareLink').hidden=url===fullURL;
        $('shareStatus').textContent=!url?'Creating short link…':url===fullURL?'Full link ready. No account is needed.':'Short link ready. No account is needed.';
    }
    function rebuild(){
        if(!baseURL)return false;
        try{
            if($('shareStartStep').validity.badInput)throw new Error('Enter a whole number for Start at Step, or leave it blank.');
            const url=new URL(baseURL);
            if(baseDocument.mode==='particles')url.searchParams.set('config',JSON.stringify(document_at_step(baseDocument,start_step($('shareStartStep').value,capturedStep))));
            fullURL=url.href;return true;
        }catch(error){
            fullURL='';$('shareURL').value='';$('shareURL').placeholder='';$('copyShareButton').disabled=true;$('shareStatus').textContent=error.message;$('useFullShareLink').hidden=true;return false;
        }
    }
    async function update(){
        clearTimeout(timer);pending?.abort();pending=null;if(!dialog.open||!rebuild())return;
        const original=fullURL;
        if(!enabled||!navigator.onLine||useFull){display(original);return;}
        const request=new AbortController();pending=request;display('');
        const timeout=setTimeout(()=>request.abort(),5000);
        const url=await shorten_share_url(original,request.signal).catch(()=>original);clearTimeout(timeout);
        if(pending!==request||!dialog.open)return;
        pending=null;display(url);
    }
    $('useFullShareLink').addEventListener('click',()=>{useFull=true;update();});
    dialog.addEventListener('close',()=>{clearTimeout(timer);pending?.abort();pending=null;fullURL='';baseURL=null;baseDocument=null;});
    $('shareStartStep').addEventListener('input',()=>{clearTimeout(timer);pending?.abort();pending=null;if(!rebuild())return;if(enabled&&navigator.onLine&&!useFull){display('');timer=setTimeout(update,250);}else update();});
    window.addEventListener('online',update);window.addEventListener('offline',update);
    return {open(){baseURL=getURL();baseDocument=JSON.parse(new URL(baseURL).searchParams.get('config'));capturedStep=getStep?.()??baseDocument.particles.step;const particle=baseDocument.mode==='particles';$('shareStartStepField').hidden=!particle;$('shareStartStep').disabled=!particle;$('shareStartStep').value=capturedStep;useFull=false;openDialog('shareModal');update();}};
}
