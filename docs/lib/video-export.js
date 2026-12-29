// SPDX-License-Identifier: GPL-2.0-only
import {E,download,suggestName,pauseTick,short,clamp,near} from './core.js?v=d650e525c07c';
import {dialog,choice,field,checkbox,toast,esc} from './ui.js?v=d650e525c07c';
import {renderFrame,getPNG,outputSize} from './render.js?v=d650e525c07c';
import {job} from './jobs.js?v=d650e525c07c';

const activeKeys=d=>[...new Set(d.doc.keys.map(k=>d.media.frame(k.t)).filter(n=>n>=d.range[0]&&n<=d.range[1]))];
const resolution=[[1280,'Up to 1280 px'],[1920,'Up to 1920 px'],[3840,'Up to 3840 px'],[720,'Up to 720 px']];
export async function exportImages(a,d){
    const keyFrames=activeKeys(d),[l,r]=d.range;
    const q=await dialog('Export image sequence',choice('mode','Images',[['keys','Key images ('+keyFrames.length+')'],['all','Working zone ('+(r-l+1)+')']],keyFrames.length?'keys':'all')+
        field('step','Every Nth image',1,'number','min="1" step="1" required')+choice('size','Longest side',[[100000,'Original size'],...resolution],100000)+
        checkbox('draw','Include drawings',true)+checkbox('time','Include timecode',a.timecode)+
        '<p class="help">PNG images are packaged in one ZIP on your device. Use a short working zone for large images.</p>',{
        ok:'Export ZIP',validate:v=>v.mode==='keys'&&!keyFrames.length?'There are no key images in this zone.':''});
    if(!q)return;
    const frames=q.mode==='keys'?keyFrames.filter((n,i)=>!(i%+q.step)):Array.from({length:Math.ceil((r-l+1)/+q.step)},(_,i)=>l+i*(+q.step));
    const {zipSync}=await import('../vendor/fflate.js?v=d650e525c07c');
    const original=d.media.n,size=outputSize(d.doc,+q.size),canvas=document.createElement('canvas'),name=suggestName(d.media.name),input={};
    await job(a,d,'Saving images',async task=>{
        let total=0;
        try{
            for(const [i,n] of frames.entries()){
                if(task.stop)return;
                await d.media.seek(n);
                renderFrame(d,canvas,{size,timecode:!!q.time,hidden:!q.draw});
                const blob=await getPNG(canvas);total+=blob.size;
                if(total>450*1024*1024)throw new Error('The sequence exceeded 450 MiB. Shorten the working zone or reduce the image size.');
                input[name+'-'+String(n+1).padStart(6,'0')+'.png']=new Uint8Array(await blob.arrayBuffer());
                task.update(i+1,frames.length);
            }
            if(!task.stop)download(name+'-images.zip',zipSync(input,{level:0}),'application/zip');
        }finally{await d.seek(original,true,true)}
    });
}
export function exportFrames(d,q){
    const [l,r]=d.range,m=d.media,fps=+q.fps;
    const speed=q.speed==='playback'?Math.max(.01,d.speed/100):q.speed==='real'?d.speedFactor:1;
    const keys=q.kind==='plain'?[]:activeKeys(d);
    const base=q.kind==='slides'?[]:E.ExportSequence(d.slot,m.fps,m.count,l,r,m.duration,fps,speed);
    const frames=E.WithPauses(base,keys,fps,+q.hold||0,!!q.reverse);
    if(!frames.length||(!base.length&&q.kind!=='slides'))throw new Error('Shorten the working zone or use fewer frames.');
    return frames;
}

