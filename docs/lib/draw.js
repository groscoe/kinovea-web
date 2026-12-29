// SPDX-License-Identifier: GPL-2.0-only
import {E,clamp,at,copy,near} from './core.js?v=070341bac533';
import {standard,models} from './catalog.js?v=070341bac533';
import {make,timingFor,angleTools,keeps,multis,newPoints,setModelRadii,dragPoints,editPoint,moveShape,positions,addKey,
        defaultShow,addSample,updateCal,isModel,lines,quads} from './model.js?v=070341bac533';
import {hitTest} from './render.js?v=070341bac533';
import {heldPress} from './touch.js?v=070341bac533';
import {attempt,toast,report,dialog,esc,field} from './ui.js?v=070341bac533';

const screen=(d,e)=>{const r=d.canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
const imagePoint=(d,q)=>q.map((x,i)=>clamp(x,0,i?d.media.h:d.media.w));
export const pointAt=(d,e)=>imagePoint(d,d.view.source(...screen(d,e)));
export function commitShape(d,s){
    d.pause();d.remember();
    if((standard[s.type]?.attached??true)&&!['Track','Magnifier','NumberSequence','Cadence','Origin'].includes(s.type))
        addKey(d.doc,s.t);
    if(s.type==='Track')addSample(s,d.t,s.p);
    d.doc.shapes.push(s);d.selected=s.id;
    d.currentHandle=null;
    d.clearDraft();
    if(!keeps(s.type))d.setTool('pointer');
    d.refresh();
    if(s.type==='ChronoMulti'||s.type==='Counter'||s.type==='Cadence')
        toast(s.type==='Cadence'?'Press F7 at each beat.':'Press F5 to '+(s.type==='Counter'?'count an event.':'start or stop. F6 records a split.'));
}
function makeDraft(d,type,p){
    const s=make(type,p,d.t,d.doc,{show:defaultShow(type)});
    if(d.color)s.color=d.color;
    if(type==='Label'&&!d.color)s.color='#ffffff';
    if(type==='NumberSequence')s.text=String(1+d.doc.shapes.filter(v=>v.type==='NumberSequence').length);
    if(type==='Sticker')s.text='🎯';
    if(type==='Track'){
        s.show=false;
        if(!d.color)s.color='#dc2773';
    }
    if(type==='Magnifier')s.scope='all';
    if(type==='TimeSegment')timingFor([s],d.media);
    return s;
}
export function completeMany(d){
    const s=d.draft;
    if(!d.many||!s)return;
    const p=[...d.many];
    if(p.length>=4&&E.Distance(...p.slice(-4))<.5)p.splice(-2);
    if(p.length<(s.type==='Polygon'?6:4)){d.clearDraft();d.paint();return;}
    s.p=p;commitShape(d,s);
}
async function finish(d,drag){
    const s=d.draft;if(!s)return;
    d.draft=null;d.paint();
    if(s.type==='Label'||s.type==='Sticker'){
        const data=await dialog(s.type==='Label'?'Text':'Sticker',
            s.type==='Label'?'<label>Text<textarea name="text" rows="4" placeholder="Enter a comment" autofocus required maxlength="1024"></textarea></label>':
            field('text','Symbol','🎯','text','required maxlength="12" autofocus'),{ok:'Insert'});
        if(!data?.text.trim())return;s.text=data.text.trim();
    }
    if(s.type==='Pencil'&&s.p.length<4)return;
    if(s.type==='Track'){
        d.setTool('pointer');
        return d.app.action('track-path',d,null,s.p);
    }
    if(s.type==='Calibration'){
        s.type='Line';s.name='Calibration line';
        return d.app.calibrate(d,s,true);
    }
    commitShape(d,s);
}
export function bindDrawing(d){
    const el=d.canvas;
    const contacts=new Map();
    let initial,press,lastHold=-Infinity,touch=null;
    function find(e){
        const q=screen(d,e);
        return hitTest(d.hits,...q,e.pointerType==='touch'?17:9,d.selected);
    }
    function openContext(e,fromTouch=false){
        if(!d.ready||!d.view||d.busy)return;
        if(fromTouch){
            if(performance.now()-lastHold<900||contacts.size>1||d.drag?.moved)return;
            heldPress();lastHold=performance.now();
        }
        d.app.activate(d);d.app.pauseGroup(d);clearTimeout(press);
        if(d.many){completeMany(d);return;}
        d.clearDraft();d.paint();
        const hit=find(e);
        d.select(hit?.id??null);
        d.app.context(d,e,hit,pointAt(d,e));
    }
    el.oncontextmenu=e=>{
        e.preventDefault();
        const fromTouch=e.pointerType==='touch'||(touch&&performance.now()-touch.time<1400);
        if(fromTouch&&touch?.placing)return;
        openContext(fromTouch&&touch?touch.event:e,!!fromTouch);
    };
    el.onpointerdown=e=>{
        if(d.manual?.waiting)return;
        if(!d.ready||d.busy||!d.view||e.button===2||e.ctrlKey&&e.button===0&&/Mac/.test(navigator.platform))return;
        e.preventDefault();d.app.activate(d);
        d.stage.focus({preventScroll:true});d.app.pauseGroup(d);
        const q=screen(d,e),unclipped=d.view.source(...q),v=imagePoint(d,unclipped);
        contacts.set(e.pointerId,q);
        el.setPointerCapture(e.pointerId);
        if(contacts.size>1){
            clearTimeout(press);d.clearDraft();d.paint();
            initial={dist:E.Distance(...[...contacts.values()].slice(0,2).flat()),zoom:d.zoom};return;
        }
        touch=e.pointerType==='touch'?{event:e,time:performance.now()}:null;
        const missed=d.pendingTrack;
        const correct=missed&&missed.shape===d.shape&&missed.frame===d.media.n&&!missed.stopped&&
            !missed.fixed&&d.tool==='pointer'&&['Track','CrossMark'].includes(d.shape.type)&&!d.shape.locked;
        if(touch)touch.placing=!!d.manual||d.tool==='Track'||correct;
        if(touch&&!touch.placing){
            lastHold=-Infinity;
            press=setTimeout(()=>openContext(e,true),500);
        }
        const state={id:e.pointerId,q,start:v,pan:[...d.pan],moved:false,precise:e.pointerType!=='mouse'};
        const type=d.tool;
        if(e.button===1||e.altKey||unclipped.some((n,i)=>n!==v[i])){
            d.drag={...state,kind:'pan'};return;
        }
        if(d.manual||correct){
            d.draft=makeDraft(d,'Track',v);
            d.draft.color=d.shape.color;
            d.drag={...state,kind:'mark',p:v};
            d.paint();return;
        }
        if(multis.includes(type)){
            if(!d.many){d.many=[...v];d.draft=makeDraft(d,type,[...v,...v]);}
            else if(E.Distance(...d.many.slice(-2),...v)>1/d.view.scale)d.many.push(...v);
            d.draft.p=[...d.many,...v];d.paint();return;
        }
        if(type==='Origin'){
            d.setTool('pointer');d.app.action('place-origin',d,null,v).catch(report);return;
        }
        const hit=find(e);
        const shape=d.doc.shapes.find(s=>s.id===hit?.id);
        const active=type==='pointer'||(type!=='Track'&&hit&&shape?.id===d.selected&&shape?.type===type&&hit.part==='point');
        if(active){
            d.select(hit?.id??null);
            if(!shape){d.drag={...state,kind:'pan'};return;}
            if(shape.locked){toast('Drawing locked. Right-click to unlock.');return;}
            d.drag={...state,kind:'edit',hit,shape,p:[...positions(shape,d.t)],offset:[...shape.offset]};
            d.currentHandle=hit.index;
            if(state.precise)d.paint();
            return;
        }
        let size=50/d.view.scale;
        if(isModel(type))size=Math.min(size,.225*Math.min(d.media.w,d.media.h,d.view.w/d.view.scale,d.view.h/d.view.scale));
        const p=newPoints(type,v,size,d.media);
        d.draft=makeDraft(d,type,p);
        setModelRadii(d.draft,size*4);
        d.drag={...state,kind:'create',p};
        d.paint();
    };
    el.onpointermove=e=>{
        if(!d.ready||!d.view||d.busy)return;
        const q=screen(d,e),v=pointAt(d,e);
        if(contacts.has(e.pointerId))contacts.set(e.pointerId,q);
        if(contacts.size>=2&&initial){
            const dist=E.Distance(...[...contacts.values()].slice(0,2).flat());
            if(initial.dist>1)d.zoomBy((initial.zoom*dist/initial.dist)/d.zoom,e);
            return;
        }
        const drag=d.drag;
        if(d.many){d.draft.p=[...d.many,...v];d.paint();return;}
        if(!drag){
            const hit=find(e);
            el.style.cursor=d.tool!=='pointer'?'crosshair':hit?.part==='point'||hit?.part==='rim'||hit?.part==='model-circle'?'crosshair':hit?'move':'grab';
            if(d.hover!==hit?.id){d.hover=hit?.id;d.paint()}
            return;
        }
        if(e.pointerId!==drag.id)return;
        if(!drag.moved){
            if(E.Distance(...q,...drag.q)<(e.pointerType==='touch'?5:2))return;
            clearTimeout(press);drag.moved=true;if(drag.kind==='edit')d.checkpoint();
        }
        if(drag.kind==='pan'){
            d.pan=drag.pan.map((x,i)=>x+q[i]-drag.q[i]);d.paint();return;
        }
        if(drag.kind==='edit'){
            const {p,shape:s,hit}=drag;
            const delta=v.map((val,i)=>val-drag.start[i]);
            if(s.type==='TimeSegment'&&hit.part==='point'&&hit.index===2)s.fraction=E.Fraction(p,...v);
            else if(hit.part==='segment'){
                const [handles,axis]=models[s.type].segmentHandles[hit.index];
                moveShape(s,d.t,Array.from(E.MoveSegment(p,handles,axis,...delta)));
            }else if(hit.part==='model-circle'){
                const circle=models[s.type].circles[hit.index],offset=circle[0]*2;
                s.radii??=models[s.type].circles.map(([,r])=>r*Math.min(d.media.w/800,d.media.h/600));
                s.radii[hit.index]=Math.max(1,E.Distance(p[offset],p[offset+1],...v));
            }
            else if(hit.part==='label')s.offset=drag.offset.map((v,i)=>v+(q[i]-drag.q[i])/d.view.scale);
            else if(hit.part==='body'||(hit.part==='point'&&p.length===2))moveShape(s,d.t,p.map((x,i)=>x+delta[i%2]));
            else if(hit.part==='point'&&s.type==='Pencil')moveShape(s,d.t,p.map((x,i)=>x+delta[i%2]));
            else moveShape(s,d.t,editPoint(s,p,hit.index,v,e.shiftKey,d.doc));
            updateCal(d.doc,s);
        }else if(d.draft){
            const {start,p}=drag,s=d.draft,kind=s.type;
            const end=e.shiftKey?Array.from(E.Snap(...start,...v,45)):v;
            if(kind==='Pencil'){
                if(E.Distance(...s.p.slice(-2),...v)*d.view.scale>1.6)s.p.push(...v);
            } else if(isModel(kind)||p.length===2){
                const delta=v.map((x,i)=>x-start[i]);s.p=p.map((x,i)=>x+delta[i%2]);
            }else s.p=dragPoints(kind,start,end);
        }
        d.paint();d.app.updatePanel(true);
    };
    el.onpointerup=e=>{
        contacts.delete(e.pointerId);clearTimeout(press);
        const drag=d.drag;
        if(!drag||e.pointerId!==drag.id)return;
        d.drag=null;
        // Touch browsers can dispatch a compatibility click on a control
        // revealed *under* the finger after the drawing has been placed.
        if(e.pointerType!=='mouse'&&(drag.kind==='create'||drag.kind==='mark'))heldPress();
        if(drag.kind==='mark'){
            const point=d.draft.p;
            d.clearDraft();d.app.action('mark-point',d,null,point).catch(report);
            return;
        }
        if(drag.kind==='create')finish(d,drag).catch(report);
        else if(drag.kind==='edit'&&drag.moved){
            if(d.pendingTrack?.shape===drag.shape&&d.pendingTrack.frame===d.media.n)d.pendingTrack.fixed=true;
            d.refresh();
        }
        else d.paint();
    };
    el.onpointercancel=e=>{contacts.delete(e.pointerId);clearTimeout(press);d.clearDraft();d.paint()};
    el.onpointerleave=()=>{if(d.hover!=null&&!d.drag){d.hover=null;d.paint()}};
    el.ondblclick=e=>{
        if(!d.ready)return;
        if(d.manual){e.preventDefault();return;}
        if(d.many){e.preventDefault();completeMany(d);return;}
        const hit=find(e);
        if(hit){e.preventDefault();d.select(hit.id);d.app.properties(d).catch(report);}
    };
}
