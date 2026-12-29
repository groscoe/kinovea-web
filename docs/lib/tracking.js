// SPDX-License-Identifier: GPL-2.0-only
import {E,at,clamp,copy,pauseTick} from './core.js?v=d650e525c07c';
import {$,dialog,field,choice,checkbox,toast,esc,ask} from './ui.js?v=d650e525c07c';
import {make,positions,addSample,trackable,pointNames} from './model.js?v=d650e525c07c';
import {commitShape} from './draw.js?v=d650e525c07c';
import {job} from './jobs.js?v=d650e525c07c';
import {pointPreview} from './render.js?v=d650e525c07c';

const crop=(media,x,y,r)=>{
    const n=2*r+1;
    return new Uint8Array(media.ctx.getImageData(Math.round(x)-r,Math.round(y)-r,n,n).data.buffer);
};
function followPatch(media,patch,center,radius,search){
    const region=crop(media,...center,radius+search);
    const [dx,dy,confidence]=E.Match(patch,region,radius,search);
    const p=[center[0]+dx,center[1]+dy];
    if(p[0]<0||p[0]>=media.w||p[1]<0||p[1]>=media.h)return {confidence:-1,p:center};
    return {confidence,p};
}

// Keep run state out of the annotation. A new file or an undo restores
// fresh drawing objects, so a stale run cannot write into them.
const compact=()=>matchMedia('(max-width:960px)').matches;
const isPoint=s=>s?.type==='Track'||s?.type==='CrossMark';
const here=(d,s)=>s&&d.pendingTrack?.shape===s&&d.pendingTrack.frame===d.media.n?d.pendingTrack:null;
const colors=['#dc2773','#0873ce','#008564','#aa48c5','#d45a0a'];

function showTracking(a){
    if(compact()){a.tab='tracks';a.sidebar.hidden=a.explorer.hidden=true;}
    else a.panel('tracks',true);
}

export async function trackPath(a,d,p){
    const names=new Set(d.doc.shapes.map(s=>s.name));
    let index=1;
    while(names.has('Track '+index))index++;
    const s=make('Track',p,d.t,d.doc,{name:'Track '+index,color:d.color||colors[(index-1)%colors.length],show:false,trail:true});
    return tracking(a,d,s,0,true);
}

// The preview shows exactly the pixels passed to Wasm, without drawings.
// Keep displayed directions consistent after rotating or mirroring a clip.
function setupPreview(el,d,point,canMove){
    const c=$('.track-preview',el),m=d.media;
    const get=n=>$('[name="'+n+'"]',el);
    let inverse;
    function paint(){
        const b=get('point'),index=b?Math.max(0,+b.value):0;
        const radius=clamp(+get('radius').value,3,64),search=clamp(+get('search').value,3,128);
        inverse=pointPreview(c,d,at(point,index),2*(radius+search)+1,2*radius+1).inverse();
    }
    for(const name of ['radius','search','point'])if(get(name))get(name).addEventListener('input',paint);
    if(canMove){
        const move=(x,y)=>{
            point[0]=clamp(Math.floor(x),0,m.w-1);point[1]=clamp(Math.floor(y),0,m.h-1);
            $('.dialog-error',el).hidden=true;paint();
        };
        c.tabIndex=0;
        c.setAttribute('aria-label','Recenter tracking point with a tap or arrow keys');
        c.onclick=e=>{
            const r=c.getBoundingClientRect();
            const {x,y}=inverse.transformPoint({x:(e.clientX-r.left)*c.width/r.width,y:(e.clientY-r.top)*c.height/r.height});
            move(x,y);
        };
        c.onkeydown=e=>{
            const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
            if(!delta)return;
            e.preventDefault();
            const [dx,dy]=delta,scale=Math.hypot(inverse.a,inverse.b);
            const {x,y}=inverse.transformPoint({x:c.width/2+dx/scale,y:c.height/2+dy/scale});
            move(x,y);
        };
    }
    paint();
}

