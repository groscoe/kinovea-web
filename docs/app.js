// SPDX-License-Identifier: GPL-2.0-only
import {E,startCore,clamp,copy,near,short,uid} from './lib/core.js?v=d650e525c07c';
import {$,$$,attempt,report,toast,esc,btn,icon,menu,menuHide,ask} from './lib/ui.js?v=d650e525c07c';
import {Deck} from './lib/deck.js?v=d650e525c07c';
import {shellToolbar,panelLayout,syncLayout} from './lib/layout.js?v=d650e525c07c';
import {entries,menuNames,context,subtools} from './lib/menus.js?v=d650e525c07c';
import {demoFile,isVideo,isImage} from './lib/media.js?v=d650e525c07c';
import {title,factor,positions,opacity,measure,fresh} from './lib/model.js?v=d650e525c07c';
import {completeMany} from './lib/draw.js?v=d650e525c07c';
import {paint,viewport} from './lib/render.js?v=d650e525c07c';
import {updateSide,explorerView} from './lib/panel.js?v=d650e525c07c';
import {runAction,properties,calibrate} from './lib/commands.js?v=d650e525c07c';
import {loadFile,openKneeExample} from './lib/io.js?v=d650e525c07c';
import {bindControls} from './lib/touch.js?v=d650e525c07c';

