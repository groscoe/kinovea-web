// SPDX-License-Identifier: GPL-2.0-only
import {E,uid,at,clamp,num,short,near,copy,download,suggestName,formatTime,pauseTick} from './core.js?v=24656aab6ee1';
import {$,$$,dialog,field,choice,checkbox,options,toast,esc,btn,icon,report} from './ui.js?v=24656aab6ee1';
import {angleSubjects,displayTime,positions,addSample,series,measure,title,factor,real,trackable,addKey} from './model.js?v=24656aab6ee1';
import {models} from './catalog.js?v=24656aab6ee1';
import {job,csv,tableRows} from './jobs.js?v=24656aab6ee1';
import {renderFrame,outputSize} from './render.js?v=24656aab6ee1';

function pointNames(s,derived=false) {
    const labels=models[s.type]?.names||({
        Angle:['Vertex O','Endpoint A','Endpoint B'],Line:['Start','End'],Circle:['Center','Edge'],
        Plane:['Top left','Top right','Bottom right','Bottom left']
    })[s.type]||[];
    const names=Array.from({length:s.p.length/2},(_,i)=>[i,labels[i]||'Point '+(i+1)]);
    if(derived&&models[s.type]?.weights.length)names.push([-1,'Center of mass']);
    return names;
}
const crop=(media,x,y,r)=>{
    const n=2*r+1;
    return new Uint8Array(media.ctx.getImageData(Math.round(x)-r,Math.round(y)-r,n,n).data.buffer);
};
export function followPatch(media,patch,center,radius,search){
    const region=crop(media,...center,radius+search);
    const [dx,dy,confidence]=E.Match(patch,region,radius,search);
    const p=[center[0]+dx,center[1]+dy];
    if(p[0]<0||p[0]>=media.w||p[1]<0||p[1]>=media.h)return {confidence:-1,p:center};
    return {confidence,p};
}
export async function tracking(a,d,s,point=0){
    if(d.media.image||!s||!trackable(s.type))return;
    const m=d.media,frame=m.n,[l,r]=d.range,anchors=pointNames(s);
    if(l===r){toast('Extend the working zone to track more frames.');return;}
    const content=`<p>${esc(s.name)} · Frame ${frame+1} of ${m.count}</p>`+
        (anchors.length>1?choice('point','Track',[[ -1,'All handles'],...anchors],point<anchors.length?point:0):'')+
        choice('direction','Direction',[[1,'Forward'],[-1,'Backward']],frame===r?-1:1)+
        field('count','Frames to analyze',frame===r?frame-l:r-frame,'number','required min="1" step="1"')+
        '<div class="form-grid">'+
        field('radius','Template radius (px)',Math.round(clamp(m.w/100,7,24)),'number','required min="3" max="64"')+
        field('search','Search radius (px)',Math.round(clamp(m.w/40,12,60)),'number','required min="3" max="128"')+'</div>'+
        field('confidence','Minimum match (%)',65,'number','required min="0" max="100"')+
        checkbox('adaptive','Update the template after each good match',false)+
        '<p class="help">Start on a distinct detail. If the match falls below the threshold, tracking stops at the last good frame. Drag the point to correct it and resume. Tracking replaces positions in the analyzed interval only.</p>';
    const q=await dialog('Track '+(s.type==='Track'?'path':'drawing'),content,{ok:'Start tracking',onOpen:el=>{
        const dir=$('[name=direction]',el);
        dir.onchange=()=>{$('[name=count]',el).value=+dir.value===1?r-frame:frame-l;};
    },validate:q=>+q.count>(+q.direction===1?r-frame:frame-l)?'This would go outside the working zone. Choose fewer frames or reverse direction.':''});
    if(!q)return;
    const indices=q.point==='-1'?anchors.map(([i])=>i):[Number(q.point||0)];
    const rad=+q.radius,search=+q.search,total=+q.count,dir=+q.direction;
    d.remember(); d.selected=s.id;
    const prior=copy(s);
    s.tracePoint=indices[0];
    let p=[...positions(s,d.t)],good=0,reason='',last=frame;
    if(!s.samples.length)addSample(s,s.t,s.p);
    addSample(s,d.t,p);
    const templates=indices.map(i=>crop(m,...at(p,i),rad));
    a.panel('tracks',true);d.refresh();
    await job(a,d,'Tracking',async task=>{
        task.update(0,total);
        for(let i=1;i<=total&&!task.stop;i++){
            const n=frame+i*dir;
            if(!await m.seek(n))break;
            const next=[...positions(prior,m.t)];
            let confidence=1;
            for(let k=0;k<indices.length;k++){
                const idx=indices[k];
                const result=followPatch(m,templates[k],at(p,idx),rad,search);
                confidence=Math.min(confidence,result.confidence);
                if(!idx&&indices.length===1&&['Circle','Spotlight'].includes(s.type)){
                    next.splice(0,next.length,...E.Translated(next,result.p,next.slice(0,2)));
                }else next.splice(2*idx,2,...result.p);
            }
            if(!(confidence>=+q.confidence/100)){
                reason='Low confidence at frame '+(n+1)+'. Correct the point and resume.';break;
            }
            p=next;last=n;good++;addSample(s,m.t,p);
            if(q.adaptive&&confidence>.75)indices.forEach((idx,k)=>{templates[k]=crop(m,...at(p,idx),rad)});
            task.update(i,total,Math.round(confidence*100)+'% match');
            if(i%2===0){d.paint();d.updatePosition(false);await pauseTick();}
        }
        await d.seek(last,true,true);
        if(task.stop)reason='Stopped by user.';
    });
    d.refresh();toast(good+' positions added. '+reason,5600);
}
export async function overview(a,d){
    const q=await dialog('Overview',choice('count','Number of images',[6,9,12,16,20,24],12)+
        '<p class="help">Create a contact sheet of the working zone. Select an image to move to that frame.</p>',{ok:'Create'});
    if(!q)return;
    const [l,r]=d.range,count=Math.min(+q.count,r-l+1),original=d.media.n,shots=[];
    const canvas=document.createElement('canvas'),size=outputSize(d.doc,400);
    const frames=E.SampleInterval(d.slot,d.media.fps,d.media.count,l,r,count);
    await job(a,d,'Overview',async task=>{
        try{
            for(let i=0;i<count&&!task.stop;i++){
                const n=frames[i];
                await d.media.seek(n);renderFrame(d,canvas,{size});
                shots.push({n,url:canvas.toDataURL('image/jpeg',.87),time:displayTime(d.doc,d.t)});
                task.update(i+1,count);
            }
        }finally{await d.seek(original,true,true)}
    });
    if(!shots.length)return;
    let target;
    await dialog('Overview',`<div class="overview">${shots.map(x=>`<button type="button" data-frame="${x.n}"><img src="${x.url}" alt="Frame ${x.n+1}"><span>${x.time}</span></button>`).join('')}</div>`,
        {wide:true,cancel:'',ok:'Close',onOpen:el=>$$('[data-frame]',el).forEach(b=>b.onclick=()=>{target=Number(b.dataset.frame);el.close()})});
    if(target!==undefined)await d.seek(target);
}