async function settings(d,s,point,p,pause){
    const m=d.media,frame=m.n,[l,r]=d.range,anchors=pointNames(s);
    const old=pause?.settings,defaultDir=frame===r?-1:frame===l?1:+old?.direction||1;
    const count=dir=>{
        const limit=dir===1?r-frame:frame-l;
        const remaining=pause?(pause.target-frame)*dir:0;
        return remaining>0?Math.min(remaining,limit):limit;
    };
    const automatic=`<div class="auto-options">
        ${field('count','Frames to analyze',count(defaultDir),'number','required min="1" step="1"')}
        <details><summary>Matching settings</summary>
        <div class="form-grid">
        ${field('radius','Template radius (px)',old?.radius??Math.round(clamp(m.w/100,7,24)),'number','required min="3" max="64"')}
        ${field('search','Search radius (px)',old?.search??Math.round(clamp(m.w/40,12,60)),'number','required min="3" max="128"')}</div>
        ${field('confidence','Minimum match (%)',old?.confidence??65,'number','required min="0" max="100"')}
        ${checkbox('adaptive','Update the template on strong matches',!!old?.adaptive)}
        <p class="help">Increase the search radius for fast motion. A higher minimum match stops sooner if the feature changes.</p>
        </details>
        <p class="help">Tracking replaces positions on matched frames. If the point gets lost, drag it back onto the feature and resume.</p>
    </div>`;
    const content=`<div class="track-setup">
        <canvas class="track-preview ${isPoint(s)?'adjustable':''}" width="320" height="320" aria-label="Magnified source with template centered on the tracking point"></canvas>
        <div><strong>${esc(s.name)} · Frame ${frame+1}</strong>
        <p class="help">${isPoint(s)?'Center the crosshair on a distinct feature. Tap the preview or use the arrow keys to adjust.':'Choose a handle on a distinct feature. For all handles, the preview shows the first one.'}</p></div>
        </div>`+
        (anchors.length>1?choice('point','Track',[[-1,'All handles'],...anchors],old?.point??(point<anchors.length?point:0)):'')+
        (isPoint(s)?choice('method','Method',[['auto','Automatic'],['manual','Manual']], 'auto'):'')+
        choice('direction','Direction',[[1,'Forward'],[-1,'Backward']].filter(([dir])=>count(dir)>0),defaultDir)+
        automatic+'<p class="manual-help help" hidden>Confirm the first point, then mark it on each new frame. Each tap advances one frame. Choose Done to finish.</p>';
    return dialog(s.type==='Track'?'Track path':'Track drawing',content,{
        ok:pause?'Resume tracking':'Start tracking',
        onOpen:el=>{
            el.classList.add('tracking-dialog');
            const get=name=>$('[name="'+name+'"]',el);
            const dir=get('direction'),method=get('method'),opts=$('.auto-options',el);
            opts.addEventListener('invalid',()=>{$('details',opts).open=true;},true);
            dir.onchange=()=>{get('count').value=count(+dir.value);};
            if(method)method.onchange=()=>{
                const manual=method.value==='manual';
                opts.hidden=manual;
                for(const input of opts.querySelectorAll('input'))input.disabled=manual;
                $('.manual-help',el).hidden=!manual;
                $('.dialog-error',el).hidden=true;
                $('button[type=submit]',el).textContent=manual?'Start manual tracking':pause?'Resume tracking':'Start tracking';
            };
            setupPreview(el,d,p,isPoint(s));
        },
        validate:q=>{
            if(q.method==='manual')return '';
            if(+q.count>(+q.direction===1?r-frame:frame-l))
                return 'This would go outside the working zone. Choose fewer frames or reverse direction.';
            // Use the matcher's own contrast cutoff, including its coarse pass.
            // Do not write a seed when there is no pattern to search for.
            for(const i of indices(q,anchors)){
                const center=at(p,i),patch=crop(m,...center,+q.radius);
                if(followPatch(m,patch,center,+q.radius,1).confidence<0)
                    return 'Too little detail at '+(anchors[i]?.[1]||'the point')+'. Pick a clearer feature or enlarge the template.'+
                        (isPoint(s)?' You can also choose Manual.':'');
            }
            return '';
        }
    });
}
const indices=(q,anchors)=>q.point==='-1'?anchors.map(([i])=>i):[Number(q.point||0)];

