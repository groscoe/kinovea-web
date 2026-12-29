// SPDX-License-Identifier: GPL-2.0-only
import {E,clamp,copy,num,short,formatTime,near} from './core.js?v=d650e525c07c';
import {Media} from './media.js?v=d650e525c07c';
import {deckLayout} from './layout.js?v=d650e525c07c';
import {viewport,setup,paint,showPointLoupe} from './render.js?v=d650e525c07c';
import {fresh,sampleAnalysis,bounds,addKey,keyAt,displayTime,factor,opacity,title} from './model.js?v=d650e525c07c';
import {$,$$,attempt,icon,toast,report} from './ui.js?v=d650e525c07c';
import {bindDrawing} from './draw.js?v=d650e525c07c';
import {updateTrackBar} from './tracking.js?v=d650e525c07c';

export class Deck {
    constructor(app,slot){
        this.app=app;this.slot=slot;this.media=new Media(slot);
        this.root=document.createElement('section');this.root.className='deck';
        this.root.innerHTML=deckLayout(slot);this.root.dataset.slot=slot;
        $('#screens').append(this.root);
        this.q=q=>$(q,this.root);
        this.canvas=this.q('.scene');this.stage=this.q('.image-viewport');
        this.slider=this.q('.timeline');this.tool='pointer';this.color='';this.selected=null;
        this.speed=100;this.loop=true;this.reverse=false;this.playing=false;this.run=0;
        this.hidden=false;this.pan=[0,0];this.zoom=1;this.hover=null;this.hits=[];this.busy=false;
        this.undoStack=[];this.redoStack=[];this.scope={};this.tick=0;
        this.wire();
    }
    get ready(){return this.media.loaded&&!!this.doc}
    get t(){return this.media.t}
    get shape(){return this.doc?.shapes.find(s=>s.id===this.selected)}
    get key(){return this.ready?keyAt(this.doc,this.t):null}
    get range(){return bounds(this.doc,this.media)}
    get speedFactor(){return factor(this.doc)}
    find(cmd){return this.q('[data-cmd="'+cmd+'"]')}
    wire(){
        const d=this;
        this.root.addEventListener('pointerdown',()=>this.app.activate(this),true);
        this.root.addEventListener('focusin',()=>this.app.activate(this));
        this.slider.oninput=()=>{this.pause();this.request(Number(this.slider.value))};
        this.slider.onchange=()=>{this.pause();this.seek(+this.slider.value).catch(report)};
        this.q('.speed').oninput=e=>this.setSpeed(+e.target.value);
        this.q('.speed').ondblclick=()=>this.setSpeed(100);
        this.q('.zone').onpointerdown=e=>{
            if(!this.ready||this.doc.locked||e.button!==0||this.media.image)return;
            e.preventDefault();this.pause();this.remember();
            const el=e.currentTarget, rect=el.getBoundingClientRect();
            const length=Math.max(1,this.media.count-1);
            const pos=e=>clamp(Math.round((e.clientX-rect.left)*length/rect.width),0,length);
            const p=pos(e),[l,r]=this.range,edge=e.target.dataset.edge||(Math.abs(l-p)<Math.abs(r-p)?'start':'end');
            el.setPointerCapture(e.pointerId);
            const move=e=>{
                const n=edge==='start'?Math.min(pos(e),r):Math.max(pos(e),l);
                this.doc.zone[edge==='start'?0:1]=this.media.time(n);
                this.refreshZone();this.request(n);
            };
            el.onpointermove=move;el.onlostpointercapture=()=>{el.onpointermove=null;this.refresh();};move(e);
        };
        for(const b of $$('.handle',this.root))b.onkeydown=e=>{
            if(this.doc.locked||!['ArrowLeft','ArrowRight'].includes(e.key))return;
            e.stopPropagation();e.preventDefault();this.pause();
            const [a,z]=this.range,start=b.dataset.edge==='start';
            const n=clamp((start?a:z)+(e.key==='ArrowLeft'?-1:1),start?0:a,start?z:this.media.count-1);
            this.remember();this.doc.zone[start?0:1]=this.media.time(n);this.refresh();this.seek(n).catch(report);
        };
        this.stage.ondragover=e=>{e.preventDefault();d.stage.classList.add('dragging')};
        this.stage.ondragleave=()=>this.stage.classList.remove('dragging');
        this.stage.ondrop=attempt(e=>{e.preventDefault();this.stage.classList.remove('dragging');return this.app.files([...e.dataTransfer.files],this)});
        this.stage.addEventListener('dragover',e=>e.preventDefault());
        this.stage.addEventListener('drop',e=>e.preventDefault());
        this.stage.addEventListener('wheel',e=>{
            if(!this.ready)return;e.preventDefault();
            if(e.ctrlKey||e.metaKey){this.zoomBy(Math.exp(-clamp(e.deltaY,-100,100)/260),e);return;}
            const now=performance.now();
            if(now-this.wheelTime<42)return;
            this.wheelTime=now;this.step(e.deltaY>0?1:-1).catch(report);
        },{passive:false});
        this.stage.addEventListener('dblclick',e=>{
            if(this.ready && !this.draft&&!this.many&&!this.drag&&!e.defaultPrevented && this.tool==='pointer')this.fit();
        });
        bindDrawing(this);
        new ResizeObserver(()=>this.paint()).observe(this.stage);
    }
    async load(file,demo=false){
        if(this.loading)throw new Error('Please wait for the current file to open.');
        this.app.pauseAll();this.clearDraft();this.loading=true;
        this.message('Opening video…');
        // Keep the current analysis intact if the codec or file is unsupported.
        const previous=this.media,candidate=new Media(this.slot);
        try {
            await candidate.open(file,demo);
            if(!candidate.loaded)throw new Error('Video opening interrupted.');
            const doc=demo?sampleAnalysis(candidate.meta):fresh(candidate.meta);
            previous.destroy();this.media=candidate;
            this.canvas.before(candidate.video);
            E.IndexFrames(this.slot,candidate.index?.times||[]);
            this.setDocument(doc);
            this.speed=100;this.reverse=false;this.loop=true;this.hideDrawings=false;this.setTool('pointer');this.fit();
        }catch(err){
            if(this.media===previous){
                candidate.destroy();
                E.IndexFrames(this.slot,previous.index?.times||[]);
            }
            throw new Error('Could not open '+file.name+'. '+(err.message||'Try a browser-supported H.264 MP4.'));
        }finally{this.loading=false;this.message('');this.refresh();}
    }
    setDocument(doc,dirty=false){
        this.manual=this.pendingTrack=this.currentHandle=null;
        this.doc=doc;this.dirty=dirty;this.selected=null;this.clearDraft();
        this.undoStack=[];this.redoStack=[];this.refresh();
    }
    close(){
        this.manual=this.pendingTrack=this.currentHandle=null;
        this.pause();this.media.close();this.media.video.classList.remove('video-layer');this.media.video.removeAttribute('style');this.doc=null;this.selected=null;this.dirty=false;
        this.clearDraft();this.undoStack=[];this.redoStack=[];this.refresh();
    }
    remember(){this.checkpoint()}
    checkpoint(){
        if(!this.ready)return;
        this.undoStack.push({doc:copy(this.doc),selected:this.selected,n:this.media.n,dirty:this.dirty});
        if(this.undoStack.length>40)this.undoStack.shift();
        this.redoStack.length=0;this.dirty=true;
    }
    async restore(redo=false){
        const from=redo?this.redoStack:this.undoStack, to=redo?this.undoStack:this.redoStack;
        if(!from.length)return;
        this.pause();this.clearDraft();this.manual=this.pendingTrack=this.currentHandle=null;
        const entry=from.pop();
        to.push({doc:this.doc,selected:this.selected,n:this.media.n,dirty:this.dirty});
        this.doc=entry.doc;this.selected=entry.selected;this.dirty=entry.dirty;
        this.media.setFPS(this.doc.video.fps);this.refresh();await this.seek(entry.n);
    }
    select(id){
        if(this.selected!==id){this.currentHandle=null;this.manual=null;}
        this.selected=id;updateTrackBar(this);this.paint();this.app.updatePanel();this.app.status();
    }
    setTool(type){
        this.manual=null;
        this.clearDraft();this.tool=type;this.hover=null;
        updateTrackBar(this);
        for(const b of $$('.tool',this.root))b.setAttribute('aria-pressed',String(b.dataset.cmd==='tool:'+type));
        this.canvas.style.cursor=type==='pointer'?'grab':'crosshair';
        this.app.status();this.paint();
    }
    clearDraft(){this.draft=null;this.drag=null;this.many=null;}
    message(msg){const tag=this.q('.overlay-tag');tag.textContent=msg;tag.hidden=!msg}
    fit(){this.pan=[0,0];this.zoom=1;this.paint();this.app.status()}
    zoomBy(mult,e){
        const s=this.stage.getBoundingClientRect(),next=clamp(this.zoom*mult,.1,24),k=next/this.zoom;
        const x=e?e.clientX-s.left-s.width/2:0,y=e?e.clientY-s.top-s.height/2:0;
        this.pan=[x+(this.pan[0]-x)*k,y+(this.pan[1]-y)*k];this.zoom=next;
        this.paint();this.app.status();
    }
    paint(){
        if(!this.ready||this.root.hidden)return;
        const w=this.stage.clientWidth,h=this.stage.clientHeight;
        if(!w||!h)return;
        const c=setup(this.canvas,w,h,Math.min(devicePixelRatio,2));
        this.view=viewport(w,h,this.doc,this.zoom,...this.pan,this.t);
        const m=this.media,v=m.video,direct=m.direct;
        v.classList.toggle('video-layer',direct);
        if(direct){
            const {brightness,contrast,saturation,grayscale}=this.doc.view;
            const filter=brightness===100&&contrast===100&&saturation===100&&!grayscale?'none':
                'brightness('+brightness+'%) contrast('+contrast+'%) saturate('+(grayscale?0:saturation)+'%)';
            // Keep the composited layer near viewport size on high-DPI devices.
            const scale=Math.min(1,this.view.scale),tr=this.view.transform.scale(1/scale);
            Object.assign(v.style,{width:m.w*scale+'px',height:m.h*scale+'px',transform:tr.toString(),filter});
        }else if(v.style.length)v.removeAttribute('style');
        this.hits=paint(c,this.doc,direct?v:m.canvas,this.t,this.view,{direct,
            draft:this.draft,selected:this.selected,hover:this.hover,handles:!this.playing&&!this.hideHandles,
            hidden:this.hideDrawings,timecode:this.app.timecode
        });
        showPointLoupe(this);
    }
    refresh(){
        updateTrackBar(this);
        this.q('.empty').hidden=!!this.ready;
        this.q('.deck-controls').classList.toggle('disabled',!this.ready);
        this.q('.file').textContent=this.ready?this.media.name:'Playback screen';
        if(!this.ready){
            for(const v of ['.dimensions','.clip-fps','.quality','.zstart','.zdur','.zend','.frame-counter'])this.q(v).textContent='';
            this.q('.quality').hidden=true;this.q('.markers').replaceChildren();this.q('.current strong').textContent='—';
            this.app.update();return;
        }
        const m=this.media;
        this.q('.dimensions').textContent=m.w+' × '+m.h+' px';
        this.q('.clip-fps').textContent=m.image?'Still image':short(m.fps,3)+' fps'+(Math.abs(this.speedFactor-1)>.0001?'  /  '+short(this.doc.capture)+' captured':'');
        this.refreshZone();this.refreshSpeed();this.refreshTransport();
        this.find('mirror')?.setAttribute('aria-pressed',String(this.doc.view.mirror));
        this.find('visibility').innerHTML=icon(this.hideDrawings?'eye-off':'eye');
        this.find('mute').innerHTML=icon(m.video.muted?'volume-x':'volume-2');
        this.find('mute').disabled=m.image||m.mode==='software';
        this.q('.style-btn').style.setProperty('--paint',this.shape?.color||this.color||'#ed842f');
        this.paint();this.updatePosition(false);this.app.update();
    }
    refreshZone(){
        const m=this.media,[l,r]=this.range,den=Math.max(1,m.count-1),end=this.doc.zone[1];
        const a=l/den*100,b=m.image?100:r/den*100;
        const fill=this.q('.zone-fill');
        fill.style.left=a+'%';fill.style.width=(b-a)+'%';
        this.q('.handle.start').style.left=a+'%';this.q('.handle.end').style.left=b+'%';
        this.slider.min=l;this.slider.max=r;
        this.q('.zstart').textContent=displayTime(this.doc,this.doc.zone[0],this.app.timeFormat);
        this.q('.zend').textContent=displayTime(this.doc,end,this.app.timeFormat);
        this.q('.zdur').textContent=formatTime(E.Seconds(end,this.doc.zone[0],this.speedFactor),this.app.timeFormat,this.doc.capture);
        this.find('lock').innerHTML=icon(this.doc.locked?'lock':'lock-open');
        for(const el of $$('.handle,[data-cmd="in"],[data-cmd="out"],[data-cmd="reset-zone"]',this.root))el.disabled=this.doc.locked||m.image;
        this.find('zero').classList.toggle('active',this.doc.zero>0);
        this.markers();
    }
    markers(){
        const wrap=this.q('.markers'),[l,r]=this.range,m=this.media,doc=this.doc;
        wrap.replaceChildren();
        const mark=(start,end,cls)=>{
            const a=m.frame(start),b=m.frame(end);if(a>r||b<l)return;
            const el=document.createElement('i');const den=Math.max(r-l,1);
            el.className=cls;el.style.left=((Math.max(a,l)-l)*100/den)+'%';
            el.style.width=(Math.max(0,Math.min(r,b)-Math.max(a,l))*100/den)+'%';wrap.append(el);
        };
        for(const s of doc.shapes) {
            if(s.samples.length)mark(s.samples[0].t,s.samples.at(-1).t,'track');
            if(s.type==='ChronoMulti')for(let i=0;i<s.events.length;i+=2)mark(s.events[i],s.events[i+1]??m.duration,'chrono');
        }
        for(const key of doc.keys)mark(key.t,key.t,'key-marker');
        mark(doc.zero,doc.zero,'zero');
    }
    updatePosition(notify=true){
        if(!this.ready)return;
        updateTrackBar(this);
        const m=this.media;
        this.slider.value=m.n;
        this.q('.current strong').textContent=displayTime(this.doc,this.t,this.app.timeFormat);
        this.q('.frame-counter').textContent=(m.n+1)+' / '+m.count;
        const badge=this.q('.quality');badge.hidden=m.image;
        const exact=m.exact;
        badge.textContent=exact?'Indexed':(m.index?'Native seeking':'Approx. fps');
        if(m.browserMode)badge.textContent=m.index?'Browser video':'Browser · ~fps';
        badge.title='Change playback mode. '+(exact?'Indexed presentation timestamps with frame decoding':m.index?'Indexed timestamps with browser seeking':'Frame rate estimated. Use Video → Configure video timing.');
        if(m.mode==='software'){
            badge.textContent=m.index?'Wasm video':'Wasm · ~fps';
            badge.title='FFmpeg software decoding. Video only. Click to change playback mode.';
        }
        badge.classList.toggle('approx',!exact);
        this.find('key').classList.toggle('active',!!this.key);
        if(notify)this.app.position(this);
    }
    refreshTransport(){
        this.find('play').innerHTML=icon(this.playing?'pause':'play');
        for(const k of ['play','prev','next','first','last','loop','reverse'])this.find(k).disabled=this.media.image;
        this.find('loop').setAttribute('aria-pressed',this.loop);
        this.find('reverse').setAttribute('aria-pressed',this.reverse);
    }
    refreshSpeed(){
        this.q('.speed').value=this.speed;
        this.q('.speed-num').textContent=short(this.speed/this.speedFactor,2)+'%';
    }
    setSpeed(value){
        const was=this.playing;
        this.speed=clamp(value,0,200);this.refreshSpeed();
        if(was){this.pause();if(this.speed)this.play().catch(report)}
    }
    request(n){
        this.desired=n;
        if(this.pending)return;
        this.pending=true;
        requestAnimationFrame(async()=>{
            try{while(this.desired!=null){
                const target=this.desired;this.desired=null;
                await this.seek(target,false);
            }}catch(err){report(err)}finally{this.pending=false;}
        });
    }
    async seek(n,direct=true,skipSync=false){
        if(!this.ready)return false;
        if(direct)this.desired=null;
        const ok=await this.media.seek(n);
        if(ok){
            if(this.tool!=='pointer'&&!this.many&&!this.playing&&this.resetOnSeek&&this.selected)this.setTool('pointer');
            this.paint();this.updatePosition(!skipSync);
            if(skipSync)this.app.updatePanel(true);
        }
        return ok;
    }
    async step(count,wrap=false){
        if(!this.ready)return;
        const pending=this.stepTarget;
        this.app.pauseGroup(this);
        const [l,r]=this.range;
        // Preserve rapid repeated steps while the previous decode is in flight.
        const n=(pending??this.media.n)+count;
        const target=wrap?(n<l?r:n>r?l:n):clamp(n,l,r);
        this.stepTarget=target;
        const sequence=this.run;
        try{return await this.seek(target)}
        finally{if(this.run===sequence)this.stepTarget=null}
    }
    async jumpKey(sign){
        this.pause();const [l,r]=this.range;
        let ks=this.doc.keys.map(k=>this.media.frame(k.t)).filter(n=>n>=l&&n<=r);
        if(!ks.length){toast('No key images in the working zone.');return;}
        if(sign<0)ks.reverse();
        await this.seek(ks.find(n=>(n-this.media.n)*sign>0)??ks[0]);
    }
    pause(){
        this.run++;this.playing=false;this.desired=this.stepTarget=null;clearTimeout(this.timer);
        this.media.stop();this.refreshTransport();this.app.transport?.();
    }
    async play(onFinish){
        if(!this.ready||this.media.image||this.playing)return;
        if(this.manual){this.manual=null;updateTrackBar(this);this.app.status();}
        if(!this.speed)this.setSpeed(100);
        const [l,r]=this.range;if(l===r)return;
        const m=this.media,ticket=++this.run;
        this.playing=true;this.refreshTransport();this.app.transport?.();
        const start=this.reverse?r:l,last=this.reverse?l:r;
        const valid=()=>ticket===this.run&&this.playing;
        let ending=false;
        const finish=async()=>{
            if(!valid()||ending)return;
            ending=true;this.pause();
            if(this.loop){
                const current=this.run;
                if(await this.seek(start) && this.run===current)this.play(onFinish).catch(report);
            }else{
                await this.seek(last);onFinish?.();
            }
        };
        try{
            if(m.n===last||m.n<l||m.n>r)await this.seek(start);
            if(!valid())return;
            // Stop on the next key even when a high-rate video skips it
            // between two presentation callbacks.
            const keys=this.doc.keys.map(k=>m.frame(k.t)).filter(n=>n>=l&&n<=r);
            const nextKey=this.reverse?keys.reverse().find(n=>n<m.n):keys.find(n=>n>m.n);
            const stopAtKey=()=>{
                if(!this.app.pauseOnKey||nextKey==null||(this.reverse?m.n>nextKey:m.n<nextKey))return false;
                this.pause();this.seek(nextKey).catch(report);return true;
            };
            const decodedPlay=()=>{
                const next=async()=>{
                    if(!valid())return;
                    if(m.n===last){await finish();return}
                    const old=m.t,now=performance.now();
                    await this.seek(m.n+(this.reverse?-1:1));
                    if(!valid()||stopAtKey())return;
                    this.timer=setTimeout(()=>next().catch(e=>{this.pause();report(e)}),
                        Math.max(0,Math.abs(m.t-old)*100000/this.speed-(performance.now()-now)));
                };
                return next();
            };
            if(this.reverse||this.speed<10||m.mode==='software'||m.index?.decoder&&m.video.readyState<2)return await decodedPlay();
            try{
                await m.play(this.speed/100,()=>{
                    if(!valid()||stopAtKey())return;
                    if(m.n>r){finish().catch(report);return;}
                    this.paint();this.updatePosition();
                    if(m.n===r)finish().catch(report);
                },()=>{if(valid()&&!stopAtKey())finish().catch(report)});
            }catch(err){
                if(!valid())return;
                if(!m.index?.decoder)throw err;
                return await decodedPlay();
            }
        }catch(e){if(valid()){this.pause();throw e}}
    }
    addKey(){
        if(!this.ready)return;
        this.pause();
        if(!this.key){this.remember();addKey(this.doc,this.t);}
        this.app.panel('keys',true);this.refresh();
    }
    changeZone(key){
        if(this.doc.locked){toast('Unlock the working zone first.');return;}
        const d=this.doc,t=this.t;this.pause();this.remember();
        if(key==='in')d.zone=[t,Math.max(t,d.zone[1])];
        else if(key==='out')d.zone=[Math.min(t,d.zone[0]),t];
        else d.zone=[0,this.media.duration];
        this.refresh();
    }
}