function plot(canvas,data,ix,iy,index,scatter){
    const width=1400,height=554;
    canvas.width=width;canvas.height=height;
    const c=canvas.getContext('2d');c.scale(2,2);
    const [l,t,w,h]=[72,20,604,208];
    const {stride,names,units}=data,rows=data.data;
    const values=col=>Array.from({length:rows.length/stride},(_,i)=>rows[i*stride+col]);
    const tx=values(0),xs=values(ix),ys=values(iy);
    const [n,mean,ymin,tmin,ymax,tmax]=E.Summary(tx,ys);
    const [nx,,xmin,,xmax]=E.Summary(tx,xs);
    c.fillStyle='#fff';c.fillRect(0,0,width,height);
    if(!n||!nx){c.fillStyle='#7b3030';c.fillText('Not enough valid samples for this plot.',l,t+20);return null;}
    const minY=ymin===ymax?ymin-1:ymin-.08*(ymax-ymin),maxY=ymin===ymax?ymax+1:ymax+.08*(ymax-ymin);
    const x=v=>l+w*(v-xmin)/(xmax-xmin||1),y=v=>t+h-h*(v-minY)/(maxY-minY);
    c.font='11px system-ui';c.textBaseline='middle';
    for(let i=0;i<=5;i++){
        const a=l+i*w/5,b=t+i*h/5;
        c.strokeStyle='#e0e7ea';c.lineWidth=1;c.beginPath();
        c.moveTo(l,b);c.lineTo(l+w,b);c.moveTo(a,t);c.lineTo(a,t+h);c.stroke();
        c.fillStyle='#495f6b';c.textAlign='right';c.fillText(short(maxY-i*(maxY-minY)/5,3),l-8,b);
        c.textAlign='center';c.fillText(short(xmin+i*(xmax-xmin)/5,3),a,t+h+13);
    }
    c.fillStyle='#203743';c.font='600 12px system-ui';c.textAlign='left';
    c.fillText(names[iy]+' ('+units[iy]+')',l,9);c.textAlign='center';c.fillText(names[ix]+' ('+units[ix]+')',l+w/2,t+h+34);
    c.beginPath();c.lineWidth=1.85;c.strokeStyle='#0e7c80';c.fillStyle='#137c87';
    for(let i=0;i<xs.length;i++){
        if(!Number.isFinite(ys[i]+xs[i]))continue;
        if(scatter){c.moveTo(x(xs[i])+2,y(ys[i]));c.arc(x(xs[i]),y(ys[i]),2,0,Math.PI*2);}
        else c.lineTo(x(xs[i]),y(ys[i]));
    }
    if(scatter)c.fill();else c.stroke();
    if(index>=0&&Number.isFinite(xs[index]+ys[index])){
        const a=x(xs[index]),b=y(ys[index]);
        c.strokeStyle='#d87f33';c.lineWidth=1;c.beginPath();c.moveTo(a,t);c.lineTo(a,t+h);c.stroke();
        c.fillStyle='#c94a20';c.beginPath();c.arc(a,b,4,0,Math.PI*2);c.fill();
    }
    return {n,mean,min:ymin,max:ymax,tmin,tmax,tx,xs,ys,x,y};
}
function graphTimes(s,other){
    const first=s.samples.map(q=>q.t);
    if(!other)return first;
    return Array.from(E.CommonTimes(first,other.samples.map(q=>q.t)));
}
export function graphTable(d,kind,s,point,filter,other,times=graphTimes(s,other)){
    if(kind==='angle-angle'){
        // Resample each drawing at the same video timestamps. Table times
        // are in real seconds, while chart navigation needs video seconds.
        const pair=shape=>series(d.doc,{...shape,samples:times.map(t=>({t,p:positions(shape,t)}))},0,true,filter).data;
        const out={names:['Time',s.name,other.name],units:['s','°','°'],stride:3,data:[],times};
        if(s.id===other.id&&s.joint===other.joint)out.error='Choose two different angles.';
        else if(times.length<2)out.error='The angles need at least two overlapping positions.';
        if(out.error)return out;
        const first=pair(s),second=pair(other);
        for(let i=0;i<first.length;i+=4)out.data.push(first[i],first[i+1],second[i+1]);
        return out;
    }
    return {...series(d.doc,s,point,kind==='angular',filter),times};
}
export async function chart(a,d,kind){
    const isAngular=kind==='angular'||kind==='angle-angle';
    const choices=d.doc.shapes.filter(s=>s.samples.length>=2).flatMap(s=>
        !isAngular?[s]:angleSubjects(s));
    if(!choices.length||(kind==='angle-angle'&&choices.length<2)){
        toast(kind==='angle-angle'?'Track two angles first.':isAngular?'Track an angle or add two timed positions to it.':'Right-click a point and choose Track path first.',6000);return;
    }
    const selected=Math.max(0,choices.findIndex(s=>s.id===d.selected));
    const names=choices.map((s,i)=>[i,(i+1)+'. '+s.name]);
    let target;
    const content=`<div class="form-grid">
        ${choice('target','Drawing',names,selected)}
        ${kind==='angle-angle'?choice('other','Second angle',names,selected===0?1:0):isAngular?'':choice('point','Point',pointNames(choices[selected],true),0)}
        ${['scatter','angle-angle'].includes(kind)?'':choice('component','Quantity',[],'')}
    </div>
    <div class="graph-options">${checkbox('smooth','Butterworth smoothing',false)}
       <button type="button" class="download-series">${icon('table')} Export CSV</button></div>
    <canvas class="graph" aria-label="Kinematics plot. Choose a sample to go to its frame."></canvas>
    <div class="graph-readout"></div>
    <div class="graph-summary"></div>
    <p class="help graph-help">Select a point in the plot to move the playhead. Smoothing needs at least 11 regularly spaced samples.</p>`;
    await dialog(({'linear':'Linear kinematics','angular':'Angular kinematics','scatter':'Scatter diagram','angle-angle':'Angle-angle diagram'})[kind],content,
        {wide:true,ok:'Close',cancel:'',onOpen:el=>{
            const pick=k=>$('[name="'+k+'"]',el);
            const canvas=$('.graph',el),info=$('.graph-readout',el);
            let table,col,ix,plotInfo,current=-1,subject;
            const draw=()=>{
                plotInfo=plot(canvas,table,ix,col,current,kind==='scatter');
                $('.download-series',el).disabled=!plotInfo;
                if(!plotInfo){info.textContent=table.error||'Insufficient samples.';$('.graph-summary',el).textContent='';return;}
                const {mean,min,max,tmin,tmax,n,ys,tx}=plotInfo;
                const unit=table.units[col];
                $('.graph-summary',el).innerHTML=`<span>Minimum <b>${short(min,3)} ${unit}</b> at ${short(tmin,3)} s</span>
                <span>Mean <b>${short(mean,3)} ${unit}</b></span>
                <span>Maximum <b>${short(max,3)} ${unit}</b> at ${short(tmax,3)} s</span>`;
                info.textContent=current<0?n+' samples':short(tx[current],4)+' s   ·   '+table.names[col]+'   '+short(ys[current],4)+' '+unit;
            };
            const rebuild=event=>{
                subject=choices[+pick('target').value];
                if(event?.target===pick('target')&&pick('point'))pick('point').innerHTML=options(pointNames(subject,true),0);
                const point=Number(pick('point')?.value||0);
                const second=choices[+pick('other')?.value];
                const times=graphTimes(subject,second);
                const smooth=pick('smooth');
                smooth.disabled=times.length<11||!E.Uniform(times);
                if(smooth.disabled)smooth.checked=false;
                table=graphTable(d,kind,subject,point,smooth.checked,second,times);
                if(pick('component')){
                    const sel=pick('component');if(!sel.options.length)sel.innerHTML=options(table.names.slice(1).map((n,i)=>[i+1,n]),isAngular?1:8);
                    col=+sel.value;ix=0;
                }else{col=2;ix=1;}
                current=table.times.findIndex(t=>near(t,d.t,.00001));draw();
            };
            $('form',el).onchange=rebuild;
            const nearest=e=>{
                if(!plotInfo)return -1;
                const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*700/r.width,y=(e.clientY-r.top)*277/r.height;
                let best=Infinity,i=-1;
                for(let j=0;j<plotInfo.xs.length;j++){
                    const dx=plotInfo.x(plotInfo.xs[j])-x,dy=ix?plotInfo.y(plotInfo.ys[j])-y:0;
                    if(dx*dx+dy*dy<best){i=j;best=dx*dx+dy*dy;}
                }
                return i;
            };
            canvas.onpointermove=e=>{const n=nearest(e);if(n>=0&&n!==current){current=n;draw()}};
            canvas.onclick=e=>{const n=nearest(e);if(n>=0){target=table.times[n];el.close()}};
            $('.download-series',el).onclick=()=>download(suggestName(d.media.name)+'-'+kind+'.csv',csv(tableRows(table)),'text/csv;charset=utf-8');
            rebuild();
        }});
    if(target!=null)await d.seek(d.media.frame(target));
}
