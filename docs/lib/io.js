// SPDX-License-Identifier: GPL-2.0-only
import {E,clamp,copy,download,num,short,near,suggestName,at,formatTime,uid} from './core.js?v=d650e525c07c';
import {btn,dialog,field,choice,checkbox,options,$,$$,esc,toast,ask} from './ui.js?v=d650e525c07c';
import {demoFile,isImage,isVideo} from './media.js?v=d650e525c07c';
import {renderFrame,getPNG,outputSize} from './render.js?v=d650e525c07c';
import {readKva,writeKva,checkedDocument} from './kva.js?v=d650e525c07c';
import {job,tableRows,csv} from './jobs.js?v=d650e525c07c';
import {make,fresh,timingFor,positions,angleSubjects,series,addKey,addSample,real,measure,matrix,factor,title} from './model.js?v=d650e525c07c';
import {exportImages,exportMovie,comparison} from './video-export.js?v=d650e525c07c';
import {models} from './catalog.js?v=d650e525c07c';

const fileStem=name=>suggestName(name).toLowerCase();
const projectName='Kinovea Web workspace';
const nameOf=d=>suggestName(d.media.name);
function rememberName(d){d.dirty=false;d.app.update();}
function saveProject(a){
    const decks=a.decks.filter(d=>d.ready&&!d.root.hidden);
    const data={format:projectName,version:1,dual:a.dual,active:decks.indexOf(a.active),linked:a.linked,merged:a.merged,alpha:a.alpha,
        inverted:$('#screens').classList.contains('inverted'),
        screens:decks.map(d=>({doc:d.doc,n:d.media.n,zoom:d.zoom,pan:d.pan,loop:d.loop,speed:d.speed,reverse:d.reverse}))};
    download(nameOf(a.active)+'.kinovea.json',JSON.stringify(data),'application/json');
    decks.forEach(rememberName);toast('Workspace saved. Keep the source videos with the JSON file.');
}
export async function openKneeExample(a){
    const response=await fetch('./rastreio/Joelho.kinovea.json'+new URL(import.meta.url).search);
    if(!response.ok)throw new Error('Could not load the example project.');
    await restoreProject(a,await response.json(),[],false);
}
async function restoreProject(a,data,files,announce=true){
    if(data.format!==projectName||data.version!==1||!data.screens?.length||data.screens.length>2)
        throw new Error('Unrecognized web project.');
    const entries=data.screens, chosen=[],mismatches=[];
    const pool=[...files,...a.decks.map(d=>d.media.file),...a.library].filter(Boolean);
    for(const [i,entry] of entries.entries()){
        const v=entry.doc?.video;if(!v||typeof v.name!=='string')throw new Error('Project has no video reference.');
        checkedDocument(entry.doc,v);
        chosen[i]=v.demo?await demoFile():pool.find(f=>f.name===v.name&&(!v.size||v.size===f.size));
        if(!chosen[i])mismatches.push(i);
    }
    if(mismatches.length){
        const ret=await dialog('Locate source videos','<p>The project contains annotations and playback settings. Select the corresponding original media.</p>'+
            mismatches.map(i=>`<label>${esc(entries[i].doc.video.name)}<input name="media${i}" type="file" accept="video/*,image/*,.mov,.m4v" required></label>`).join(''),{ok:'Open project'});
        if(!ret)return;
        for(const i of mismatches)chosen[i]=ret['media'+i];
    }
    if(a.decks.some(d=>d.dirty)&&!await ask('Load workspace','Replace open videos and unsaved changes?','Load'))return;
    a.pauseAll();a.linked=false;a.setMerge(false);a.setDual(entries.length===2);
    if(entries.length===1)a.decks[1].close();
    for(const [i,entry] of entries.entries()){
        const deck=a.decks[i];
        await deck.load(chosen[i],!!entry.doc.video.demo);
        if(entry.doc.video.fps>0)deck.media.setFPS(entry.doc.video.fps);
        const restored=checkedDocument(entry.doc,deck.media.meta);
        timingFor(restored.shapes,deck.media);deck.setDocument(restored);
        deck.zoom=clamp(Number(entry.zoom)||1,.1,24);
        deck.pan=[0,1].map(j=>clamp(Number(entry.pan?.[j])||0,-100000,100000));
        deck.speed=clamp(Number(entry.speed)||100,1,200);deck.loop=!!entry.loop;deck.reverse=!!entry.reverse;
        await deck.seek(clamp(Number(entry.n)||0,0,deck.media.count-1),true,true);deck.refresh();
    }
    $('#screens').classList.toggle('inverted',!!data.inverted);
    a.activate(a.decks[+data.active===1&&a.dual?1:0]);a.linked=!!data.linked&&a.dual;
    a.alpha=clamp(Number.isFinite(data.alpha)?data.alpha:.5,0,1);$('#alpha').value=a.alpha*100;
    a.setMerge(!!data.merged&&a.dual);a.update();
    if(announce)toast('Workspace restored.');
}
function srtTime(text){
    const [h,m,s]=text.replace(',','.').split(':').map(Number);
    return h*3600+m*60+s;
}
function importSrt(d,str){
    let n=0;
    for(const block of str.replace(/\r/g,'').split(/\n\s*\n/)){
        const hit=block.match(/(\d+:\d+:\d+[,.]\d+)\s*-->\s*(\d+:\d+:\d+[,.]\d+)[^\n]*\n([\s\S]*)/);
        if(!hit)continue;
        const t=srtTime(hit[1]),end=srtTime(hit[2]),text=hit[3].trim();
        if(!Number.isFinite(t+end)||t>d.media.duration)continue;
        if(n++===0)d.remember();
        const k=addKey(d.doc,t,text.split('\n')[0].slice(0,64));k.comment=text;
        d.doc.shapes.push(make('Label',[d.media.w/2,d.media.h*.87],t,d.doc,{scope:'zone',start:t,end,text,color:'#ffffff'}));
    }
    if(!n)throw new Error('No valid subtitle cues matched this clip.');
    d.refresh();toast('Imported '+n+' subtitle cues.');
}
function importTrajectory(d,text,trc){
    const rows=text.trim().split(/\r?\n/).map(line=>line.split(trc?'\t':/[,;\t]/).map(v=>v.trim().replace(/^"|"$/g,'')));
    let ids,unit='px',start=0,rate=d.media.fps;
    if(trc){
        const heading=rows.findIndex(row=>row[0]?.toLowerCase().startsWith('frame#'));
        if(heading<0)throw new Error('Invalid TRC file.');
        ids=rows[heading].slice(2).filter(Boolean);
        unit=rows[2]?.[4]||'px';rate=+rows[2]?.[0]||rate;start=heading+2;
    }else{
        ids=['Imported trajectory'];
        const header=rows[0]?.join(' ')||'';
        const u=header.match(/\bX\s*\(([^)]+)\)/i);
        if(u){unit=u[1];start=1;}
    }
    if(!ids.length||ids.length>200)throw new Error('No usable marker columns in this file.');
    if(unit!=='px'&&unit!==d.doc.cal.unit)throw new Error('Calibrate this clip in '+unit+' before loading these coordinates.');
    const inv=E.Inverse(matrix(d.doc));
    const tracks=ids.map((name,i)=>{
        const samples=[];
        for(const row of rows.slice(start)){
            const offset=trc?2+3*i:1;
            const [x,y]=row.slice(offset,offset+2).map(x=>x!==''?Number(x):NaN);
            const rawTime=trc?(row[1]?+row[1]:(+row[0]-1)/rate):Number(row[0]);
            const t=rawTime*factor(d.doc)+d.doc.zero;
            if(!Number.isFinite(t+x+y)||t<0||t>d.media.duration)continue;
            const p=(unit==='px'&&!trc&&!start)?[x,y]:[...E.Project([x,y],inv)];
            if(p.every(Number.isFinite))samples.push({t,p});
        }
        samples.sort((a,b)=>a.t-b.t);
        return samples.length?make('Track',samples[0].p,samples[0].t,d.doc,{name,samples,fullTrail:true}):null;
    }).filter(Boolean);
    if(!tracks.length)throw new Error('Expected rows with time (s), X (px), Y (px) inside this video.');
    d.remember();d.doc.shapes.push(...tracks);d.selected=tracks[0].id;d.refresh();d.app.panel('tracks',true);
}
export async function loadFile(a,d,f,files=[]){
    if(f.size>64*1024*1024)throw new Error('Analysis files must be under 64 MiB.');
    const text=(await f.text()).replace(/^\uFEFF/,'');
    if(/\.json$/i.test(f.name))return restoreProject(a,JSON.parse(text),files);
    const kva=/\.(xml|kva)$/i.test(f.name);
    let paired=false;
    if(kva){
        if(/<!DOCTYPE|<!ENTITY/i.test(text))throw new Error('External XML definitions are not supported.');
        const source=new DOMParser().parseFromString(text,'application/xml');
        if(source.documentElement.tagName!=='KinoveaVideoAnalysis')throw new Error('This is not a Kinovea annotation file.');
        const original=source.querySelector('OriginalFilename')?.textContent||'';
        const filename=(source.querySelector('FullPath')?.textContent||'').split(/[\\/]/).pop()||original;
        const sample=source.querySelector('KinoveaWeb')?.textContent.includes('"demo":true')&&fileStem(filename)==='pedal stroke';
        const target=a.decks.find(v=>v.ready&&!v.root.hidden&&fileStem(v.media.name)===fileStem(filename));
        if(target){d=target;a.activate(d);}
        else if(sample){if(!await a.load(d,await demoFile(),true))return;paired=true;}
        else if(!d.ready||(!files.length&&filename&&fileStem(d.media.name)!==fileStem(filename))){
            const q=await dialog('Locate video',`<p>Annotations for <b>${esc(filename||f.name)}</b>. Choose the matching video or image.</p><input name="video" type="file" accept="video/*,image/*,.mov" ${d.ready?'':'required'}>`+
                (d.ready?checkbox('current','Use current video instead ('+d.media.name+')',false):''),{
                ok:'Continue',validate:v=>!v.current&&!v.video?.size?'Choose the source file or the current video.':''});
            if(!q)return;
            if(!q.current){if(!await a.load(d,q.video))return;paired=true;}
        }
    }
    if(!d.ready)throw new Error('Open the corresponding video first.');
    a.pauseAll();
    if(/\.srt$/i.test(f.name))return importSrt(d,text);
    if(/\.(csv|trc)$/i.test(f.name))return importTrajectory(d,text,/\.trc$/i.test(f.name));
    const incoming=readKva(text,d.media.meta);
    timingFor(incoming.shapes,d.media);
    let merge=false;
    if(!paired&&(d.doc.keys.length||d.doc.shapes.length)&&(!d.media.demo||d.dirty)){
        const result=await dialog('Load annotations',`<p>${incoming.keys.length} key images and ${incoming.shapes.length} drawings or tracks.</p>`+
            choice('mode','Import mode',[['merge','Merge with current analysis'],['replace','Replace current analysis']],'merge'),
            {ok:'Load'});if(!result)return;merge=result.mode==='merge';
    }
    d.remember();d.selected=null;
    if(merge){
        for(const key of incoming.keys){if(!d.doc.keys.some(k=>near(k.t,key.t)))d.doc.keys.push(key);}
        d.doc.keys.sort((a,b)=>a.t-b.t);
        const existing=new Set(d.doc.shapes.map(s=>s.id));
        for(const s of incoming.shapes){
            const original=s.id;
            if(existing.has(original))s.id=uid();
            if(incoming.cal.id===original)incoming.cal.id=s.id;
            if(incoming.stabilization===original)incoming.stabilization=s.id;
            existing.add(s.id);d.doc.shapes.push(s);
        }
        if(!d.doc.stabilization)d.doc.stabilization=incoming.stabilization;
        if(d.doc.cal.kind==='pixels')d.doc.cal=incoming.cal;
    }else {d.doc=incoming;d.dirty=false;}
    d.refresh();a.panel('keys',true);
    await d.seek(d.media.frame(d.doc.keys[0]?.t??d.doc.zone[0]));
    toast('Loaded '+incoming.keys.length+' key images and '+incoming.shapes.length+' objects.');
}
function stamps(d){
    const rows=[['Video time (s)','Time (s)','Frame','Key image','Comments','Object','Type','Measurement','Source points (px)']];
    const times=[...new Set([...d.doc.keys.map(x=>x.t),...d.doc.shapes.map(x=>x.t)])].sort((a,b)=>a-b);
    for(const t of times){
        const k=d.doc.keys.find(k=>k.t===t),objects=d.doc.shapes.filter(s=>s.t===t);
        if(!objects.length)objects.push(null);
        for(const s of objects){
            const p=s?positions(s,t):[];
            rows.push([t,real(d.doc,t),d.media.frame(t)+1,k?.title,k?.comment,s?.name,s?.type,s?measure(s,p,d.doc,t):'',p.join(';')]);
        }
    }
    return rows;
}
function asSrt(t){
    const clock=formatTime(Math.max(0,t));
    return (clock.length===9?'00:':'')+clock.replace('.',',');
}
function markers(doc){
    return doc.shapes.filter(s=>s.samples.length).map((s,i)=>[i,s]);
}
function exportTRC(d){
    const tracks=markers(d.doc).flatMap(([,s])=>Array.from({length:s.p.length/2},(_,i)=>({s,i})));
    if(!tracks.length){toast('Add a tracked drawing or path first.');return;}
    const times=[...new Set(tracks.flatMap(({s})=>s.samples.map(v=>v.t)))].sort((a,b)=>a-b);
    const rate=d.doc.capture,unit=d.doc.cal.unit,m=matrix(d.doc);
    const rows=[['PathFileType',4,'(X/Y/Z)',nameOf(d)+'.trc'],['DataRate','CameraRate','NumFrames','NumMarkers','Units','OrigDataRate','OrigDataStartFrame','OrigNumFrames'],
        [rate,rate,times.length,tracks.length,unit,rate,1,times.length],
        ['Frame#','Time',...tracks.flatMap(({s,i},j)=>[(s.name+'_'+(j+1)).replace(/\s+/g,'_'),'',''])],
        ['','',...tracks.flatMap((_,i)=>['X'+(i+1),'Y'+(i+1),'Z'+(i+1)])],[]];
    times.forEach((t,n)=>rows.push([n+1,short(real(d.doc,t),7),...tracks.flatMap(({s,i})=>
        t<s.samples[0].t||t>s.samples.at(-1).t?['','','']:[...E.Project(at(positions(s,t),i),m)].map(x=>short(x,6)).concat(0))]));
    download(nameOf(d)+'.trc',rows.map(row=>row.join('\t')).join('\r\n'),'text/plain');
}
async function exportCSV(d){
    const tracks=markers(d.doc);
    const choices=[['events','Key images and measurements'],['timers','Stopwatches and counters']];
    tracks.forEach(([i,s])=>{
        for(let n=0;n<s.p.length/2;n++)choices.push(['point:'+i+':'+n,s.name+' · point '+(n+1)]);
        if(models[s.type]?.weights.length)choices.push(['point:'+i+':-1',s.name+' · center of mass']);
        angleSubjects(s).forEach((joint,j)=>choices.push(['angle:'+i+':'+j,joint.name+' · angular kinematics']));
    });
    const q=await dialog('Export to spreadsheet',choice('what','Table',choices,'events')+checkbox('filter','Smooth track coordinates with Butterworth filter',false)+
        '<p class="help">CSV files use commas and a decimal point. Times are expressed in seconds from the time origin.</p>',{ok:'Export CSV'});
    if(!q)return;
    const [kind,id,n]=q.what.split(':');
    let rows;
    if(kind==='events')rows=stamps(d);
    else if(kind==='timers'){
        rows=[['Object','Event','Time (s)','Video time (s)']];
        for(const s of d.doc.shapes)for(const [i,t] of s.events.entries())
            rows.push([s.name,s.type==='ChronoMulti'?(i%2?'Stop':'Start'):'Beat',real(d.doc,t),t]);
        for(const s of d.doc.shapes)for(const t of s.splits||[])rows.push([s.name,'Split',real(d.doc,t),t]);
    }else {
        const s=tracks[+id][1],angular=kind==='angle';
        const subject=angular?angleSubjects(s)[Number(n)||0]:s;
        rows=tableRows(series(d.doc,subject,Number(n)||0,angular,!!q.filter));
    }
    if(rows.length<2){toast('No rows to export in this table.');return;}
    download(nameOf(d)+'-'+kind+'.csv',csv(rows),'text/csv;charset=utf-8');
}
export async function exportAction(a,d,cmd){
    switch(cmd){
        case 'save':case 'save-as':{
            let name=nameOf(d);
            if(cmd==='save-as'){
                const q=await dialog('Save annotations as',field('name','File name',name,'text','required autofocus maxlength="150"')+
                    '<p class="help">Save the KVA sidecar alongside the original video. The video itself stays unchanged.</p>',{ok:'Save'});
                if(!q)return;name=q.name.replace(/\.kva$/i,'');
            }
            download(name+'.kva',writeKva(d.doc),'application/octet-stream');rememberName(d);toast('KVA saved. Keep the original video with it.');return;
        }
        case 'project':return saveProject(a);
        case 'csv':return exportCSV(d);
        case 'trc':return exportTRC(d);
        case 'srt':{
            const text=d.doc.keys.map((k,i)=>{
                const next=d.doc.keys[i+1]?.t??d.media.duration;
                const end=Math.min(d.media.duration,k.t+3,next);
                return `${i+1}\r\n${asSrt(k.t)} --> ${asSrt(end)}\r\n${k.comment||k.title}`;
            }).join('\r\n\r\n');
            if(!text){toast('Create key images with comments before exporting subtitles.');return;}
            download(nameOf(d)+'.srt',text+'\r\n','text/plain;charset=utf-8');return;
        }
        case 'png':case 'copy-image':case 'both-png':{
            const canvas=cmd==='both-png'?comparison(a).paint():renderFrame(d,document.createElement('canvas'),{timecode:a.timecode});
            const blob=getPNG(canvas);
            if(cmd==='copy-image'&&navigator.clipboard?.write&&window.ClipboardItem){
                try{await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);toast('Image copied.');return;}
                catch{toast('Clipboard access unavailable. Saving the PNG instead.')}
            }
            download(nameOf(d)+'-'+String(d.media.n+1).padStart(5,'0')+'.png',await blob);return;
        }
        case 'key-images':return exportImages(a,d);
        case 'movie':return exportMovie(a,d);
        case 'both-movie':return exportMovie(a,d,true);
        default:throw new Error('Unavailable command '+cmd);
    }
}
