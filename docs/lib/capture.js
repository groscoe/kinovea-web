// SPDX-License-Identifier: GPL-2.0-only
import {dialog,toast,icon,$,$$,esc,options,report} from './ui.js?v=d650e525c07c';
import {formatTime,download} from './core.js?v=d650e525c07c';
import {getPNG} from './render.js?v=d650e525c07c';
import {mimeForRecorder} from './video-export.js?v=d650e525c07c';

// Request a camera only after the user explicitly starts the preview. Release
// every track on close, device switch, and failed initialization.
export async function camera(a,d){
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera access requires a supported browser on HTTPS or localhost.');
    let stream,recorder,interval,result,preview,info,live=true,job=0,chunks=[],start=0,seconds=0,button,snapshot,device,freeze,delay,el,rate;
    const type=mimeForRecorder();
    const dispose=()=>{
        job++;if(recorder?.state==='recording'){recorder.onstop=null;recorder.stop();}
        stream?.getTracks().forEach(t=>t.stop());stream=null;clearInterval(interval);
        if(preview)preview.srcObject=null;
    };
    const stopRecord=()=>{
        if(recorder?.state==='recording'){button.disabled=true;recorder.stop();clearInterval(interval);}
    };
    const connect=async()=>{
        dispose();
        const id=job;
        info.textContent='Waiting for camera permission…';button.disabled=snapshot.disabled=true;
        try{
            const candidate=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1920},height:{ideal:1080},
                frameRate:{ideal:+rate.value},...(device.value?{deviceId:{exact:device.value}}:{})},audio:false});
            if(id!==job||!live){candidate.getTracks().forEach(t=>t.stop());return;}
            stream=candidate;preview.srcObject=stream;await preview.play();
            const track=stream.getVideoTracks()[0],settings=track.getSettings();
            const list=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput');
            if(!live||id!==job)return;
            device.innerHTML=options(list.map((x,i)=>[x.deviceId,x.label||'Camera '+(i+1)]),settings.deviceId);
            device.disabled=false;freeze.disabled=false;button.disabled=!type;snapshot.disabled=false;
            info.textContent=preview.videoWidth+' × '+preview.videoHeight+' px  ·  '+(settings.frameRate?.toFixed(1)||'—')+' fps';
            track.onended=()=>{button.disabled=snapshot.disabled=true;info.textContent='Camera disconnected.'};
        }catch(e){if(live&&id===job)info.textContent='Camera unavailable. '+e.message;}
    };
    function createFile(blob){
        const ext=blob.type.includes('mp4')?'mp4':blob.type.includes('image')?'png':'webm';
        return new File([blob],'Capture-'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+ext,{type:blob.type});
    }
    async function snap(){
        if(!preview.videoWidth)return;
        const c=document.createElement('canvas');c.width=preview.videoWidth;c.height=preview.videoHeight;
        c.getContext('2d').drawImage(preview,0,0);const file=createFile(await getPNG(c));
        if(recorder?.state==='recording')download(file.name,file);
        else {result=file;el.close();}
    }
    function record(){
        if(button.disabled||!stream)return;
        if(recorder?.state==='recording'){stopRecord();return;}
        try{
            chunks=[];recorder=new MediaRecorder(stream,{mimeType:type});
            recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
            recorder.onerror=()=>{info.textContent='Recording failed. Try a lower frame rate.';button.disabled=false;};
            recorder.onstop=()=>{if(!live||!chunks.length)return;result=createFile(new Blob(chunks,{type:recorder.mimeType}));el.close()};
            recorder.start(500);start=performance.now();
            button.textContent='Stop recording';device.disabled=rate.disabled=freeze.disabled=true;
            interval=setInterval(()=>{
                seconds=(performance.now()-start)/1000;
                info.textContent='Recording   '+formatTime(seconds);
                if(+delay.value>0&&seconds>=+delay.value)stopRecord();
            },80);
        }catch(e){info.textContent=e.message;}
    }
    await dialog('Capture screen',`<video id="camera-preview" muted playsinline></video>
        <div class="form-grid">
          <label>Camera<select name="device" disabled><option value="">Default camera</option></select></label>
          <label>Requested fps<select name="fps">${options([24,30,60,120,240],60)}</select></label>
          <label>Stop after (s) <input name="limit" type="number" step="1" min="0" value="0" title="0 records until stopped"></label>
        </div>
        <div class="button-row capture-actions"><button type="button" class="primary start-camera">Start preview</button>
        <button type="button" class="freeze" disabled>Pause</button><button type="button" class="record" disabled>Record</button>
        <button type="button" class="snapshot" disabled>Snapshot</button></div>
        <p class="capture-info">Preview uses only the camera. No microphone or upload. Recordings open in the playback screen and are saved locally.</p>`,{
        ok:'Close',cancel:'',wide:true,onOpen:x=>{
            el=x;preview=$('#camera-preview',el);info=$('.capture-info',el);device=$('[name=device]',el);
            button=$('.record',el);snapshot=$('.snapshot',el);freeze=$('.freeze',el);rate=$('[name=fps]',el);delay=$('[name=limit]',el);
            $('.start-camera',el).onclick=()=>{if(recorder?.state!=='recording')connect()};
            button.onclick=record;snapshot.onclick=()=>snap().catch(report);
            freeze.onclick=()=>{if(preview.paused){preview.play();freeze.textContent='Pause'}else{preview.pause();freeze.textContent='Resume'}};
            device.onchange=connect;rate.onchange=()=>{if(stream)connect()};
            el.addEventListener('keydown',e=>{
                if(e.ctrlKey&&e.key==='Enter'){e.preventDefault();record();}
                else if(e.shiftKey&&e.key==='Enter'){e.preventDefault();snap().catch(report);}
                else if(e.key===' '&&!freeze.disabled&&!e.target.matches('button,input,select')){e.preventDefault();freeze.click()}
            });
        },validate:()=>{if(recorder?.state==='recording'){stopRecord();return 'Finishing recording…';}}
    });
    live=false;dispose();
    if(result){download(result.name,result);await a.load(d,result)}
}
