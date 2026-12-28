// SPDX-License-Identifier: GPL-2.0-only
// All decoding runs off the UI thread. This worker owns one file and is
// terminated on close, freeing the full decoder, frame cache and Wasm heap.
import createReader from './ffmpeg.js?v=38022ab4d8ca';
let engine,metadata;
const errors=['','Invalid video size.','Insufficient memory.','Unsupported container or damaged video.',
    'Unsupported video codec.','Unsupported frame size.','The clip has no valid timeline.'];
async function open({file,limit,index}){
    const locateFile=name=>new URL(name+new URL(import.meta.url).search,import.meta.url).href;
    engine=await createReader({source:file,locateFile,reader:new FileReaderSync(),printErr:msg=>console.info('Local decoder',msg)});
    const rc=engine._open_video(file.size,limit,index?1:0);
    if(rc<0)throw new Error(errors[-rc]||'Could not open this video.');
    const [width,height,outWidth,outHeight,rotation,rate,duration,count,secondsPerTick,first]=
        Array.from({length:10},(_,i)=>engine._video_info(i));
    const from=engine._video_times()>>>3;
    const times=count?Array.from(engine.HEAPF64.subarray(from,from+count)):null;
    const swap=rotation%180!==0;
    metadata={w:swap?height:width,h:swap?width:height,outWidth,outHeight,rotation,rate,duration,times,
        timescale:1/secondsPerTick,first};
    return metadata;
}
function read({target,tolerance}){
    const {outWidth:w,outHeight:h,rotation}=metadata;
    const rc=engine._read_video(target,tolerance);
    if(rc<0)throw new Error(rc===-2?'Requested frame is past the end of the video.':'Software decoding failed at '+target.toFixed(3)+' s.');
    const from=engine._video_rgba(),pixels=engine.HEAPU8.slice(from,from+w*h*4).buffer;
    return {pixels,w,h,rotation,time:engine._video_info(10)};
}
self.onmessage=async ({data})=>{
    const {id}=data;
    try{
        const result=data.file?await open(data):read(data);
        self.postMessage({id,result},result.pixels?[result.pixels]:[]);
    }catch(e){self.postMessage({id,error:e.message||String(e)})}
};

