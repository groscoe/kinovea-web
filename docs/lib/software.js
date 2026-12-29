// SPDX-License-Identifier: GPL-2.0-only
export class SoftwareVideo {
    constructor(){
        this.worker=new Worker(new URL('../decoder/worker.js?v=070341bac533',import.meta.url),{type:'module'});
        this.worker.onmessage=({data})=>{
            if(data.error)this.finish(null,new Error(data.error));
            else this.finish(data.result);
        };
        this.worker.onerror=e=>{e.preventDefault();this.close(new Error(e.message||'Software decoder unavailable. Reload and try again.'))};
        this.scratch=document.createElement('canvas');
        this.sequence=0;
    }
    start(message){
        this.busy=message;
        this.worker.postMessage({...message.input,id:++this.sequence});
        this.timeout=setTimeout(()=>this.close(new Error('Software decoding timed out. Try a shorter clip or another mode.')),45000);
    }
    finish(result,error){
        clearTimeout(this.timeout);
        const item=this.busy;this.busy=null;
        if(error)item?.reject(error);else item?.resolve(result);
        if(this.next&&this.worker){
            const pending=this.next;this.next=null;this.start(pending);
        }
    }
    request(input){
        return new Promise((resolve,reject)=>{
            if(!this.worker)return reject(new Error('Software decoder closed.'));
            const message={resolve,reject,input};
            if(this.busy){
                // During scrubbing, keep one pending request for the last
                // playhead position instead of decoding every intermediate one.
                this.next?.resolve(null);this.next=message;
            }else this.start(message);
        });
    }
    async open(file,limit,index){
        this.info=await this.request({file,limit,index});
        if(!this.info)throw new Error('Video opening interrupted.');
        return this.info;
    }
    read(target,tolerance){return this.request({target,tolerance})}
    draw(frame,ctx,w,h){
        const {pixels,w:width,h:height,rotation}=frame;
        const data=new ImageData(new Uint8ClampedArray(pixels),width,height);
        if(!rotation&&width===w&&height===h){ctx.putImageData(data,0,0);return}
        const c=this.scratch;
        if(c.width!==width)c.width=width;if(c.height!==height)c.height=height;
        c.getContext('2d',{alpha:false}).putImageData(data,0,0);
        ctx.save();ctx.translate(w/2,h/2);ctx.rotate(rotation*Math.PI/180);
        const x=rotation%180?h:w,y=rotation%180?w:h;
        ctx.drawImage(c,-x/2,-y/2,x,y);ctx.restore();
    }
    close(error){
        this.worker?.terminate();this.worker=null;this.scratch.width=this.scratch.height=0;
        this.next?.resolve(null);this.next=null;this.finish(null,error);
    }
}