export function comparison(a,{layout=a.merged?'overlay':'side',limit=8192,timecode=a.timecode,hidden=null}={}){
    if(!a.dual||!a.decks.every(d=>d.ready))throw new Error('Open a video on each screen first.');
    const reversed=layout!=='overlay'&&document.querySelector('#screens').classList.contains('inverted');
    const screens=reversed?[...a.decks].reverse():a.decks;
    const mode=layout==='side'?0:layout==='stack'?1:2;
    const rect=E.Comparison(...screens.map(d=>outputSize(d.doc)),mode,limit);
    const canvas=document.createElement('canvas'),panel=document.createElement('canvas');
    [canvas.width,canvas.height]=rect;
    const c=canvas.getContext('2d',{alpha:false});
    function paint(){
        c.globalAlpha=1;c.fillStyle='#1c272e';c.fillRect(0,0,canvas.width,canvas.height);
        for(const i of [0,1]){
            const d=screens[i],[x,y,w,h]=rect.slice(2+4*i,6+4*i);
            renderFrame(d,panel,{size:[w,h],timecode,hidden:hidden??d.hideDrawings});
            if(i&&mode===2)c.globalAlpha=a.alpha;
            c.drawImage(panel,x,y);
        }
        return canvas;
    }
    return {canvas,paint};
}
function syncParameters(d){
    return [d.slot,d.media.fps,d.media.count,...d.range,d.doc.sync,d.speedFactor];
}

