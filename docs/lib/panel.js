// SPDX-License-Identifier: GPL-2.0-only
import {btn,icon,esc,$,$$,options,attempt} from './ui.js?v=d650e525c07c';
import {num,short,near} from './core.js?v=d650e525c07c';
import {displayTime,measure,positions,trackable,opacity,angleTools,title} from './model.js?v=d650e525c07c';
import {toolIcon} from './layout.js?v=d650e525c07c';

export function explorerView(a){
    a.explorer.innerHTML=`<div class="sidebar-top"><strong>File explorer</strong>${btn('explorer','Hide explorer','x')}</div>
    <div class="library-tools">${btn('open','Open video…','folder','Open video')+btn('folder','Open folder…','folder-plus')}</div>
    <h4>Local files</h4>
    <div class="library">${a.library.map((f,i)=>btn('library:'+i,f.name,'film',f.name,a.active.media.file===f?'active':'')).join('')||'<p>Open a video or a folder to add files here.</p>'}</div>
    <h4>Samples</h4>${btn('demo','Open sample video','bike','Pedal stroke.mp4','library-demo')}
    <h4>Cameras</h4>${btn('capture','Open a capture screen','video','Camera…')}
    <p class="local-note">Files are available for this session. Keep the original video with your saved analysis.</p>`;
}
function keyPanel(d){
    const doc=d.doc,k=d.key;
    return `<div class="panel-head">${btn('key','Add key image (Insert)','key','Add key image')+btn('edit-key','Edit key image','pencil','','',k?'':'disabled')+btn('delete-key','Delete key image','trash-2','','',k?'':'disabled')}</div>
    <div class="panel-scroll key-list">${doc.keys.map((key,i)=>`<button data-cmd="key-at:${i}" data-index="${i}" class="key-row ${k===key?'active':''}">
        <span class="key-dot" style="background:${/^#[a-f0-9]{6}$/i.test(key.color)?key.color:'#46a369'}"></span>
        <span class="key-info"><b>${esc(key.title)}</b><small>${displayTime(doc,key.t,d.app.timeFormat)}</small></span>
        ${key.comment?icon('message-square-text'):''}</button>`).join('')||'<p class="blank">Press Insert or add a drawing to create a key image.</p>'}</div>
    <div class="key-note">
      <div class="panel-head"><b>Comments</b>${btn('edit-key','Edit title and comments','pencil','','',k?'':'disabled')}</div>
      <textarea class="notes" aria-label="Comments" maxlength="32000" placeholder="${k?'Add comments to this key image':'Select a key image'}" ${k?'':'disabled'}>${esc(k?.comment)}</textarea>
    </div>`;
}
function item(d,s,i){
    const value=measure(s,positions(s,d.t),d.doc,d.t);
    return `<div class="object-row ${d.selected===s.id?'selected':''}" data-id="${esc(s.id)}">
        ${btn('hide-item:'+i,'Show or hide drawing',s.hidden?'eye-off':'eye')}
        <button data-cmd="select:${i}" class="object-name">
            <i style="background:${esc(s.color)}"></i>
            <span class="key-info"><b>${esc(s.name)}</b><small>${esc(value||displayTime(d.doc,s.t))}</small></span></button>
        ${btn('edit-item:'+i,'Drawing properties…','settings-2')}
    </div>`;
}
function shapePanel(d){
    const s=d.shape;
    return `<div class="panel-head"><b>Drawings (${d.doc.shapes.length})</b><b class="spacer"></b>
        ${btn('duplicate','Duplicate drawing','copy-plus','','',s?'':'disabled')+btn('delete','Delete drawing','trash-2','','',s?'':'disabled')}</div>
        <div class="panel-scroll">${d.doc.shapes.map((s,i)=>item(d,s,i)).join('')||'<p class="blank">Choose a tool below the video to create a drawing.</p>'}</div>
        ${s?`<div class="inspect"><h3>${esc(s.name)}</h3><p class="live-reading">${esc(measure(s,positions(s,d.t),d.doc,d.t))}</p>
        ${btn('properties','Configuration…','settings-2','Configuration…')}
        ${['Line','Plane','Grid','Rectangle'].includes(s.type)?btn('calibrate','Calibrate measure…','ruler','Calibrate…'):''}
        ${trackable(s.type)?btn('track-selected','Track drawing…','track','Track drawing…'):''}</div>`:''}`;
}
function trackPanel(d){
    const s=d.shape,has=s&&trackable(s.type),doc=d.doc;
    const point=['Track','CrossMark'].includes(s?.type);
    const paused=s&&d.pendingTrack?.shape===s&&d.pendingTrack.frame===d.media.n&&d.pendingTrack.target!==d.media.n;
    const locked=s?.locked?'disabled':'';
    const choices=doc.shapes.map((s,i)=>[i,s]).filter(([,s])=>trackable(s.type));
    return `<div class="panel-head">${btn('tool:Track','Track path','track','Track path')+btn('linear','Linear kinematics…','chart-spline','','',doc.shapes.some(s=>s.samples.length>1)?'':'disabled')}</div>
      <div class="panel-scroll inspect">
        <label>Drawing<select class="track-choice"><option value="">Select a drawing</option>${options(choices.map(([i,s])=>[i,s.name]),doc.shapes.indexOf(s))}</select></label>
        ${has?`<p class="live-reading">${esc(measure(s,positions(s,d.t),doc,d.t)||s.name)}</p>
          <small class="track-count">${s.samples.length} position${s.samples.length===1?'':'s'}</small>
          <div class="stack">
          ${btn('track-selected','Set up automatic tracking','track',paused?'Resume tracking…':point?'Track this point…':'Track drawing…','primary',d.media.image?'disabled':locked)}
          ${point&&!d.media.image?btn('manual-track','Mark a point on each frame','pin','Mark manually','',locked):''}
          ${btn('frame-point','Add position at this frame','pin','Add position','',locked)}
          ${btn('step-point','Add current position and advance one frame','step-forward','Add and step','',locked)}
          ${s.type==='Track'&&s.samples.length>1?btn('stabilize-track','Stabilize on this track','crosshair',s.id===doc.stabilization?'Stop stabilization':'Stabilize on this track'):''}
          ${btn(angleTools.includes(s.type)?'angular':'linear','Kinematics…','activity','Kinematics…','',s.samples.length>1?'':'disabled')}
          ${s.samples.length>1?btn('trim-track','Delete positions after the current frame…','trash-2','Delete end of track…','',s.samples.at(-1).t<=d.t+.00001?'disabled':locked):''}
          ${btn('clear-track','Remove tracking…','trash-2','Clear tracking','',s.samples.length>Number(s.type==='Track')?locked:'disabled')}</div>
          <div class="sample-list">${s.samples.length?`<label>Tracked positions<select class="sample-time"><option value="">Go to a sample…</option>${options(s.samples.slice(0,4000).map((v,i)=>[i,displayTime(doc,v.t)]),'')}</select></label>`:''}</div>`:
          '<p class="small">Choose a drawing, or select Track path and place a point on a distinct feature. Choose Automatic or Manual in the next step.</p>'}
        <hr><h3>Calibration</h3><p class="small">${doc.cal.kind==='pixels'?'Coordinates in pixels':(doc.cal.kind==='line'?short(doc.cal.length)+' '+esc(doc.cal.unit):'Plane · '+esc(doc.cal.unit))}</p>
        ${btn('cal-tool','Calibrate a line…','ruler','Calibrate a line…')+btn('timing','Configure video timing…','timer','Video timing…')}
      </div>`;
}
export function updateSide(a,light=false){
    const d=a.active,root=a.sidebar,body=$('.sidebar-content',root);
    if(!d?.ready){body.innerHTML='<p class="blank">Open a video or image to begin.</p>';body.dataset.key='';return;}
    const paused=d.pendingTrack?.frame===d.media.n;
    const key=`${d.slot}:${a.tab}:${d.key?.id||''}:${d.selected||''}:${paused}`;
    if(light&&body.dataset.key===key){
        const s=d.shape;
        const trim=$('[data-cmd="trim-track"]',body);
        if(trim&&s)trim.disabled=s.locked||!s.samples.length||s.samples.at(-1).t<=d.t+.00001;
        if(s&&$('.live-reading',body))$('.live-reading',body).textContent=measure(s,positions(s,d.t),d.doc,d.t);
        for(const row of $$('.object-row',body)){
            const obj=d.doc.shapes.find(s=>s.id===row.dataset.id);if(!obj)continue;
            $('small',row).textContent=measure(obj,positions(obj,d.t),d.doc,d.t)||displayTime(d.doc,obj.t);
        }
        return;
    }
    body.dataset.key=key;
    for(const b of $$('.tabs button',root))b.setAttribute('aria-pressed',b.dataset.cmd==='panel:'+a.tab);
    const scroll=$('.panel-scroll',body)?.scrollTop||0;
    body.innerHTML=a.tab==='keys'?keyPanel(d):a.tab==='objects'?shapePanel(d):trackPanel(d);
    if($('.panel-scroll',body))$('.panel-scroll',body).scrollTop=scroll;
    const notes=$('.notes',root);
    if(notes&&d.key){
        const k=d.key;
        let checkpoint=false;
        notes.oninput=()=>{
            if(!checkpoint){d.remember();checkpoint=true;}
            k.comment=notes.value;
            $('#mainbar [data-cmd="undo"]').disabled=false;
        };
        // Replacing the panel on blur would remove the next key button
        // between pointerdown and click.
        notes.onchange=()=>{
            checkpoint=false;
            const row=$('.key-row.active',root);
            if(row){
                const glyph=$('.icon',row);
                if(k.comment&&!glyph)row.insertAdjacentHTML('beforeend',icon('message-square-text'));
                if(!k.comment)glyph?.remove();
            }
            $('.doc-title').textContent='● '+d.media.name;
        };
    }
    const choices=$('.track-choice',body);if(choices)choices.onchange=e=>d.select(d.doc.shapes[e.target.value]?.id??null);
    const samples=$('.sample-time',body);if(samples)samples.onchange=attempt(async e=>{
        const sample=d.shape?.samples[e.target.value];if(sample){d.pause();await d.seek(d.media.frame(sample.t));}
    });
}
