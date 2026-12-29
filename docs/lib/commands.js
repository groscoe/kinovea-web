// SPDX-License-Identifier: GPL-2.0-only
import {E,at,points,clamp,copy,uid,formatTime,near,num,short} from './core.js?v=d650e525c07c';
import {dialog,field,choice,checkbox,options,toast,ask,esc,btn,icon,$,$$,menu} from './ui.js?v=d650e525c07c';
import {fresh,timingFor,keyAt,addKey,positions,addSample,moveShape,opacity,trackable,angleTools,title,modes,make,newPoints,measure,
    matrix,originOf,lineTurn,units,updateCal,displayTime,real,stopwatch,factor,shapeColor,isModel,counters} from './model.js?v=d650e525c07c';
import {models} from './catalog.js?v=d650e525c07c';
import {commitShape} from './draw.js?v=d650e525c07c';
import {exportAction} from './io.js?v=d650e525c07c';
import {chart,overview} from './analysis.js?v=d650e525c07c';
import {trackPath,tracking,manualTrack,markPoint,trimTrack} from './tracking.js?v=d650e525c07c';
import {camera} from './capture.js?v=d650e525c07c';
import {showHelp} from './help.js?v=d650e525c07c';
import {kinogram} from './kinogram.js?v=d650e525c07c';

