// SPDX-License-Identifier: GPL-2.0-only
import {createFile,DataStream,Endianness} from '../vendor/mp4box/mp4box.all.mjs?v=d650e525c07c';
import {E,clamp,waitEvent} from './core.js?v=d650e525c07c';
import {SoftwareVideo} from './software.js?v=d650e525c07c';

const mobile=matchMedia('(pointer:coarse)').matches||/Android|iPhone|iPad/i.test(navigator.userAgent);
const release=frame=>{if(frame?.close)frame.close();else if(frame)frame.width=frame.height=0};
export function isImage(file){return /^image\//.test(file.type)||/\.(png|jpe?g|bmp|avif|webp|gif)$/i.test(file.name)}
export function isVideo(file){return /^video\//.test(file.type)||/\.(mp4|m4v|mov|avi|webm|mkv|ogv|mpeg|mpg|3gp|mts|m2ts|wmv|asf|flv|ts|dv)$/i.test(file.name)}
export async function demoFile(){
    const resp=await fetch('./assets/Pedal-stroke.mp4');
    if(!resp.ok) throw new Error('Could not read the local demo');
    return new File([await resp.blob()],'Pedal stroke.mp4',{type:'video/mp4',lastModified:0});
}
function avcDescription(entry) {
    const box=entry?.avcC||entry?.hvcC||entry?.vpcC||entry?.av1C;
    if(!box)return undefined;
    const stream=new DataStream(undefined,0,Endianness.BIG_ENDIAN);
    box.write(stream);
    return new Uint8Array(stream.buffer,8);
}
// MP4Box builds the sample table from moov. Jump over the media payload rather
// than reading the entire user's movie into JS memory. Decode by File.slice().
async function indexMp4(file) {
    if(!/\.(mp4|mov|m4v|3gp)$/i.test(file.name) && !/mp4|quicktime/i.test(file.type))return null;
    const parser=createFile(false);
    let info, msg;
    parser.onError=(kind,error)=>{msg=String(error||kind)};
    parser.onReady=x=>{info=x;};
    let offset=0, scanned=0;
    while(!info && !msg && offset<file.size && scanned<64*1024*1024) {
        const buf=await file.slice(offset,offset+1024*1024).arrayBuffer();
        if(!buf.byteLength) break;
        buf.fileStart=offset;
        const next=parser.appendBuffer(buf);
        scanned+=buf.byteLength;
        offset=next>offset ? next : offset+buf.byteLength;
    }
    if(msg || !info || info.isFragmented) return null;
    const track=info.videoTracks.find(t=>t.video?.width);
    if(!track)return null;
    const duration=track.movie_duration/track.movie_timescale||track.duration/track.timescale;
    if(!Number.isFinite(duration)||duration<=0)return null;
    const source=parser.getTrackSamplesInfo(track.id);
    if(!source?.length || source.length!==track.nb_samples)return null;
    const raw=parser.getTrackById(track.id);
    const edit=raw?.edts?.elst?.entries;
    if(edit?.length>1 || edit?.[0]?.media_time===-1)return null;
    // Presentation order is independent of packet (DTS) order.
    const samples=source.map((s,i)=>({i,offset:s.offset,size:s.size,key:s.is_sync,pts:s.cts/s.timescale,duration:s.duration/s.timescale}));
    const ordered=[...samples].sort((a,b)=>a.pts-b.pts);
    const zero=ordered[0].pts;
    if(edit?.length && Math.abs(edit[0].media_time/track.timescale-zero)>.001)return null;
    const times=ordered.map((s,j)=>{
        s.n=j; s.us=Math.round((s.pts-zero)*1e6); return s.us/1e6;
    });
    const fit=E.FitTimes(times,ordered.at(-1).duration);
    if(!fit.length || !Number.isFinite(fit[1]) || fit[1]<=0 || Math.abs(fit[2]-duration)>Math.max(.2,3/fit[1]))return null;
    const index={times,fps:Math.abs(fit[1]-Math.round(fit[1]))<.00005?Math.round(fit[1]):fit[1],timescale:track.timescale,first:edit?.length?0:Math.round(zero*track.timescale),codec:track.codec,decoder:null};
    // Phone cameras often store landscape buffers with a 90° or 270°
    // display transform. WebCodecs returns the untransformed sample.
    const matrix=raw.tkhd?.matrix;
    const transform=matrix?[matrix[0],matrix[1],matrix[3],matrix[4]].map(x=>x/65536):[1,0,0,1];
    const [a,b,c,d]=transform,{width:w,height:h}=track.video;
    const aspect=source[0].description?.pasp;
    if(!globalThis.VideoDecoder || !globalThis.EncodedVideoChunk || !samples[0].key ||
       (aspect && aspect.hSpacing!==aspect.vSpacing) ||
       !transform.every(v=>[0,1,-1].includes(v))||a*a+b*b!==1||c*c+d*d!==1||a*c+b*d!==0||
       !(w>0&&h>0)||w*h>67108864)return index;
    Object.assign(index,{transform,duration:fit[2],w:b?h:w,h:b?w:h});
    const config={codec:track.codec,codedWidth:w,codedHeight:h};
    if(/^avc|^hev|^hvc/.test(track.codec)){
        config.description=avcDescription(source[0].description);
        if(!config.description)return index;
    }
    try {
        if((await VideoDecoder.isConfigSupported(config)).supported)
            index.decoder=new FrameDecoder(file,config,samples,ordered);
    }catch{}
    return index;
}

class FrameDecoder {
    constructor(file,config,packets,display){
        this.file=file;this.config=config;this.packets=packets;this.display=display;
        this.frames=new Map();this.lookup=new Map(display.map(s=>[s.us,s.n]));
        this.capacity=mobile?clamp(Math.floor(12_000_000/(config.codedWidth*config.codedHeight*4)),1,4):
            clamp(Math.floor(48000000/(config.codedWidth*config.codedHeight*2)),2,10);
        this.job=0;this.active=null;
    }
    cancel(){
        this.job++;
        if(this.active?.state==='configured')this.active.close();
        this.active=null;
    }
    clear(){this.cancel();for(const frame of this.frames.values())release(frame);this.frames.clear();}
    async read(n) {
        this.cancel();
        const token=this.job;
        if(this.frames.has(n))return this.frames.get(n);
        const wanted=this.display[n];
        let start=wanted.i,last=wanted.i;
        while(start>0&&!this.packets[start].key)start--;
        // A future reference frame can precede the target in decode order.
        // Also decode a small neighborhood for consecutive stepping.
        const end=Math.min(this.display.length,n+Math.ceil(this.capacity*.7));
        for(let i=n;i<end;i++) last=Math.max(last,this.display[i].i);
        const packet=this.packets[start],tail=this.packets[last];
        const span=tail.offset+tail.size-packet.offset;
        const block=span>0 && span<24*1024*1024 ? await this.file.slice(packet.offset,tail.offset+tail.size).arrayBuffer() : null;
        if(token!==this.job)return null;
        let failure;
        const decoder=new VideoDecoder({
            output:frame=>{
                const i=this.lookup.get(frame.timestamp);
                if(token!==this.job || i==null || i<n-(this.capacity-(end-n))||i>=end){frame.close();return;}
                release(this.frames.get(i));
                if(!mobile){this.frames.set(i,frame);return}
                // Android hardware decoders can stop producing frames until
                // earlier output surfaces are returned. Copy and release each
                // surface synchronously, even when only one frame was wanted.
                try{
                    const c=document.createElement('canvas');
                    c.width=frame.displayWidth;c.height=frame.displayHeight;
                    c.getContext('2d',{alpha:false,willReadFrequently:true}).drawImage(frame,0,0);
                    this.frames.set(i,c);
                }catch(e){failure=e}finally{frame.close()}
            },error:e=>{failure=e;}
        });
        this.active=decoder;
        const guard=setTimeout(()=>{
            if(decoder.state!=='closed'){
                failure=new Error('The frame decoder stopped responding.');
                decoder.close();
            }
        },mobile?4500:9000);
        try {
            decoder.configure(this.config);
            for(let i=start;i<=last;i++){
                const p=this.packets[i],local=p.offset-packet.offset;
                const data=block && local>=0 && local+p.size<=span ?
                    new Uint8Array(block,local,p.size) : await this.file.slice(p.offset,p.offset+p.size).arrayBuffer();
                if(token!==this.job)return null;
                if(failure)throw failure;
                decoder.decode(new EncodedVideoChunk({type:p.key?'key':'delta',timestamp:p.us,
                    duration:Math.max(1,Math.round(p.duration*1e6)),data}));
                if(decoder.decodeQueueSize>18) await decoderBackpressure(decoder);
            }
            await decoder.flush();
            if(failure)throw failure;
            if(token!==this.job)return null;
            const farthest=[...this.frames.keys()].sort((a,b)=>Math.abs(a-n)-Math.abs(b-n)).slice(this.capacity);
            for(const key of farthest){release(this.frames.get(key));this.frames.delete(key)}
            if(!this.frames.has(n))throw new Error('The decoder did not return the requested frame');
            return this.frames.get(n);
        } catch(e){ if(token===this.job)throw e; return null; }
        finally{clearTimeout(guard);if(decoder.state!=='closed')decoder.close();if(this.active===decoder)this.active=null;}
    }
}
async function decoderBackpressure(decoder){
    while(decoder.state==='configured'&&decoder.decodeQueueSize>10)
        await new Promise(r=>setTimeout(r,4));
}
// A source always presents one immutable-size canvas. Pinning a decoded frame
// here lets the decoder recycle VideoFrames without changing the paused view.
export class Media {
    constructor(slot){
        this.slot=slot;this.revision=0;this.n=0;this.loaded=false;
        this.buffer=document.createElement('canvas');
        this.context=this.buffer.getContext('2d',{alpha:false,willReadFrequently:true});
        this.mode='auto';this.fromVideo=false;
        this.video=document.createElement('video');
        this.video.muted=true;this.video.playsInline=true;this.video.preload='auto';
        this.video.disablePictureInPicture=true;this.video.className='reader';document.body.append(this.video);
    }
    get t(){return this.time(this.n)}
    time(n){return E.FrameTime(this.slot,n,this.fps||30)}
    frame(t){return E.FrameNumber(this.slot,t,this.fps||30,this.count||1)}
    get browserMode(){
        return !this.image && this.mode!=='software' && (this.mode==='browser'||(!this.index?.decoder&&this.mode!=='canvas')||
            (this.mode==='auto'&&mobile&&this.w*this.h>2_100_000&&this.video.readyState>=2));
    }
    get exact(){return this.image || (this.mode==='software'?!!this.index?.times:!!this.index?.decoder&&!this.browserMode)}
    get direct(){return this.fromVideo&&this.mode!=='canvas'&&(this.browserMode||mobile)}
    // Use the browser's composited video for large/unsupported files. Only
    // materialize a native-resolution copy for analysis or an export.
    get canvas(){
        if(this.fromVideo&&this.bufferDirty&&this.video.readyState>=2){
            this.context.drawImage(this.video,0,0,this.w,this.h);
            this.bufferDirty=false;
        }
        return this.buffer;
    }
    get ctx(){this.canvas;return this.context}
    get last(){return this.time(this.count-1)}
    get meta(){return {name:this.name,size:this.file?.size||0,w:this.w,h:this.h,duration:this.duration,fps:this.fps,count:this.count,last:this.last,timescale:this.index?.timescale,first:this.index?.first,demo:!!this.demo};}
    close(){
        this.revision++;this.loaded=false;
        this.index?.decoder?.clear();this.index=null;
        this.releaseSoftware();this.softwareOnly=false;
        E.IndexFrames(this.slot,[]);
        this.video.pause();this.video.removeAttribute('src');this.video.load();
        if(this.url)URL.revokeObjectURL(this.url);
        this.url=null;this.file=null;this.n=0;this.fromVideo=this.bufferDirty=false;
        this.buffer.width=this.buffer.height=0;
    }
    releaseSoftware(){
        this.soft?.close();this.soft=null;
    }
    async enableSoftware(initial=false){
        this.index?.decoder?.clear();
        if(!this.soft?.worker){
            this.soft=new SoftwareVideo();
            const info=await this.soft.open(this.file,mobile?1920:4096,!this.index?.times);
            if(initial){
                this.w=info.w;this.h=info.h;this.duration=info.duration;
                this.buffer.width=this.w;this.buffer.height=this.h;
                this.fps=info.rate;this.count=Math.max(1,Math.round(this.duration*this.fps));
            }else if(info.w!==this.w||info.h!==this.h){
                this.releaseSoftware();
                throw new Error('The software decoder reports different dimensions. Your original view has been kept.');
            }
            if(!this.index?.times&&info.times?.length>1){
                const fps=info.times.length/info.duration;
                this.fps=Number.isFinite(fps)&&fps>0?fps:info.rate;this.count=info.times.length;
                this.index={times:info.times,fps:this.fps,timescale:info.timescale,first:info.first,decoder:null,codec:'FFmpeg'};
                E.IndexFrames(this.slot,info.times);
            }
        }
        this.mode='software';this.loaded=true;
    }
    async open(file,demo=false){
        this.close();
        try{return await this.openBrowser(file,demo)}
        catch(err){
            if(this.image)throw err;
            console.info('Opening with local FFmpeg',err.message);
            this.softwareOnly=true;
            await this.enableSoftware(true);
            if(!await this.seek(0))throw new Error('Video opening interrupted.');
        }
    }
    async openBrowser(file,demo=false) {
        const token=this.revision;
        this.mode='auto';this.file=file; this.name=file.name;this.demo=demo;
        this.image=isImage(file);this.url=URL.createObjectURL(file);
        let element;
        if(this.image){
            element=new Image();
            element.src=this.url;await element.decode();
            if(token!==this.revision)return;
            this.w=element.naturalWidth;this.h=element.naturalHeight;
            this.duration=1;this.fps=1;this.count=1;
        } else {
            const v=this.video;
            v.src=this.url;v.load();
            // Some WebKit views defer loadeddata until a play gesture. Index
            // and decode independently so the first frame is still usable.
            let index=null;
            try{index=await indexMp4(file)}
            catch(e){console.info('Using browser seeking',e.message)}
            if(token!==this.revision){index?.decoder?.clear();return;}
            if(!index?.decoder||mobile&&index.w*index.h>2_100_000){
                try{await this.waitVideo()}catch(e){if(!index?.decoder)throw e}
            }
            if(token!==this.revision)return;
            if(!index?.decoder&&!Number.isFinite(v.duration)){
                // MediaRecorder WebM may have no duration until the final cue.
                const finish=waitEvent(v,'seeked',5000);
                v.currentTime=1e8;
                await finish;
                const back=waitEvent(v,'seeked',5000);v.currentTime=0;await back;
            }
            this.w=index?.decoder?index.w:v.videoWidth;
            this.h=index?.decoder?index.h:v.videoHeight;
            this.duration=index?.decoder?index.duration:v.duration;
            if(!this.w||!this.h||!(this.duration>0)||!Number.isFinite(this.duration))
                throw new Error('No playable video track. Try an H.264 MP4 or a browser-supported WebM.');
            this.index=index;
            this.fps=index?.fps||30;
            this.count=index?.times.length||Math.max(1,Math.round(this.duration*this.fps));
            element=index?.decoder?null:v;
        }
        E.IndexFrames(this.slot,this.index?.times||[]);
        this.buffer.width=this.w;this.buffer.height=this.h;
        if(this.image)this.context.drawImage(element,0,0,this.w,this.h);
        else if(element){this.fromVideo=true;this.bufferDirty=true;}
        this.loaded=true;
        if(this.index?.decoder)await this.seek(0);
    }
    async waitVideo(){
        const v=this.video;
        if(v.error)throw new Error(v.error.message||'Unsupported video format.');
        if(v.readyState<2)await waitEvent(v,'loadeddata',15000);
    }
    setFPS(value){
        if(this.index||this.image)return;
        this.fps=clamp(value,1,10000);this.count=Math.max(1,Math.round(this.duration*this.fps));
        this.n=clamp(this.n,0,this.count-1);
    }
    stop(){
        this.revision++;this.index?.decoder?.cancel();
        this.video.pause();cancelAnimationFrame(this.raf);
        if(this.callback!=null)this.video.cancelVideoFrameCallback?.(this.callback);
        this.callback=null;
    }
    async seek(frame){
        if(!this.loaded||this.image)return this.loaded;
        this.stop();
        const n=clamp(Math.round(frame),0,this.count-1),token=this.revision;
        if(this.mode==='software'){
            const target=this.time(n);
            const pixels=await this.soft.read(target,this.index?.times?.length ? .000002 : .48/this.fps);
            if(!pixels||token!==this.revision)return false;
            if(this.index?.times?.length && Math.abs(pixels.time-target)>Math.max(.00005,.01/this.fps))
                throw new Error('The decoder could not locate the requested frame. Try Browser video.');
            this.fromVideo=this.bufferDirty=false;
            this.soft.draw(pixels,this.context,this.w,this.h);
            this.n=n;return true;
        }
        if(this.index?.decoder&&!this.browserMode){
            try {
                const frame=await this.index.decoder.read(n);
                if(!frame||token!==this.revision)return false;
                this.fromVideo=this.bufferDirty=false;
                const ctx=this.context,{transform:[a,b,c,d]}=this.index;
                ctx.save();
                try{
                    ctx.setTransform(a,b,c,d,this.w/2,this.h/2);
                    const w=b?this.h:this.w,h=b?this.w:this.h;
                    ctx.drawImage(frame,-w/2,-h/2,w,h);
                }finally{ctx.restore()}
                this.n=n;
                return true;
            }catch(e){
                if(token!==this.revision)return false;
                this.index.decoder.clear();this.index.decoder=null;
                console.info('Switched to native video seeking',e.message);
            }
        }
        await this.waitVideo();
        if(token!==this.revision)return false;
        const v=this.video, t=Math.min(this.duration-.00001,Math.max(0,this.time(n)+Math.min(.0001,.1/this.fps)));
        if(v.seeking||Math.abs(v.currentTime-t)>.00001){
            const ready=waitEvent(v,'seeked',9000);v.currentTime=t;
            try{await ready;}catch(e){if(token===this.revision)throw e;return false;}
        }
        if(token!==this.revision)return false;
        this.fromVideo=this.bufferDirty=true;this.n=n;return true;
    }
    async play(rate,onFrame,onEnd){
        if(!this.loaded||this.image)return;
        this.stop();const token=this.revision,v=this.video;
        if(v.error)throw new Error('Native playback unavailable.');
        v.playbackRate=rate;
        if(Math.abs(v.currentTime-this.t)>.00005||v.ended||v.seeking){
            const ready=waitEvent(v,'seeked',9000);v.currentTime=this.t+.00001;await ready;
        }
        if(token!==this.revision)return;
        const next=()=>{
            if(token!==this.revision)return;
            if(v.requestVideoFrameCallback&&!mobile)this.callback=v.requestVideoFrameCallback(frame);
            else this.raf=requestAnimationFrame(frame);
        };
        let lastTime=-1;
        const frame=(_,metadata)=>{
            if(token!==this.revision)return;
            const t=metadata?.mediaTime??v.currentTime;
            if(t===lastTime){next();return;}
            lastTime=t;this.n=this.frame(t);
            if(v.readyState>=2)this.fromVideo=this.bufferDirty=true;
            onFrame(this.n);
            next();
        };
        v.onended=()=>{if(token===this.revision)onEnd()};
        try{next();await v.play();}
        catch(e){if(token===this.revision)throw e;}
    }
    destroy(){this.stop();this.close();this.video.remove();}
}