// For a new path we don't dirty the analysis or leave a stray point on Cancel.
// Undoing an automatic run first returns to its starting marker.
export async function tracking(a,d,s,point=0,create=false){
    const m=d.media,frame=m.n,[l,r]=d.range;
    if(!s||!trackable(s.type))return;
    if(s.locked){toast('Unlock the drawing before tracking it.');return;}
    if(m.image||l===r){toast('Tracking needs more than one video frame in the working zone.');return;}
    if(frame<l||frame>r){toast('Move inside the working zone to start tracking.');return;}
    a.pauseGroup(d);
    const paused=here(d,s),pause=paused?.target===frame?null:paused,start=[...positions(s,d.t)];
    const q=await settings(d,s,point,start,pause);
    if(!q||d.media!==m||m.n!==frame)return;
    d.hideDrawings=false;
    d.pendingTrack=null;
    if(create){s.p=start;commitShape(d,s);}
    else d.setTool('pointer');
    if(q.method==='manual'){
        if(!create){
            d.remember();
            if(!s.samples.length)addSample(s,s.t,s.p);
            addSample(s,d.t,start);
        }
        return manualTrack(d,s,+q.direction,true);
    }
    showTracking(a);
    const handles=indices(q,pointNames(s)),rad=+q.radius,search=+q.search,total=+q.count,dir=+q.direction;
    d.remember();d.selected=s.id;
    const prior=copy(s);
    s.tracePoint=handles[0];
    if(!s.samples.length)addSample(s,s.t,s.p);
    addSample(s,d.t,start);
    let p=start,good=0,last=frame;
    const templates=handles.map(i=>crop(m,...at(p,i),rad));
    await job(a,d,'Tracking',async task=>{
        task.update(0,total);
        for(let i=1;i<=total&&!task.stop;i++){
            const n=frame+i*dir;
            if(!await m.seek(n)){task.stop=true;break;}
            if(task.stop)break;
            const next=[...positions(prior,m.t)];
            let confidence=1,weakest=handles[0];
            for(let k=0;k<handles.length;k++){
                const idx=handles[k];
                const result=followPatch(m,templates[k],at(p,idx),rad,search);
                if(result.confidence<confidence){confidence=result.confidence;weakest=idx;}
                if(!idx&&handles.length===1&&['Circle','Spotlight'].includes(s.type)){
                    next.splice(0,next.length,...E.Translated(next,result.p,next.slice(0,2)));
                }else next.splice(2*idx,2,...result.p);
            }
            if(!(confidence>=+q.confidence/100)){
                // Show the missed frame for correction, but never record a
                // rejected prediction or replace an earlier manual sample.
                d.pendingTrack={shape:s,frame:n,target:frame+dir*total,settings:q,weakest};
                break;
            }
            p=next;last=n;good++;addSample(s,m.t,p);
            if(q.adaptive&&confidence>.75)handles.forEach((idx,k)=>{templates[k]=crop(m,...at(p,idx),rad)});
            task.update(i,total,Math.round(confidence*100)+'% match');
            if(i%2===0){d.paint();d.updatePosition(false);await pauseTick();}
        }
        if(task.stop&&last!==frame+dir*total){
            d.pendingTrack={shape:s,frame:last,target:frame+dir*total,settings:q,stopped:true};
        }
        const final=d.pendingTrack?.frame??last;
        if(m.n!==final)await d.seek(final);
        else d.updatePosition();
    });
    const missed=d.pendingTrack;
    if(missed&&!missed.stopped){
        const what=isPoint(s)?'Point':pointNames(s)[missed.weakest]?.[1]||'Handle';
        toast(what+' lost at frame '+(missed.frame+1)+'. '+(isPoint(s)?'Tap or drag to correct it':'Drag the handle into place')+(missed.frame===missed.target?'.':' and resume.'),5700);
    }else toast((missed?'Stopped. ':'')+good+(good===1?' frame tracked.':' frames tracked.'),3100);
}