async function createEncoder(canvas,fps){
    if(!window.VideoEncoder||!window.VideoFrame)return null;
    const {width,height}=canvas;
    const bitrate=clamp(Math.round(width*height*fps*.16),800000,24000000);
    for(const codec of ['avc1.42001f','avc1.4d002a','avc1.640033']){
        const config={codec,width,height,framerate:fps,bitrate,avc:{format:'avc'},latencyMode:'realtime'};
        try {
            if(!(await VideoEncoder.isConfigSupported(config)).supported)continue;
            const {Muxer,ArrayBufferTarget}=await import('../vendor/mp4-muxer.mjs?v=d650e525c07c');
            const target=new ArrayBufferTarget();
            const muxer=new Muxer({target,video:{codec:'avc',width,height,frameRate:fps},fastStart:'in-memory'});
            let error;
            const encoder=new VideoEncoder({output:(chunk,meta)=>{try{muxer.addVideoChunk(chunk,meta)}catch(e){error=e}},error:e=>{error=e}});
            encoder.configure(config);
            return {
                async frame(i){
                    if(error)throw error;
                    while(encoder.encodeQueueSize>6&&!error)await pauseTick(5);
                    if(error)throw error;
                    const t=Math.round(1e6*i/fps);
                    const frame=new VideoFrame(canvas,{timestamp:t,duration:Math.round(1e6*(i+1)/fps)-t});
                    try{encoder.encode(frame,{keyFrame:i%Math.round(fps*2)===0})}finally{frame.close()}
                },
                async finish(){
                    if(error)throw error;await encoder.flush();if(error)throw error;
                    muxer.finalize();return new Blob([target.buffer],{type:'video/mp4'});
                },
                close(){if(encoder.state!=='closed')encoder.close();}
            };
        } catch{}
    }
    return null;
}
export const mimeForRecorder=()=>window.MediaRecorder&&['video/webm;codecs=vp9','video/webm;codecs=vp8','video/mp4','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
function streamEncoder(canvas,fps){
    const mimeType=mimeForRecorder();
    if(!mimeType||!canvas.captureStream)throw new Error('No supported browser video encoder. Use the PNG sequence export.');
    const stream=canvas.captureStream(fps);let recorder,parts=[],error;
    try{
        recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:8000000});
        recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
        recorder.onerror=e=>{error=e.error||new Error('Video encoding failed')};
        recorder.start(1000);
    }catch(e){stream.getTracks().forEach(t=>t.stop());throw e;}
    return {frame:async()=>{if(error)throw error;await pauseTick(1000/fps)},
        finish:()=>new Promise((resolve,reject)=>{
            if(error){reject(error);return;}
            recorder.onstop=()=>resolve(new Blob(parts,{type:recorder.mimeType}));
            recorder.stop();
        }),
        close(){if(recorder.state!=='inactive')recorder.stop();stream.getTracks().forEach(t=>t.stop());}};
}
export async function exportMovie(a,d,both=false){
    if(both&&(!a.dual||!a.decks.every(s=>s.ready)))throw new Error('Open a video on each screen first.');
    if(both&&d.media.image)d=a.decks[1-d.slot];
    if(d.media.image){toast('Choose a video to export.');return;}
    const other=both?a.decks[1-d.slot]:null;
    const keys=activeKeys(d);
    const arrangement=both?choice('layout','Layout',[['side','Side by side'],['stack','Top and bottom'],['overlay','Overlay']],a.merged?'overlay':'side')+
        '<p class="help">Uses the working zone of '+esc(d.media.name)+' and the synchronization points of both videos. Outside a clip’s working zone, its nearest end frame is held.</p>':'';
    const q=await dialog(both?'Export comparison':'Export video',arrangement+choice('kind','Content',[['plain','Working zone'],['pauses','Pause on key images'],['slides','Key image slideshow']],'plain')+
        choice('speed','Speed',[['video','Original video'],['playback','Current playback ('+short(d.speed)+'%)'],['real','Real-time action']],'video')+
        choice('fps','Output frame rate',[15,24,25,30,50,60],30)+choice('size','Longest side',resolution,1280)+
        field('hold','Key image hold (s)',1,'number','step=".1" min=".1" max="60" required')+
        choice('container','Encoder',[['auto','MP4 if available'],['stream','Real-time recording']],'auto')+
        `<div class="form-grid">${checkbox('draw','Drawings',true)+checkbox('time','Timecode',a.timecode)+checkbox('reverse','Reverse',d.reverse)}</div>`+
        '<p class="help">Exports a silent annotated video. MP4 uses H.264 where available. Browser recording may use WebM, and its timing depends on device performance.</p>',{
        ok:'Export video',validate:q=>q.kind!=='plain'&&!keys.length?'No key images in this working zone.':''});
    if(!q)return;
    const frames=exportFrames(d,q),size=outputSize(d.doc,+q.size),orig=d.media.n,otherOrig=other?.media.n;
    const options={timecode:!!q.time,hidden:!q.draw};
    const pair=both?comparison(a,{...options,layout:q.layout,limit:+q.size}):null;
    const canvas=pair?.canvas||document.createElement('canvas');
    if(!pair)[canvas.width,canvas.height]=size;
    const otherFrames=both?E.OtherFrames(frames,syncParameters(d),syncParameters(other)):null;
    const paint=async i=>{
        const reads=[d.media.seek(frames[i])];
        if(both&&(!i||otherFrames[i]!==otherFrames[i-1]))reads.push(other.media.seek(otherFrames[i]));
        if((await Promise.all(reads)).some(ok=>!ok))throw new Error('Video export interrupted while seeking.');
        if(pair)pair.paint();
        else renderFrame(d,canvas,{size,...options});
    };
    await job(a,d,'Exporting',async task=>{
        let encoder;
        try{
            if(other){other.busy=true;other.syncTarget=null;}
            if(q.container==='auto')encoder=await createEncoder(canvas,+q.fps);
            const mp4=!!encoder;
            if(!mp4){await paint(0);encoder=streamEncoder(canvas,+q.fps)}
            for(let i=0;i<frames.length;i++){
                if(task.stop)return;
                if(!i?mp4:frames[i]!==frames[i-1])await paint(i);
                await encoder.frame(i);
                task.update(i+1,frames.length,mp4?'H.264':'Recording');
                if(i%6===0){d.paint();other?.paint();await pauseTick()}
            }
            const blob=await encoder.finish();
            if(!blob?.size)throw new Error('The browser produced an empty movie. Try a different output size.');
            download(suggestName(d.media.name)+(both?'-comparison.':'-analysis.')+(blob.type.includes('mp4')?'mp4':'webm'),blob);
        }finally{
            encoder?.close();
            if(other)other.busy=false;
            await Promise.all([d.seek(orig,true,true),other?.seek(otherOrig,true,true)]);
        }
    });
}
