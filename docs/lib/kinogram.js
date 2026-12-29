// SPDX-License-Identifier: GPL-2.0-only
// Kinograms summarize a sequence of poses in one image. Preview tiles keep
// reduced frames only. Re-decode each frame for export at the chosen size.
import {E,clamp,download,pauseTick,suggestName} from './core.js?v=d650e525c07c';
import {dialog,choice,checkbox,field,$,$$,icon,toast} from './ui.js?v=d650e525c07c';
import {displayTime} from './model.js?v=d650e525c07c';
import {renderFrame,getPNG,outputSize} from './render.js?v=d650e525c07c';
import {job} from './jobs.js?v=d650e525c07c';

const optionsFor=(q,size)=>({size,timecode:false,hidden:!q.draw,handles:false});
const image=()=>document.createElement('canvas');
const bounded=(key,label,value,min,max)=>field(key,label,value,'number',`required min="${min}" max="${max}" step="1"`);
function tile(ctx,source,d,entry,q,x,y,w,h){
    const crop=E.CropArea([source.width,source.height],q.width/100,q.height/100,...entry.center);
    ctx.drawImage(source,...crop,x,y,w,h);
    if(q.label==='off')return;
    const label=q.label==='frame'?'#'+(entry.n+1):displayTime(d.doc,d.media.time(entry.n));
    const size=Math.max(8,Math.min(24,w/12,h/7));
    ctx.font=`600 ${size}px system-ui,sans-serif`;
    ctx.fillStyle='#071923dc';ctx.fillRect(x+4,y+h-size*1.7-4,ctx.measureText(label).width+size,size*1.7);
    ctx.fillStyle='#fff';ctx.textAlign='left';ctx.direction='ltr';ctx.textBaseline='middle';
    ctx.fillText(label,x+4+size/2,y+h-size*.85-4);
}
function geometry(d,q,entries,limit){
    const [w,h]=outputSize(d.doc);
    const cols=Math.min(entries.length,+q.columns),rows=Math.ceil(entries.length/cols);
    const width=w*q.width/100,height=h*q.height/100;
    const gap=q.border?2:0;
    const scale=Math.min(1,(limit-(cols-1)*gap)/(cols*width),(limit-(rows-1)*gap)/(rows*height));
    const tw=Math.max(2,Math.floor(width*scale)),th=Math.max(2,Math.floor(height*scale));
    return {tw,th,cols,rows,gap,w:cols*tw+(cols-1)*gap,h:rows*th+(rows-1)*gap};
}
async function renderTiles(a,d,entries,q,preview){
    const original=d.media.n,frame=image(),out=image();
    const limit=+q.limit,g=geometry(d,q,entries,limit);
    if(!preview){
        out.width=g.w;out.height=g.h;
    }
    const ctx=out.getContext('2d',{alpha:false});
    if(!ctx)throw new Error('Choose a smaller kinogram size.');
    ctx.fillStyle='#202a32';ctx.fillRect(0,0,out.width,out.height);
    const target=preview?480:Math.min(4096,Math.ceil(Math.max(100*g.tw/q.width,100*g.th/q.height)));
    const size=outputSize(d.doc,target);
    return job(a,d,preview?'Preparing kinogram':'Saving kinogram',async task=>{
        try{
            for(let i=0;i<entries.length;i++){
                if(task.stop)return false;
                const item=entries[i];
                if(!await d.media.seek(item.n))throw new Error('Could not read frame '+(item.n+1)+'.');
                if(preview)item.preview=renderFrame(d,image(),optionsFor(q,size));
                else{
                    renderFrame(d,frame,optionsFor(q,size));
                    const col=q.reverse?g.cols-1-i%g.cols:i%g.cols;
                    tile(ctx,frame,d,item,q,col*(g.tw+g.gap),Math.floor(i/g.cols)*(g.th+g.gap),g.tw,g.th);
                }
                task.update(i+1,entries.length);await pauseTick();
            }
            if(task.stop)return false;
            if(!preview)download(suggestName(d.media.name)+'-kinogram.png',await getPNG(out));
            return true;
        }finally{
            frame.width=frame.height=out.width=out.height=0;
            await d.seek(original,true,true);
        }
    });
}
function reposition(item,delta,q){
    const [x,y]=[q.width/200,q.height/200];
    item.center=[clamp(item.center[0]+delta[0],x,1-x),clamp(item.center[1]+delta[1],y,1-y)];
}
async function editTiles(d,entries,q){
    const {cols,tw,th,w,h}=geometry(d,q,entries,+q.limit),[l,r]=d.range;
    const template=`<div class="kino-controls">
        <button type="button" class="earlier" title="Earlier frame">${icon('chevron-left')}</button>
        <output class="frame-label"></output>
        <button type="button" class="later" title="Later frame">${icon('chevron-right')}</button>
        <button type="button" class="reset-cell">Reset tile</button>
        <button type="button" class="fill-crops">Interpolate crops</button>
    </div><div class="kino-grid" style="--columns:${cols};--fit:${(w/h)*54}dvh;direction:${q.reverse?'rtl':'ltr'}">
    ${entries.map((_,i)=>`<button type="button" data-tile="${i}"><canvas></canvas></button>`).join('')}</div>
    <p class="help">Select a tile and use the arrows to change its frame. Drag inside a cropped tile to move the image. Interpolate crops follows the motion from the first to the last crop. The PNG will be ${w} × ${h} px.</p>`;
    let selected=0,pending,drag;
    const result=await dialog('Kinogram',template,{wide:true,ok:'Save PNG',validate:()=>pending?'Finish loading the selected frame first.':'',onOpen:el=>{
        const buttons=$$('[data-tile]',el),prev=$('.earlier',el),next=$('.later',el),reset=$('.reset-cell',el);
        const update=i=>{
            const entry=entries[i],b=buttons[i],c=$('canvas',b);
            const ratio=Math.min(1,480/Math.max(tw,th));
            c.width=Math.max(1,Math.round(tw*ratio));c.height=Math.max(1,Math.round(th*ratio));
            tile(c.getContext('2d'),entry.preview,d,entry,q,0,0,c.width,c.height);
            b.setAttribute('aria-label','Tile '+(i+1)+', frame '+(entry.n+1));
        };
        const select=i=>{
            selected=i;
            buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
            const n=entries[i].n;
            $('.frame-label',el).textContent='Frame '+(n+1);
            prev.disabled=!!pending||n<=l;next.disabled=!!pending||n>=r;
            reset.disabled=!!pending;$('footer .primary',el).disabled=!!pending;
        };
        async function replace(index,n){
            const orig=d.media.n;
            try{
                if(!await d.media.seek(n))throw new Error('Frame unavailable.');
                const entry=entries[index];
                renderFrame(d,entry.preview,optionsFor(q,outputSize(d.doc,480)));
                entry.n=n;update(index);
            }finally{await d.seek(orig,true,true)}
        }
        const change=n=>{
            if(pending)return;
            pending=replace(selected,clamp(n,l,r)).catch(e=>{
                const p=$('.dialog-error',el);p.textContent=e.message;p.hidden=false;
            }).finally(()=>{pending=null;select(selected)});
            select(selected);
        };
        prev.onclick=()=>change(entries[selected].n-1);
        next.onclick=()=>change(entries[selected].n+1);
        reset.onclick=()=>{const item=entries[selected];item.center=[.5,.5];change(item.initial)};
        $('.fill-crops',el).onclick=()=>{
            for(let i=1;i<entries.length-1;i++){
                entries[i].center=Array.from(E.Interpolate(entries[0].center,entries.at(-1).center,0,entries.length-1,i));update(i);
            }
        };
        const cropped=q.width<100||q.height<100;
        $('.fill-crops',el).disabled=!cropped||entries.length<3;
        buttons.forEach((b,i)=>{
            update(i);
            b.onclick=()=>select(i);
            b.onpointerdown=e=>{
                if(!e.isPrimary)return;
                select(i);
                if(!cropped)return;
                b.setPointerCapture(e.pointerId);
                drag={x:e.clientX,y:e.clientY,center:[...entries[i].center],i,id:e.pointerId};
            };
            b.onpointermove=e=>{
                if(drag?.id!==e.pointerId||drag.i!==i)return;
                entries[i].center=[...drag.center];
                reposition(entries[i],[(drag.x-e.clientX)*q.width/(100*b.clientWidth),(drag.y-e.clientY)*q.height/(100*b.clientHeight)],q);
                update(i);
            };
            b.onpointerup=b.onpointercancel=()=>{drag=null};
            if(cropped)b.classList.add('cropped');
        });
        select(0);
    }});
    if(pending)await pending;
    return result;
}
export async function kinogram(a,d){
    const [l,r]=d.range;
    if(r<=l){toast('Select at least two frames in the working zone.');return}
    const keys=[...new Set(d.doc.keys.map(k=>d.media.frame(k.t)).filter(n=>n>=l&&n<=r))];
    const ret=await dialog('Create a kinogram',
        choice('source','Frames',[['zone','Working zone'],['keys','Key images ('+keys.length+')']],'zone')+
        '<div class="form-grid">'+bounded('count','Images',Math.min(9,r-l+1),2,36)+bounded('columns','Columns',3,1,12)+'</div>'+
        '<h3>Crop each image</h3><div class="form-grid">'+bounded('width','Width (%)',100,10,100)+bounded('height','Height (%)',100,10,100)+'</div>'+
        choice('label','Labels',[['time','Time'],['frame','Frame number'],['off','None']],'time')+
        choice('limit','Longest side',[1280,1920,2560,3840],2560)+
        '<div class="form-grid">'+checkbox('draw','Drawings',true)+checkbox('border','Borders',true)+checkbox('reverse','Right to left',false)+'</div>'+
        '<p class="help">Combine a series of frames in one picture. Use smaller crops to follow a subject from one tile to the next.</p>',{
            ok:'Preview',onOpen:el=>{
                const source=$('[name=source]',el);
                source.onchange=()=>{$('[name=count]',el).disabled=source.value==='keys'};
            },validate:v=>v.source==='keys'&&(keys.length<2||keys.length>36)?'Choose a zone with 2 to 36 key images.':''
        });
    if(!ret)return;
    const chosen=ret.source==='keys'?keys:Array.from(E.SampleInterval(d.slot,d.media.fps,d.media.count,l,r,Math.min(+ret.count,r-l+1)));
    const entries=chosen.map(n=>({n,initial:n,center:[.5,.5]}));
    try{
        if(!await renderTiles(a,d,entries,ret,true))return;
        if(await editTiles(d,entries,ret))await renderTiles(a,d,entries,ret,false);
    }finally{
        for(const entry of entries)if(entry.preview)entry.preview.width=entry.preview.height=0;
    }
}