export async function manualTrack(d,s,dir=1,advance=false){
    if(!isPoint(s)||s.locked||d.media.image)return;
    d.app.pauseGroup(d);
    d.setTool('pointer');d.pendingTrack=null;d.hideDrawings=false;
    d.manual={shape:s,dir};
    showTracking(d.app);d.refresh();
    if(advance)await advanceManual(d,d.manual);
}
async function advanceManual(d,session){
    const [l,r]=d.range;
    if(d.media.n===(session.dir===1?r:l)){
        d.manual=null;d.refresh();toast('Reached the end of the working zone.');return;
    }
    session.waiting=true;
    try{await d.step(session.dir);}
    finally{session.waiting=false;}
}
export async function markPoint(d,p){
    const s=d.shape,session=d.manual;
    if(!isPoint(s)||s.locked||(!session&&!here(d,s))||session?.waiting)return;
    d.remember();
    if(!s.samples.length)addSample(s,s.t,s.p);
    addSample(s,d.t,p);
    if(!session)d.pendingTrack.fixed=true;
    d.refresh();
    if(session)await advanceManual(d,session);
}

export async function trimTrack(d,s){
    if(!s||s.locked||!s.samples.length)return;
    const t=d.t;
    const count=s.samples.filter(v=>v.t>t+.00001).length;
    if(!count){toast('Move to the last frame you want to keep, then trim the track.');return;}
    d.pause();
    if(!await ask('Delete end of track','Remove '+count+(count===1?' position':' positions')+' after frame '+(d.media.n+1)+'? You can undo this change.','Trim track'))return;
    d.remember();d.pendingTrack=d.manual=null;
    const p=positions(s,t);
    s.samples=s.samples.filter(v=>v.t<=t+.00001);
    addSample(s,t,p);
    if(s.t>t){s.t=t;s.p=[...p];}
    if(s.samples.length<2&&d.doc.stabilization===s.id)d.doc.stabilization=null;
    d.refresh();
}

// Compact screens use the same-height file header for point controls.
// Exchanging these rows never changes the image transform mid-gesture.
export function updateTrackBar(d){
    const bar=d.q('.track-strip'),s=d.shape;
    if(d.manual&&(d.manual.shape!==s||s.locked||s.hidden||d.hideDrawings))d.manual=null;
    if(d.pendingTrack&&!d.doc?.shapes.includes(d.pendingTrack.shape))d.pendingTrack=null;
    const paused=s&&here(d,s);
    const manual=!!d.manual;
    const active=!!(d.ready&&s&&d.tool==='pointer'&&!d.media.image&&!s.locked&&!s.hidden&&!d.hideDrawings&&!d.busy&&
        (manual||paused||(isPoint(s)&&s.samples.length)));
    bar.hidden=!active;
    if(!active)return;
    bar.classList.toggle('guidance',manual||!!paused);
    const number=d.media.n+1;
    const message=manual?'Mark point · Frame '+number:
        paused?(paused.stopped?'Stopped':paused.fixed?'Corrected':isPoint(s)?'Place point':'Drag handle')+' · Frame '+number:
        s.name+' · '+s.samples.length+(s.samples.length===1?' position':' positions');
    const label=$('.track-status',bar);
    if(label.textContent!==message)label.textContent=message;
    const start=$('[data-cmd="track-selected"]',bar);
    start.hidden=manual||paused?.target===d.media.n;
    const action=paused?'Resume…':'Track…';
    if($('span',start).textContent!==action)$('span',start).textContent=action;
    $('[data-cmd="manual-track"]',bar).hidden=manual||!!paused||!isPoint(s);
    $('[data-cmd="linear"]',bar).hidden=manual||!!paused||s.samples.length<2;
}