const swatches=['#ff7f00','#ed3237','#fbdb34','#68c73e','#009999','#04c8ff','#2767ed','#ab56da','#ec3b93','#ffffff','#21252a'];
const palette=color=>`<div class="swatches">${swatches.map(c=>`<button type="button" title="${c}" aria-label="${c}" data-color="${c}" style="background:${c}"></button>`).join('')}</div>`+field('color','Color',color,'color');
function wirePalette(dialog){
    for(const b of $$('[data-color]',dialog))b.onclick=()=>{$('[name=color]',dialog).value=b.dataset.color};
}
const positive='step="any" min="0.000001" max="1000000000" required';
function resetCal(d){d.doc.cal=fresh(d.doc.video).cal;d.doc.coordinates=false;}
function intField(name,label,value,min=0,max=100000){
    return field(name,label,value,'number',`min="${min}" max="${max}" step="1" required`);
}
export async function calibrate(app,d,s=d.shape,insert=false){
    if(!s){d.setTool('Calibration');return;}
    d.pause();
    const p=positions(s,d.t),plane=['Plane','Grid','Rectangle'].includes(s.type),old=d.doc.cal;
    const unit=old.unit==='px'?'m':old.unit;
    const len=E.Path(p)[0];
    if(!plane&&!(len>.00001)){toast('Use a line with two distinct points.');return;}
    const content=plane?
        `<p>Enter the physical dimensions of the rectangle defined by the four corners.</p>${field('width','Width',old.width||1,'number',positive+' autofocus')}${field('height','Height',old.height||1,'number',positive)}`:
        `<p>The reference line is <b>${num(len,2)} pixels</b> long. Enter its real length.</p>${field('length','Length',old.length||1,'number',positive+' autofocus')}`;
    const data=await dialog(plane?'Calibrate plane':'Calibrate measure',content+
        choice('unit','Length unit',units,unit)+
        (plane?'<p class="help">Place corners in order from the top left. The origin starts at the lower-left corner.</p>':choice('axis','Reference axes',[['ImageAxes','Image axes'],['LineHorizontal','Use the line as the X axis'],['LineVertical','Use the line as the Y axis']],old.axis||'ImageAxes')+
            checkbox('anchorOrigin','Set the origin at the start of the line',old.anchorOrigin))+
        checkbox('axes','Show coordinate system',d.doc.coordinates),{
        ok:'Calibrate',validate:x=>plane&&E.Plane(p,+x.width,+x.height).length!==9?'Place the four corners on a convex rectangle.':null});
    if(!data)return;
    if(insert)commitShape(d,s);else d.remember();
    d.doc.cal={id:s.id,kind:plane?'plane':'line',p:[...p],unit:data.unit,
        origin:plane?at(p,3):data.anchorOrigin?p.slice(0,2):originOf(old)||[0,d.media.h],offset:[0,0],
        axis:data.axis||'ImageAxes',anchorOrigin:!!data.anchorOrigin,
        turn:plane?0:lineTurn(p,data.axis),
        ...(plane?{width:+data.width,height:+data.height}:{length:+data.length})};
    d.doc.coordinates=!!data.axes;s.show=true;s.digits=Math.max(s.digits,2);
    d.refresh();toast('Measurements calibrated in '+data.unit+'.');
}
export async function properties(a,d,s=d.shape){
    if(!s)return;d.pause();
    const m=modes(s),t=s.type;
    const list=`<div class="form-grid">${intField('width','Line width',s.width,1,20)}
        ${intField('font','Font size',s.fontSize||15,8,90)}${intField('digits','Decimals',s.digits,0,6)}</div>`;
    const range=`<div class="form-grid" id="scope-zone">${field('start','From (video s)',s.start??d.doc.zone[0],'number','min="0" step="any"')}
        ${field('end','Until (video s)',s.end??d.doc.zone[1],'number','min="0" step="any"')}</div>`;
    const q=await dialog(title(t)+' configuration',
        field('name','Name',s.name,'text','maxlength="128" required')+
        (['Label','Sticker','NumberSequence'].includes(t)?`<label>Text<textarea autofocus name="text" maxlength="1024" required>${esc(s.text)}</textarea></label>`:'')+
        palette(s.color)+list+
        (m.length?choice('mode','Measurement',m.map((v,i)=>[i,v]),s.mode):'')+
        `<div class="form-grid">${checkbox('show','Show label',s.show)}${checkbox('background','Label background',s.background!==false)}
        ${checkbox('dashed','Dashed line',s.dashed)}${checkbox('filled','Filled',s.filled)}
        ${checkbox('locked','Locked',s.locked)}${isModel(t)?checkbox('uniform','Single model color',s.uniform):''}</div>`+
        (models[t]?.weights.length?checkbox('center','Show estimated center of mass',s.center):'')+
        (models[t]?.lengths?checkbox('lockLengths','Lock segment lengths',s.lockLengths):'')+
        (t==='TimeSegment'?field('fraction','Position between frames (%)',short((s.fraction??.5)*100,5),'number','min="0" max="100" step="any" required')+
            '<p class="help">Drag the middle handle to set the time between the current frame and the next.</p>':'')+
        (s.samples.length?checkbox('trail','Show path',s.trail??t==='Track')+checkbox('fullTrail','Show complete path',s.fullTrail):'')+
        (['Plane','Grid'].includes(t)?`<div class="form-grid">${intField('cols','Columns',s.cols||5,1,100)+intField('rows','Rows',s.rows||5,1,100)}</div>`:'')+
        (t==='Magnifier'?field('power','Magnification',s.power||2,'number','min="1" max="12" step=".25"'):'')+
        '<hr><h3>Visibility</h3>'+choice('scope','Display',visibilityModes,s.scope)+
        `<div id="scope-fade" class="form-grid">${intField('fade','Fade (frames)',s.fade)+intField('opaque','Opaque frames',s.opaque,1)}</div>`+range+
        intField('opacity','Opacity (%)',Math.round(s.opacity*100),0,100),{
        onOpen:el=>{
            wirePalette(el);
            const box=$('[name=scope]',el);
            (box.onchange=()=>{$('#scope-fade',el).hidden=box.value!=='fade';$('#scope-zone',el).hidden=box.value!=='zone'})();
        },
        validate:x=>x.scope==='zone'&&+x.start>+x.end?'The start must precede the end.':''});
    if(!q)return;
    d.remember();
    Object.assign(s,{name:q.name,text:q.text??s.text,color:q.color,width:+q.width,fontSize:+q.font,digits:+q.digits,mode:+q.mode||0,
        dashed:!!q.dashed,filled:!!q.filled,locked:!!q.locked,show:!!q.show,uniform:!!q.uniform,background:!!q.background,trail:!!q.trail,
        fullTrail:!!q.fullTrail,scope:q.scope,fade:+q.fade,opaque:+q.opaque,start:+q.start,end:+q.end,opacity:+q.opacity/100,
        cols:+q.cols||5,rows:+q.rows||5,power:+q.power||2,center:!!q.center,lockLengths:!!q.lockLengths});
    if(t==='TimeSegment')s.fraction=+q.fraction/100;
    d.refresh();
}
const visibilityModes=[['fade','Fade in and out'],['key','Key image only'],['all','Always visible'],['zone','Specific interval']];
function deleteShape(d,s){
    if(!s)return;
    d.remember();
    if(d.doc.cal.id===s.id)resetCal(d);
    if(d.doc.stabilization===s.id)d.doc.stabilization=null;
    d.doc.shapes=d.doc.shapes.filter(x=>x!==s);
    d.selected=null;d.refresh();
}
function duplicate(a,d,s,translate){
    if(!s)return;
    const p=positions(s,s.t),n=copy(s);
    const dt=d.t-s.t,off=translate?16/d.view.scale:0;
    n.id=uid();n.t=d.t;n.p=p.map(x=>x+off);n.name=s.name+' copy';n.locked=false;
    n.samples=n.samples.filter(k=>k.t+dt>=0&&k.t+dt<=d.media.duration).map(k=>({t:k.t+dt,p:k.p.map(x=>x+off)}));
    timingFor([n],d.media);
    if(s.start!=null)n.start+=dt;
    if(s.end!=null)n.end+=dt;
    n.events=n.events.map(t=>t+dt);n.splits=n.splits?.map(t=>t+dt);
    commitShape(d,n);
}
async function editKey(d) {
    const k=d.key;
    if(!k)return;
    const data=await dialog('Edit key image',field('title','Title',k.title,'text','required maxlength="240" autofocus')+
        field('color','Marker color',k.color||'#46a369','color')+
        `<label>Comments<textarea name="comment" rows="6" maxlength="32000">${esc(k.comment)}</textarea></label>`+
        intField('frame','Move to frame',d.media.n+1,1,d.media.count),{
        validate:q=>{const conflict=keyAt(d.doc,d.media.time(+q.frame-1));return conflict&&conflict!==k?'A key image already exists there.':'';}
    });
    if(!data)return;
    d.remember();
    const t=d.media.time(+data.frame-1);
    for(const s of d.doc.shapes)if(near(s.t,k.t,.4/d.media.fps)&&!counters.includes(s.type))s.t=t;
    timingFor(d.doc.shapes,d.media);
    Object.assign(k,{title:data.title,comment:data.comment,color:data.color,t});d.doc.keys.sort((a,b)=>a.t-b.t);
    d.refresh();await d.seek(+data.frame-1);
}
async function gotoFrame(d){
    const ret=await dialog('Go to',choice('unit','Go to',[['f','Frame number'],['t','Time from origin (s)'],['v','Video time (s)']],'f')+
        field('value','Position',d.media.n+1,'number','step="any" required autofocus')+
        `<p class="help">The video has ${d.media.count} frames. The first frame is 1.</p>`,{ok:'Go',onOpen:el=>{
            const sel=$('select',el);sel.onchange=()=>{$('[name=value]',el).value=sel.value==='f'?d.media.n+1:short(sel.value==='t'?real(d.doc,d.t):d.t,6)};
        }});
    if(ret){
        const n=ret.unit==='f'?+ret.value-1:d.media.frame(ret.unit==='t'?d.doc.zero+(+ret.value)*d.speedFactor:+ret.value);
        await d.seek(clamp(Math.round(n),...d.range));
    }
}
async function playbackMode(d){
    const m=d.media;
    if(!d.ready||m.image)return;
    const info=m.index?.codec?esc(m.index.codec)+' · '+m.count+' indexed frames':'Estimated frame rate. Check Configure video timing.';
    const modes=m.softwareOnly?[]:[['auto','Automatic'],['browser','Browser video'],['canvas',m.index?.decoder?'Decoded frames':'Canvas frames']];
    modes.push(['software','Software decoder (Wasm)']);
    const q=await dialog('Playback mode','<p>'+m.w+' × '+m.h+' px · '+info+'</p>'+
        choice('mode','Video display',modes,m.mode)+
        '<p class="help">If the picture looks black, switch between Browser video and frames. Browser video puts the native video under your drawings and uses approximate seeking. Decoded frames use the MP4 index for precise stepping when available.</p>'+
        '<p class="help"><b>Software decoder</b> uses local FFmpeg in WebAssembly if the browser cannot display a clip. Playback is silent and can be slower than real time. The preview and exports may use a reduced-resolution source for large frames. Source coordinates are preserved.</p>',{ok:'Apply'});
    if(!q)return;
    const previous=m.mode,time=m.t,oldFps=m.fps;
    const oldIndex=m.index,oldCount=m.count;
    try{
        d.loading=true;
        if(q.mode==='software'){
            d.message('Opening software decoder…');
            await m.enableSoftware();
        }else m.mode=q.mode;
        await d.seek(m.frame(time),true,true);
        if(near(d.doc.capture,oldFps,.001))d.doc.capture=m.fps;
        Object.assign(d.doc.video,m.meta);timingFor(d.doc.shapes,m);d.refresh();
        if(m.mode==='browser')m.index?.decoder?.clear();
        if(m.mode!=='software')m.releaseSoftware();
    }catch(e){
        m.mode=previous;
        if(previous!=='software')m.releaseSoftware();
        m.fps=oldFps;m.index=oldIndex;m.count=oldCount;
        E.IndexFrames(d.slot,oldIndex?.times||[]);
        await d.seek(m.frame(time),true,true);d.refresh();throw e;
    }finally{d.loading=false;d.message('')}
}
async function timing(d){
    const m=d.media;
    const r=await dialog('Configure video timing',
        field('capture','Capture frame rate (fps)',short(d.doc.capture,6),'number','min=".01" max="100000" step="any" required autofocus')+
        field('fps','Video frame rate (fps)',short(m.fps,6),'number','min="1" max="10000" step="any" required '+(m.index?'readonly':''))+
        '<p class="help">Capture rate is the number of frames acquired each real second. Video rate is the playback rate encoded in the file. A clip filmed at 240 fps and saved at 30 fps runs at one eighth of real speed.</p>'+
        (m.index?'<p class="help">Indexed frames use their original presentation timestamps.</p>':'<p class="help">Enter the actual nominal frame rate to improve estimated stepping.</p>'),{ok:'Apply'});
    if(!r)return;
    const t=d.t;d.remember();m.setFPS(+r.fps);d.doc.capture=+r.capture;
    Object.assign(d.doc.video,{fps:m.fps,count:m.count});timingFor(d.doc.shapes,m);await d.seek(m.frame(t));d.refresh();
}
async function imageSettings(d){
    const v=d.doc.view;
    const slider=(key,label,max=200)=>`<label class="field"><span>${label} <output>${v[key]}%</output></span><input type="range" name="${key}" min="0" max="${max}" value="${v[key]}"></label>`;
    const original={...v};
    const r=await dialog('Image format and adjustments',choice('aspect','Aspect ratio',[[0,'Original'],[4/3,'4 ∶ 3'],[16/9,'16 ∶ 9'],[1,'Square'],[9/16,'9 ∶ 16']],v.aspect)+
        choice('rotation','Rotate',[0,90,180,270].map(n=>[n,n+'°']),v.rotation)+slider('brightness','Brightness')+slider('contrast','Contrast')+slider('saturation','Saturation')+
        checkbox('mirror','Mirror',v.mirror)+checkbox('grayscale','Grayscale',v.grayscale),{
        ok:'Apply',onOpen:el=>{
            $('form',el).oninput=()=>{
                const q=new FormData($('form',el));
                for(const key of ['aspect','rotation','brightness','contrast','saturation'])v[key]=+q.get(key);
                for(const key of ['mirror','grayscale'])v[key]=q.has(key);
                for(const input of $$('input[type=range]',el))$('output',input.parentElement).textContent=input.value+'%';
                d.paint();
            };
        }});
    const changed=copy(v);Object.assign(v,original);
    if(r){d.remember();Object.assign(v,changed)}
    d.refresh();
}
async function prefs(a,d,cmd){
    if(cmd==='timecode')a.timecode=!a.timecode;
    else {
        const def=a.options.defaults||d.doc?.defaults||fresh({h:1,fps:1}).defaults;
        const main=cmd==='defaults';
        const data=await dialog(main?'Preferences':'Time format',choice('timeFormat','Time representation',[['clock','Timecode'],['seconds','Seconds'],['milliseconds','Milliseconds'],['frames','Frame count from origin']],a.timeFormat)+
            checkbox('timecode','Show timecode on video',a.timecode)+
            (main?'<hr><h3>New drawings</h3>'+choice('scope','Display',visibilityModes.slice(0,3),def.scope)+intField('opaque','Opaque frames',def.opaque,1)+
            intField('fade','Fading frames',def.fade)+intField('digits','Decimal places',def.digits,0,6)+'<hr>'+
            checkbox('demo','Open the sample at startup',a.options.demo!==false)+checkbox('pause','Pause at key images',a.pauseOnKey):''));
        if(!data)return;
        if(main){
            a.options.defaults={scope:data.scope,fade:+data.fade,opaque:+data.opaque,digits:+data.digits};
            a.options.demo=!!data.demo;a.pauseOnKey=!!data.pause;a.options.pause=a.pauseOnKey;
            a.decks.forEach(deck=>{if(deck.doc)deck.doc.defaults=copy(a.options.defaults)});
        }
        a.timeFormat=data.timeFormat;a.timecode=!!data.timecode;
    }
    Object.assign(a.options,{timeFormat:a.timeFormat,timecode:a.timecode});
    try{localStorage.setItem('kinovea-web-prefs',JSON.stringify(a.options))}catch{toast('Preferences will only last for this session.')}
    a.decks.forEach(deck=>deck.refresh());
}
function chronoEvent(a,d,cmd){
    const want=cmd==='cadence'?['Cadence']:['ChronoMulti','Counter'];
    let s=want.includes(d.shape?.type)?d.shape:d.doc.shapes.find(s=>want.includes(s.type));
    if(!s){
        s=make(want[0],[d.media.w*.18,d.media.h*.1],d.t,d.doc);
        commitShape(d,s);
    }
    if(cmd==='split'){
        if(s.type!=='ChronoMulti'||s.events.length%2===0){toast('Start a stopwatch with F5 before taking a split.');return;}
        d.remember();s.splits??=[];s.splits.push(d.t);
        const text=formatTime(stopwatch(s,d.t,d.doc));
        addKey(d.doc,d.t,'Split '+s.splits.length+' · '+text);toast('Split '+s.splits.length+'   '+text);
    }else{
        if(d.t<=(s.events.at(-1)??-1)&&s.type!=='Counter'){toast('Move forward before recording the next event.');return;}
        d.remember();s.events.push(d.t);s.events.sort((x,y)=>x-y);
    }
    d.refresh();
}
export async function runAction(a,d,cmd,el,p){
    const s=d.shape,doc=d.doc,t=d.t;
    if(['chrono','cadence','split'].includes(cmd))return chronoEvent(a,d,cmd);
    if(cmd.startsWith('hide-item:')){
        const obj=doc.shapes[+cmd.slice(10)];d.remember();obj.hidden=!obj.hidden;d.refresh();return;
    }
    if(cmd.startsWith('select:')||cmd.startsWith('edit-item:')){
        const obj=doc.shapes[+cmd.split(':')[1]];
        if(!obj)return;
        a.pauseGroup(d);d.select(obj.id);
        if(!opacity(obj,t,doc))await d.seek(d.media.frame(obj.t));
        d.refresh();if(cmd.startsWith('edit'))return properties(a,d);return;
    }
    if(cmd.startsWith('key-at:')){
        a.pauseGroup(d);const target=doc.keys[+cmd.split(':')[1]];
        if(target){await d.seek(d.media.frame(target.t));d.refresh()}return;
    }
    if(!['copy','help','about','shortcuts'].includes(cmd))a.pauseGroup(d);
    switch(cmd){
        case 'help':case 'about':case 'shortcuts':return showHelp(cmd);
        case 'capture':return camera(a,d);
        case 'timecode':case 'time-format':case 'defaults':return prefs(a,d,cmd);
        case 'cal-tool':
            if(s?.type==='Line')return calibrate(a,d,s);
            d.setTool('Calibration');return;
        case 'plane-tool':
            if(s&&['Plane','Rectangle','Grid'].includes(s.type))return calibrate(a,d,s);
            d.setTool('Plane');toast('Draw a rectangle, adjust the four corners and right-click to calibrate.');return;
        case 'calibrate':return calibrate(a,d,s);
        case 'reset-cal':d.remember();resetCal(d);break;
        case 'coordinates':d.remember();doc.coordinates=!doc.coordinates;break;
        case 'axes-settings':{
            const c=doc.cal,xy=originOf(c);
            const f=(name,label,value)=>field(name,label,short(value,6),'number','step="any" required');
            const q=await dialog('Coordinate system',
                checkbox('visible','Show coordinate system',doc.coordinates)+
                checkbox('grid','Show grid',doc.axes.grid)+checkbox('graduations','Show graduations',doc.axes.graduations)+
                '<h3>Origin in image pixels</h3><div class="form-grid">'+f('x','X',xy[0])+f('y','Y',xy[1])+'</div>'+
                '<h3>Offset in '+esc(c.unit)+'</h3><div class="form-grid">'+f('dx','X',c.offset?.[0]||0)+f('dy','Y',c.offset?.[1]||0)+'</div>'+
                '<p class="help">The offset changes the measured coordinates while the axes stay in place.</p>',
                {validate:x=>{
                    const m=matrix({cal:{...c,origin:[+x.x,+x.y],customOrigin:true}});
                    return m.length===9&&m.every(Number.isFinite)?'':'The origin is outside the usable calibration plane.';
                }});
            if(!q)return;
            d.remember();doc.coordinates=!!q.visible;
            Object.assign(doc.axes,{grid:!!q.grid,graduations:!!q.graduations});
            if(!near(xy[0],+q.x)||!near(xy[1],+q.y)){
                c.origin=[+q.x,+q.y];c.customOrigin=true;c.anchorOrigin=false;
            }
            c.offset=[+q.dx,+q.dy];break;
        }
        case 'place-origin':{
            const m=matrix({cal:{...doc.cal,origin:p,customOrigin:true}});
            if(m.length!==9||!m.every(Number.isFinite)){toast('Choose an origin in the calibrated plane.');return}
            d.remember();doc.cal.origin=p;doc.cal.customOrigin=true;doc.cal.anchorOrigin=false;
            doc.coordinates=true;doc.axes.t=t;break;
        }
        case 'set-origin':d.setTool('Origin');return;
        case 'edit-key':return editKey(d);
        case 'delete-key':{
            const k=d.key;if(!k)return;
            const associated=doc.shapes.filter(s=>near(s.t,k.t,.42/doc.video.fps)&&!counters.includes(s.type)&&s.type!=='Track');
            if(associated.length&&!await ask('Delete key image','Delete this key image and its '+associated.length+' attached drawing(s)?','Delete'))return;
            d.remember();
            if(associated.some(s=>s.id===doc.cal.id))resetCal(d);
            doc.keys.splice(doc.keys.indexOf(k),1);doc.shapes=doc.shapes.filter(s=>!associated.includes(s));d.selected=null;break;
        }
        case 'clear':if(await ask('Clear annotations','Remove all drawings, tracks and key images? You can undo this change.','Clear')){
            d.remember();doc.keys=[];doc.shapes=[];doc.imported=null;doc.data={};doc.stabilization=null;resetCal(d);d.selected=null;
        }break;
        case 'properties':return properties(a,d);
        case 'style':{
            const q=await dialog('Color profile',palette(s?.color||d.color||shapeColor(d.tool))+
                checkbox('preset','Use for new drawings',!s||!!d.color)+(s?checkbox('current','Apply to selected drawing',true):''),
                {onOpen:wirePalette});
            if(!q)return;
            d.color=q.preset?q.color:'';
            if(q.current&&s){d.remember();s.color=q.color}
            break;
        }
        case 'copy':case 'cut':if(s){
            a.clipboard=copy(s);
            if(cmd==='cut')deleteShape(d,s);else toast('Drawing copied.');
        }return;
        case 'paste':return duplicate(a,d,a.clipboard,false);
        case 'duplicate':return duplicate(a,d,s,true);
        case 'delete':if(s?.locked){toast('Unlock this drawing first.');return;}return deleteShape(d,s);
        case 'always':if(s){d.remember();s.scope=s.scope==='all'?'fade':'all'}break;
        case 'lock-shape':if(s){d.remember();s.locked=!s.locked}break;
        case 'show-measure':if(s){d.remember();s.show=!s.show}break;
        case 'goto':return gotoFrame(d);
        case 'playback-mode':return playbackMode(d);
        case 'timing':return timing(d);
        case 'adjust':return imageSettings(d);
        case 'restore-image':d.remember();doc.view=fresh(doc.video).view;d.fit();break;
        case 'models':{
            const ret=await dialog('Observational reference',choice('tool','Posture model',Object.keys(models).filter(t=>!angleTools.includes(t)&&t!=='HorizontalDistance').map(t=>[t,title(t)]),'HumanModel')+
                '<p class="help">Click on the video to place the model, then drag each joint into position.</p>',{ok:'Choose'});
            if(ret)d.setTool(ret.tool);return;
        }
        case 'track-path':return trackPath(a,d,p);
        case 'track-selected':if(s)return tracking(a,d,s,d.currentHandle??s.tracePoint??0);return;
        case 'manual-track':return manualTrack(d,s);
        case 'mark-point':return markPoint(d,p);
        case 'trim-track':return trimTrack(d,s);
        case 'track-done':d.manual=d.pendingTrack=null;d.select(null);a.status();return;
        case 'frame-point':case 'step-point':{
            if(!s||s.locked)return;a.pauseGroup(d);d.remember();
            if(!s.samples.length)addSample(s,s.t,s.p);
            const pt=positions(s,t);addSample(s,t,pt);d.refresh();
            // Advancing is navigation. The next position may already be
            // measured, and no new position has been observed there yet.
            if(cmd==='step-point')await d.step(1);
            return;
        }
        case 'stabilization':{
            const paths=doc.shapes.filter(x=>x.type==='Track'&&x.samples.length>1);
            if(!paths.length){toast('Track a fixed background feature across two or more frames first.');return}
            const r=await dialog('Image stabilization',choice('anchor','Reference track',[['','Off'],...paths.map(x=>[x.id,x.name])],
                doc.stabilization||paths.find(x=>x===s)?.id||paths[0].id)+
                '<p class="help">Keeps the reference point in the same place on screen. Choose a stationary detail in the background. Measurements remain in the original image coordinates.</p>',{ok:'Apply'});
            if(!r)return;
            d.remember();doc.stabilization=r.anchor||null;break;
        }
        case 'stabilize-track':if(s?.type==='Track'&&s.samples.length>1){
            d.remember();doc.stabilization=doc.stabilization===s.id?null:s.id;
        }break;
        case 'clear-track':
            if(s&&!s.locked&&await ask('Remove tracking','Keep the current position and clear the other tracked samples?','Clear')){
                d.remember();d.pendingTrack=d.manual=null;s.p=[...positions(s,t)];s.samples=[];s.t=t;
                if(s.type==='Track')addSample(s,t,s.p);else addKey(doc,t);
                if(doc.stabilization===s.id)doc.stabilization=null;
            }break;
        case 'linear':case 'angular':case 'scatter':case 'angle-angle':return chart(a,d,cmd);
        case 'overview':return overview(a,d);
        case 'kinogram':return kinogram(a,d);
        default:return exportAction(a,d,cmd);
    }
    d.refresh();
}