class Workbench {
    constructor(){
        this.tab='keys';this.timeFormat='clock';this.timecode=false;this.pauseOnKey=false;
        this.dual=false;this.merged=false;this.linked=false;this.alpha=.5;this.clipboard=null;
        this.job=null;this.library=[];this.action=this.action.bind(this);
        try {this.options=JSON.parse(localStorage.getItem('kinovea-web-prefs')||'{}')||{};}catch{this.options={}}
        this.pauseOnKey=!!this.options.pause;this.timeFormat=this.options.timeFormat||'clock';this.timecode=!!this.options.timecode;
        $('#menubar').innerHTML=`<div class="brand"><img src="./assets/kinovea.ico" alt="">Kinovea <small>Web</small></div><div class="menu-set">${menuNames.map(n=>btn('menu:'+n,n,'',n)).join('')}</div><span class="doc-title"></span>`;
        $('#mainbar').innerHTML=shellToolbar();
        $('#privacy').innerHTML=icon('shield-check')+' Local processing';
        this.joint=$('#joint');this.joint.innerHTML=syncLayout();
        this.explorer=$('#explorer');
        this.sidebar=document.createElement('aside');this.sidebar.id='sidepanel';this.sidebar.innerHTML=panelLayout();
        $('#workspace').append(this.sidebar);
        this.decks=[new Deck(this,0),new Deck(this,1)];
        this.decks[1].root.hidden=true;
        this.active=this.decks[0];
        if(innerWidth<965)this.sidebar.hidden=true;
        this.wire();
        this.decks.forEach(d=>d.refresh());
    }
    async start(){
        if(new URLSearchParams(location.search).get('example')==='joelho'){
            try{await openKneeExample(this)}
            catch(e){
                console.warn('Could not open the knee example',e);
                toast('Não foi possível abrir o exemplo. Confira a conexão e recarregue a página.',9000);
            }
        }else if(this.options.demo!==false){
            try{await this.active.load(await demoFile(),true)}
            catch(e){toast('The sample could not open. Drop a local video or image to begin. '+e.message,9000)}
        }
        this.update();
    }
    activate(d){
        if(!d||this.active===d||d.root.hidden)return;
        this.active=d;this.update();
    }
    status(){
        const d=this.active;if(!d)return;
        let msg='Open a video or drop it onto a playback screen.';
        if(d.ready){
            const touch=navigator.maxTouchPoints>0;
            const hint=d.manual?'Mark the point to advance one frame. Done ends manual tracking.':
            d.tool==='Track'?'Place a point on a distinct feature to track it.':
            touch?(d.many?'Tap to add points. Hold to finish.':
                d.tool==='pointer'?'Drag handles. Hold for options. Pinch to zoom.':
                d.tool==='Calibration'?'Drag along an object of known length.':
                d.tool==='Plane'?'Place the corners, then hold to calibrate.':
                d.tool==='Angle'?'Tap the vertex, then drag either end.':'Tap or drag to place. Select the hand to move.'):
            d.many?'Click to add points. Press Enter or double-click to finish.':
            d.tool==='pointer'?'Drag a handle to adjust a drawing. Right-click for options.':
            d.tool==='Calibration'?'Drag along an object of known length.':
            d.tool==='Plane'?'Drag a plane, adjust its corners, then right-click to calibrate.':
            d.tool==='Angle'?'Click the vertex, then drag either end of the angle.':'Click or drag to place the tool. Esc returns to the pointer.';
            msg=title(d.tool)+'  ·  '+Math.round(d.zoom*100)+'%  ·  '+d.doc.cal.unit+'  ·  '+hint;
        }
        $('#status').textContent=msg;
    }
    update(){
        const d=this.active;
        if(!d)return;
        $('.doc-title').textContent=d.ready?(d.dirty?'● ':'')+d.media.name:'';
        for(const deck of this.decks)deck.root.classList.toggle('active-deck',deck===d);
        const main=cmd=>$('#mainbar [data-cmd="'+cmd+'"]');
        for(const cmd of ['save','export','rotate','mirror','adjust','zoom-in','zoom-out','zoom-fit'])main(cmd).disabled=!d.ready;
        main('undo').disabled=!d.undoStack.length;main('redo').disabled=!d.redoStack.length;
        main('swap').disabled=!this.dual;main('two').setAttribute('aria-pressed',this.dual);
        main('one').setAttribute('aria-pressed',!this.dual);main('explorer').setAttribute('aria-pressed',!this.explorer.hidden);
        main('mirror').setAttribute('aria-pressed',!!d.doc?.view.mirror);
        this.status();this.transport();this.updatePanel();
        if(!this.explorer.hidden)explorerView(this);
    }
    panel(tab,force=false){
        if(tab)this.tab=tab;
        this.sidebar.hidden=force?false:!this.sidebar.hidden;
        this.updatePanel();
    }
    updatePanel(light=false){
        if(!this.sidebar?.hidden&&this.active)updateSide(this,light);
    }
    position(d){
        if(d===this.active)this.updatePanel(true);
        if(!this.dual||!this.linked||!this.decks.every(k=>k.ready))return;
        const other=this.decks[1-d.slot];if(other.media.image||other.busy)return;
        const t=E.Sync(d.t,d.doc.sync,other.doc.sync,d.speedFactor,other.speedFactor);
        const [l,r]=other.range;
        other.syncTarget=clamp(other.media.frame(t),l,r);
        if(other.syncing)return;
        const follow=async()=>{
            other.syncing=true;
            try{
                while(other.syncTarget!=null && this.linked && this.dual && other.ready){
                    const n=other.syncTarget;other.syncTarget=null;
                    if(n!==other.media.n) await other.seek(n,true,true);
                }
            }finally{other.syncing=false;}
        };
        follow().catch(report);
    }
    transport(){
        if(!this.joint||!this.decks)return;
        $('[data-cmd="both-play"]',this.joint).innerHTML=icon(this.decks.some(d=>d.playing)?'pause':'play');
        $('[data-cmd="sync-lock"]',this.joint).setAttribute('aria-pressed',this.linked);
        $('[data-cmd="merge"]',this.joint).setAttribute('aria-pressed',this.merged);
        $('.alpha-control',this.joint).hidden=!this.merged;
        for(const b of $$('button',this.joint))b.disabled=!this.decks.every(d=>d.ready);
    }
    setDual(flag){
        this.pauseAll();this.dual=flag;this.joint.hidden=!flag;
        this.decks[1].root.hidden=!flag;$('#screens').classList.toggle('dual',flag);
        if(!flag){this.setMerge(false);this.linked=false;this.activate(this.decks[0]);}
        else if(innerWidth<1320)this.sidebar.hidden=true;
        this.update();
    }
    setMerge(flag){
        this.merged=flag;$('#screens').classList.toggle('merged',flag);
        this.decks[1].root.style.opacity=flag?this.alpha:'';
        if(flag){this.linked=true;this.activate(this.decks[0]);this.position(this.active);}
        this.transport();
    }
    pauseAll(){this.decks.forEach(d=>d.pause())}
    pauseGroup(d){if(this.dual&&this.linked)this.pauseAll();else d.pause()}
    context(...args){return context(this,...args)}
    properties(d){return properties(this,d)}
    calibrate(...args){return calibrate(this,...args)}
    async load(d,file,demo=false){
        if(d.dirty&&!await ask('Unsaved changes','Replace the current video and its unsaved annotations?','Replace'))return false;
        this.activate(d);await d.load(file,demo);
        if(!demo){
            d.doc.defaults={...d.doc.defaults,...this.options.defaults};
            if(!this.library.includes(file))this.library.push(file);
        }
        this.update();return true;
    }
    async files(files,d=this.active){
        const media=files.filter(f=>isVideo(f)||isImage(f)),data=files.filter(f=>/\.(kva|xml|json|csv|srt|trc)$/i.test(f.name));
        const workspace=data.find(f=>/\.json$/i.test(f.name));
        if(workspace)return loadFile(this,d,workspace,media);
        if(!media.length&&!data.length){toast('Choose a local video, image, project or annotation file.');return;}
        if(media.length>1){
            for(const f of media)if(!this.library.includes(f))this.library.push(f);
            this.explorer.hidden=false;explorerView(this);
        }
        if(media.length&&!(await this.load(d,media[0])))return;
        if(media.length===2&&this.dual){
            await this.load(this.decks[1-d.slot],media[1]);this.activate(d);
        }
        for(const f of data)await loadFile(this,d,f,media);
    }
    pick(input,d){this.target=d;const el=$(input);el.value='';el.click()}
    async action(cmd,d=this.active,el=null,p=null){
        if(!cmd||this.job||this.decks.some(k=>k.loading))return;
        if(cmd.startsWith('menu:')||cmd==='export'||cmd==='file-menu'){
            const name=cmd.replace('menu:','');
            return menu(el,entries(this,d,name),k=>this.action(k,d));
        }
        if(cmd.startsWith('panel:')){this.panel(cmd.slice(6),true);return;}
        if(cmd==='tool-menu'&&el&&d.ready){
            const anchor=el.closest('.tool-group').querySelector('button.sub');
            if(el.matches('.tool-options')&&el.getAttribute('aria-expanded')==='true')return menuHide();
            return subtools(d,anchor);
        }
        if(cmd.startsWith('tool:')){
            if(cmd==='tool:Track'&&matchMedia('(max-width:960px)').matches)this.sidebar.hidden=this.explorer.hidden=true;
            if(!d.ready)return;menuHide();this.pauseGroup(d);d.setTool(cmd.slice(5));return;
        }
        if(cmd==='panel'){this.panel();return;}
        if(cmd==='explorer'){this.explorer.hidden=!this.explorer.hidden;this.update();return;}
        if(cmd==='open')return this.pick('#open-file',d);
        if(cmd==='folder')return this.pick('#open-folder',d);
        if(cmd==='load')return this.pick('#open-data',d);
        if(cmd==='demo')return this.load(d,await demoFile(),true);
        if(cmd.startsWith('library:'))return this.load(d,this.library[+cmd.slice(8)]);
        if(cmd==='one'||cmd==='two'){this.setDual(cmd==='two');return;}
        if(cmd==='swap'){$('#screens').classList.toggle('inverted');return;}
        if(cmd==='joint'){this.joint.hidden=!this.joint.hidden;return;}
        if(cmd==='close'){
            if(d.dirty&&!await ask('Close video','Discard unsaved annotations?','Close video'))return;
            this.setMerge(false);this.linked=false;d.close();return;
        }
        if(cmd==='full'){
            if(document.fullscreenElement)return document.exitFullscreen();
            if(document.documentElement.requestFullscreen)return document.documentElement.requestFullscreen();
            document.body.classList.toggle('compact');return;
        }
        if(cmd==='manual'||cmd==='source'){
            window.open(cmd==='manual'?'https://kinovea.org/help/en/':'https://github.com/groscoe/kinovea-web','_blank','noopener,noreferrer');return;
        }
        if(['shortcuts','about','help','defaults','time-format','timecode','capture'].includes(cmd))return runAction(this,d,cmd,el,p);
        if(!d.ready)return;
        switch(cmd){
            case 'undo':return d.restore();case 'redo':return d.restore(true);
            case 'play':if(d.playing){this.pauseGroup(d);return d.seek(d.media.n)}this.pauseGroup(d);return d.play();
            case 'first':case 'last':this.pauseGroup(d);return d.seek(d.range[cmd==='first'?0:1]);
            case 'prev':case 'next':return d.step(cmd==='prev'?-1:1);
            case 'prev-key':case 'next-key':return d.jumpKey(cmd==='prev-key'?-1:1);
            case 'speed-normal':d.setSpeed(100);return;
            case 'faster':case 'slower':d.setSpeed(d.speed+(cmd==='faster'?10:-10));return;
            case 'loop':d.loop=!d.loop;d.refreshTransport();return;
            case 'reverse':{const play=d.playing;d.pause();d.reverse=!d.reverse;d.refreshTransport();if(play)await d.play();return;}
            case 'mute':d.media.video.muted=!d.media.video.muted;d.refresh();return;
            case 'pause-keys':this.pauseOnKey=!this.pauseOnKey;return;
            case 'lock':d.remember();d.doc.locked=!d.doc.locked;d.refresh();return;
            case 'in':case 'out':case 'reset-zone':d.changeZone(cmd);return;
            case 'zero':case 'reset-zero':d.remember();d.doc.zero=cmd==='zero'?d.t:0;d.refresh();return;
            case 'key':d.addKey();return;
            case 'rotate':case 'counter-rotate':d.remember();d.doc.view.rotation=(d.doc.view.rotation+(cmd==='rotate'?90:270))%360;d.fit();d.refresh();return;
            case 'mirror':d.remember();d.doc.view.mirror=!d.doc.view.mirror;d.refresh();return;
            case 'zoom-fit':d.fit();return;
            case 'zoom-in':case 'zoom-out':d.zoomBy(cmd==='zoom-in'?1.2:1/1.2);return;
            case 'visibility':d.hideDrawings=!d.hideDrawings;d.refresh();return;
            case 'sync-lock':this.pauseAll();this.linked=!this.linked;this.transport();if(this.linked)this.position(d);return;
            case 'sync-set':this.pauseAll();for(const deck of this.decks){deck.remember();deck.doc.sync=deck.t}
                this.linked=true;this.update();toast('Current frames synchronized.');return;
            case 'sync-goto':this.pauseAll();return Promise.all(this.decks.filter(v=>v.ready).map(v=>v.seek(v.media.frame(v.doc.sync),true,true)));
            case 'merge':if(this.dual&&this.decks.every(x=>x.ready))this.setMerge(!this.merged);return;
            case 'both-prev':case 'both-next':if(!this.linked)return Promise.all(this.decks.map(x=>x.step(cmd==='both-prev'?-1:1)));return d.step(cmd==='both-prev'?-1:1);
            case 'both-play':if(this.decks.some(d=>d.playing)){this.pauseAll();return;}
                if(this.linked)return d.play();return Promise.all(this.decks.map(d=>d.play()));
            default:return runAction(this,d,cmd,el,p);
        }
    }
    wire(){
        $('#alpha').oninput=e=>{this.alpha=e.target.value/100;this.decks[1].root.style.opacity=this.alpha};
        bindControls(b=>{
            const d=this.decks.find(deck=>deck.root.contains(b));
            if(d?.ready&&!this.job){this.activate(d);subtools(d,b)}
        });
        document.addEventListener('click',attempt(e=>{
            const b=e.target.closest('button[data-cmd]');if(!b||b.disabled)return;
            return this.action(b.dataset.cmd,this.active,b);
        }));
        for(const input of $$('input[type=file]'))input.onchange=attempt(e=>{
            if(!e.target.files.length)return;
            const files=[...e.target.files];
            if(e.target.id==='open-folder'){
                const supported=files.filter(f=>isVideo(f)||isImage(f));
                this.library.push(...supported);this.explorer.hidden=false;this.update();
                toast(supported.length+' media files added to File explorer.');return;
            }
            return this.files(files,this.target||this.active);
        });
        window.addEventListener('keydown',e=>{
            if($('dialog[open]')||e.defaultPrevented)return;
            if(this.job){
                if(e.key==='Escape'){e.preventDefault();this.job.stop=true;}
                return;
            }
            if(e.target.matches('textarea,select,input:not([type=range]),[contenteditable=true]'))return;
            const mod=e.ctrlKey||e.metaKey, k=e.key.toLowerCase(), d=this.active;
            if(k==='arrowdown'&&e.target.matches('button.sub,button.tool-options')){
                e.preventDefault();
                this.action('tool-menu',d,e.target).then(()=>$('#menu button:not(:disabled)')?.focus()).catch(report);return;
            }
            if(k==='enter'&&e.target.matches('button')&&!d.many)return;
            const cmd=mod?({z:e.shiftKey?'redo':'undo',y:'redo',x:'cut',c:e.shiftKey?'copy-image':'copy',v:'paste',
                o:'open',l:'load',s:e.shiftKey?'png':'save',arrowleft:'prev-key',arrowright:'next-key',
                delete:'delete-key',backspace:'delete-key',f4:'close','+':'zoom-in','=':'zoom-in','-':'zoom-out','0':'zoom-fit'})[k]:
                ({' ':'play',home:'first',end:'last',insert:'key',delete:'delete',backspace:'delete',
                f1:'help',f5:'chrono',f6:'split',f7:'cadence',f8:'sync-goto',f9:'merge',f11:'full',
                i:'in',o:'out',k:'key','?':'shortcuts',r:'tool:Track',m:'tool:CrossMark',t:'tool:Label',
                l:'tool:Line',p:'tool:Pencil',a:'tool:Angle',w:'tool:Arrow',c:'tool:ChronoMulti',g:'goto',
                v:'tool:pointer',h:'visibility','+':'zoom-in','-':'zoom-out'})[k];
            if(cmd){e.preventDefault();this.action(cmd,d).catch(report);return;}
            if(!d.ready)return;
            if(k==='escape'){e.preventDefault();d.clearDraft();d.select(null);if(d.tool==='pointer')d.fit();d.setTool('pointer')}
            if(k==='enter'&&d.many){e.preventDefault();completeMany(d);}
            if(k==='arrowleft'||k==='arrowright'){
                e.preventDefault();d.step(k==='arrowleft'?-1:1,e.shiftKey).catch(report);
            }
            if(k==='arrowup'||k==='arrowdown'){
                e.preventDefault();d.setSpeed(d.speed+(k==='arrowup'?1:-1)*(e.shiftKey?1:10));
            }
            if(k==='pageup'||k==='pagedown'){
                e.preventDefault();d.step(Math.max(1,Math.round((d.range[1]-d.range[0])*(e.shiftKey?.01:.1)))*(k==='pageup'?-1:1)).catch(report);
            }
        });
        window.addEventListener('pagehide',()=>{this.pauseAll();for(const d of this.decks)d.media.index?.decoder?.clear()});
        window.addEventListener('beforeunload',e=>{
            if(this.decks.some(d=>d.dirty)){e.preventDefault();e.returnValue='';}
        });
        document.addEventListener('visibilitychange',()=>{if(document.hidden&&!this.job)this.pauseAll()});
        window.addEventListener('dragover',e=>e.preventDefault());
        window.addEventListener('drop',e=>{if(!e.defaultPrevented){e.preventDefault();this.files([...e.dataTransfer.files]).catch(report)}});
        $('#progress button').onclick=()=>{if(this.job)this.job.stop=true;};
    }
}
async function main(){
    await startCore();
    const app=new Workbench();await app.start();
    $('#startup').hidden=true;
}
main().catch(e=>{console.error(e);$('#startup span').textContent='Could not start Kinovea. '+e.message+' Reload in a recent browser with WebAssembly enabled.';});
