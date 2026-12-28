// SPDX-License-Identifier: GPL-2.0-only
import {E,download,suggestName,pauseTick,short,clamp,near} from './core.js?v=38022ab4d8ca';
import {dialog,choice,field,checkbox,toast,esc} from './ui.js?v=38022ab4d8ca';
import {renderFrame,getPNG,outputSize} from './render.js?v=38022ab4d8ca';
import {job} from './jobs.js?v=38022ab4d8ca';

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
    const {zipSync}=await import('../vendor/fflate.js?v=38022ab4d8ca');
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
    const [l,r]=d.range,m=d.media,keys=activeKeys(d),fps=+q.fps;
    const seconds=+q.hold||0;
    const speed=q.speed==='playback'?Math.max(.01,d.speed/100):q.speed==='real'?d.speedFactor:1;
    const start=m.time(l),end=r===m.count-1?m.duration:m.time(r+1);
    const count=Math.max(1,Math.round((end-start)*fps/speed));
    const hold=Math.max(1,Math.round(seconds*fps));
    if((q.kind==='slides'?0:count)+(q.kind==='plain'?0:hold*keys.length)>240000)throw new Error('Shorten the working zone before exporting this many frames.');
    let frames=[];
    if(q.kind==='slides'){
        for(const n of keys)for(let i=0;i<hold;i++)frames.push(n);
    }else{
        let k=0;
        for(let i=0;i<count;i++){
            const n=clamp(m.frame(start+i*speed/fps),l,r);
            while(q.kind==='pauses'&&k<keys.length&&keys[k]<=n){
                for(let j=0;j<hold;j++)frames.push(keys[k]);k++;
            }
            frames.push(n);
        }
        if(q.kind==='pauses')while(k<keys.length){for(let i=0;i<hold;i++)frames.push(keys[k]);k++;}
    }
    return q.reverse?frames.reverse():frames;
}

async function createEncoder(canvas,fps){
    if(!window.VideoEncoder||!window.VideoFrame)return null;
    const {width,height}=canvas;
    const bitrate=clamp(Math.round(width*height*fps*.16),800000,24000000);
    for(const codec of ['avc1.42001f','avc1.4d002a','avc1.640033']){
        const config={codec,width,height,framerate:fps,bitrate,avc:{format:'avc'},latencyMode:'realtime'};
        try {
            if(!(await VideoEncoder.isConfigSupported(config)).supported)continue;
            const {Muxer,ArrayBufferTarget}=await import('../vendor/mp4-muxer.mjs?v=38022ab4d8ca');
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
export async function exportMovie(a,d){
    if(d.media.image)return;
    const keys=activeKeys(d);
    const q=await dialog('Export video',choice('kind','Content',[['plain','Working zone'],['pauses','Pause on key images'],['slides','Key image slideshow']],'plain')+
        choice('speed','Speed',[['video','Original video'],['playback','Current playback ('+short(d.speed)+'%)'],['real','Real-time action']],'video')+
        choice('fps','Output frame rate',[15,24,25,30,50,60],30)+choice('size','Longest side',resolution,1280)+
        field('hold','Key image hold (s)',1,'number','step=".1" min=".1" max="60" required')+
        choice('container','Encoder',[['auto','MP4 if available'],['stream','Real-time recording']],'auto')+
        `<div class="form-grid">${checkbox('draw','Drawings',true)+checkbox('time','Timecode',a.timecode)+checkbox('reverse','Reverse',d.reverse)}</div>`+
        '<p class="help">Exports a silent annotated video. MP4 uses H.264 where available. Browser recording may use WebM, and its timing depends on device performance.</p>',{
        ok:'Export video',validate:q=>q.kind!=='plain'&&!keys.length?'No key images in this working zone.':''});
    if(!q)return;
    const frames=exportFrames(d,q),size=outputSize(d.doc,+q.size),canvas=document.createElement('canvas'),orig=d.media.n;
    [canvas.width,canvas.height]=size;
    const paint=()=>renderFrame(d,canvas,{size,timecode:!!q.time,hidden:!q.draw});
    await job(a,d,'Exporting',async task=>{
        let encoder;
        try{
            if(q.container==='auto')encoder=await createEncoder(canvas,+q.fps);
            const mp4=!!encoder;
            if(!mp4){await d.media.seek(frames[0]);paint();encoder=streamEncoder(canvas,+q.fps)}
            for(let i=0;i<frames.length;i++){
                if(task.stop)return;
                if(!i||frames[i]!==frames[i-1]){
                    await d.media.seek(frames[i]);paint();
                }
                await encoder.frame(i);
                task.update(i+1,frames.length,mp4?'H.264':'Recording');
                if(i%6===0){d.paint();await pauseTick()}
            }
            const blob=await encoder.finish();
            if(!blob?.size)throw new Error('The browser produced an empty movie. Try a different output size.');
            download(suggestName(d.media.name)+'-analysis.'+(blob.type.includes('mp4')?'mp4':'webm'),blob);
        }finally{encoder?.close();await d.seek(orig,true,true)}
    });
}
