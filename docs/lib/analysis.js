// SPDX-License-Identifier: GPL-2.0-only
import {E,at,short,near,download,suggestName} from './core.js?v=070341bac533';
import {$,$$,dialog,choice,checkbox,options,toast,icon} from './ui.js?v=070341bac533';
import {angleSubjects,displayTime,positions,series,real,pointNames} from './model.js?v=070341bac533';
import {job,csv,tableRows} from './jobs.js?v=070341bac533';
import {renderFrame,outputSize} from './render.js?v=070341bac533';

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
        ${kind==='angle-angle'?choice('other','Second angle',names,selected===0?1:0):isAngular?'':choice('point','Point',pointNames(choices[selected],true),choices[selected].tracePoint??0)}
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
                if(event?.target===pick('target')&&pick('point'))pick('point').innerHTML=options(pointNames(subject,true),subject.tracePoint??0);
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
