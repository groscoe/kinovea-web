// SPDX-License-Identifier: GPL-2.0-only
// Rendering uses CSS pixels. Matrix inversion maps interactions back to the
// original footage, even when the image is rotated, mirrored, or letterboxed.
import {E,at,points,clamp,num,short,formatTime} from './core.js?v=d650e525c07c';
import {models} from './catalog.js?v=d650e525c07c';
import {measure,opacity,matrix,positions,quads,isModel,angleTools,real,modelCenter,cameraOffset} from './model.js?v=d650e525c07c';

export function viewport(w,h,d,zoom=1,dx=0,dy=0,t=0){
    const {w:iw,h:ih}=d.video,{rotation,mirror,aspect}=d.view;
    const rotated=rotation%180!==0,fw=aspect?ih*aspect:iw;
    const scale=Math.min(w/(rotated?ih:fw),h/(rotated?fw:ih))*zoom;
    const [offsetX,offsetY]=d.stabilization?cameraOffset(d,t):[0,0];
    const transform=new DOMMatrix().translate(w/2+dx,h/2+dy).rotate(rotation)
        .scale((mirror?-1:1)*scale*fw/iw,scale).translate(-iw/2+offsetX,-ih/2+offsetY);
    const inverse=transform.inverse();
    const map=(m,x,y)=>[m.a*x+m.c*y+m.e,m.b*x+m.d*y+m.f];
    return {w,h,scale,transform,
        view:(x,y)=>map(transform,x,y),source:(x,y)=>map(inverse,x,y),
        project:p=>points(p).flatMap(([x,y])=>map(transform,x,y))};
}
export function setup(canvas,w,h,ratio=1){
    const W=Math.max(1,Math.round(w*ratio)),H=Math.max(1,Math.round(h*ratio));
    if(canvas.width!==W)canvas.width=W;if(canvas.height!==H)canvas.height=H;
    const ctx=canvas.getContext('2d');
    ctx.setTransform(ratio,0,0,ratio,0,0);
    return ctx;
}
// Render unannotated media for the tracking preview and touch magnifier.
// The inverse transform lets a tap in the crop pick a source pixel.
export function pointPreview(canvas,d,[x,y],span,box=0){
    const c=canvas.getContext('2d'),side=canvas.width,scale=side/span;
    const {rotation,mirror}=d.doc.view;
    const tr=new DOMMatrix().translate(side/2,side/2).rotate(rotation).scale(mirror?-scale:scale,scale)
        .translate(-Math.round(x)-.5,-Math.round(y)-.5);
    c.fillStyle='#222b31';c.fillRect(0,0,side,side);
    c.save();c.setTransform(tr);c.drawImage(d.media.canvas,0,0);c.restore();
    c.save();c.translate(side/2,side/2);
    for(const [width,color] of [[6,'#0a162b'],[3,'#62f5dc']]){
        c.strokeStyle=color;c.lineWidth=width;
        if(box){const w=box*scale;c.strokeRect(-w/2,-w/2,w,w);}
        c.beginPath();c.moveTo(-14,0);c.lineTo(14,0);c.moveTo(0,-14);c.lineTo(0,14);c.stroke();
    }
    c.restore();
    return tr;
}
export function showPointLoupe(d){
    const loupe=d.q('.track-loupe'),drag=d.drag,s=drag?.shape||d.draft;
    const active=drag?.precise&&s&&(s.type==='Track'||s.type==='CrossMark'||
        (drag.moved&&drag.hit?.part==='point'&&s.samples.length));
    if(!active){if(!loupe.hidden)loupe.hidden=true;return;}
    const xy=at(positions(s,d.t),drag.hit?.index||0);
    loupe.hidden=false;
    loupe.classList.toggle('on-right',d.view.view(...xy)[0]<d.view.w/2);
    pointPreview(loupe,d,xy,clamp(36/d.view.scale,9,220));
}
const dist=(a,b)=>E.Distance(...a,...b);
function path(c,p,close=false){
    c.beginPath(); c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);
    if(close)c.closePath();
}
function disk(c,x,y,r,fill,border='',width=1.5){
    if(!Number.isFinite(x+y+r)||r<0)return;
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);
    if(fill){c.fillStyle=fill;c.fill()}
    if(border){c.strokeStyle=border;c.lineWidth=width;c.stroke()}
}
function stroke(c,p,color,width,closed=false){
    path(c,p,closed);c.lineWidth=width;c.strokeStyle=color;c.stroke();
}
function drawText(c,text,anchor,col,size,view,box=true,offset=[0,0]){
    if(!text)return null;
    c.save(); c.shadowColor='transparent';
    c.font=`600 ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const lines=String(text).split('\n').slice(0,20),lineHeight=size*1.24;
    const width=Math.max(...lines.map(s=>c.measureText(s).width))+14;
    const height=lines.length*lineHeight+7;
    let x=anchor[0]-width/2+offset[0]*view.scale,y=anchor[1]-height/2+offset[1]*view.scale;
    if(x<-width||x>view.w||y<-height||y>view.h){c.restore();return null;}
    x=clamp(x,1,view.w-width-1);y=clamp(y,1,view.h-height-1);
    c.textBaseline='middle';c.textAlign='left';
    if(box){
        c.fillStyle='rgba(11,23,30,.9)';c.beginPath();c.roundRect(x,y,width,height,4);c.fill();
    }
    c.fillStyle=col;c.lineWidth=3;c.strokeStyle='rgba(0,0,0,.6)';
    for(let i=0;i<lines.length;i++){
        const top=y+4+(i+.5)*lineHeight;
        if(!box)c.strokeText(lines[i],x+7,top);
        c.fillText(lines[i],x+7,top);
    }
    c.restore();return [x,y,width,height];
}
function angleArc(c,p,col,width,wide=false){
    const [ox,oy,ax,ay,bx,by]=p;
    let angle=E.Angle(p,1)*Math.PI/180;
    if(!Number.isFinite(angle))return [ox+25,oy+15];
    if(wide)angle-=Math.sign(angle)*Math.PI*2;
    const start=Math.atan2(ay-oy,ax-ox),mid=start+angle/2;
    const length=Math.min(dist([ox,oy],[ax,ay]),dist([ox,oy],[bx,by]));
    const r=Math.min(Math.max(8,.33*length),48);
    c.save();
    c.beginPath();c.moveTo(ox,oy);c.arc(ox,oy,r,start,start+angle,angle<0);c.closePath();
    c.fillStyle=col;c.globalAlpha*=.18;c.fill();c.restore();
    c.beginPath();c.arc(ox,oy,r,start,start+angle,angle<0);
    c.strokeStyle=col;c.lineWidth=Math.max(1,width*.8);c.stroke();
    return [ox+(r+32)*Math.cos(mid),oy+(r+24)*Math.sin(mid)];
}
function image(c,src,v,d){
    c.save();
    const {a,b,c:cc,d:dd,e,f}=v.transform;
    c.transform(a,b,cc,dd,e,f);
    const style=d.view;
    if(style.brightness!==100||style.contrast!==100||style.grayscale||style.saturation!==100)
        c.filter=`brightness(${style.brightness}%) contrast(${style.contrast}%) saturate(${style.grayscale?0:style.saturation}%)`;
    c.drawImage(src,0,0,d.video.w,d.video.h);c.restore();
}
function drawAxes(c,d,v){
    const m=matrix(d,false),inv=E.Inverse(m),[x,y]=E.Project([0,0],inv);
    if(!Number.isFinite(x+y))return;
    const o=v.view(x,y);
    const q=E.Project([1,0,0,1],inv);
    c.save();
    const {grid,graduations}=d.axes||{};
    if(grid||graduations){
        const spacing=E.TickSpacing(m,[x,y],58/v.scale);
        const steps=clamp(Math.ceil((v.w+v.h+Math.abs(o[0])+Math.abs(o[1]))/58),3,120);
        for(let axis=0;axis<2;axis++){
            const ticks=v.project(E.AxisTicks(m,spacing,steps,axis===1));
            let last;
            for(let j=0;j<ticks.length;j+=4){
                const [a,b,u,w]=ticks.slice(j,j+4),px=dist([a,b],[u,w]),n=j/4-steps;
                if(!n||!Number.isFinite(px)||px<.01||px>1e7)continue;
                const dx=(u-a)/px,dy=(w-b)/px;
                if(grid){
                    const r=2*(Math.max(v.w,v.h)+Math.abs(a)+Math.abs(b));
                    c.setLineDash([3,5]);stroke(c,[a-r*dx,b-r*dy,a+r*dx,b+r*dy],'#e6f3fc61',1);
                }
                if(!graduations||a<0||b<0||a>v.w||b>v.h||last&&dist(last,[a,b])<39)continue;
                last=[a,b];c.setLineDash([]);
                stroke(c,[a-5*dx,b-5*dy,a+5*dx,b+5*dy],'#fff',1.25);
                const value=n*spacing+(d.cal.offset?.[axis]||0);
                drawText(c,short(value,6),[a-dx*16,b-dy*16],'#fff',10,v,false);
            }
        }
    }
    c.setLineDash([7,4]);
    for(let i=0;i<2;i++){
        const a=v.view(...at(q,i)); const r=dist(o,a);
        if(!Number.isFinite(r)||r<=.0001)continue;
        const t=o.map((x,j)=>(a[j]-x)/r);
        const L=Math.max(v.w,v.h)*3;
        const color=i?'#43dfae':'#ff7e62';
        stroke(c,[o[0]-L*t[0],o[1]-L*t[1],o[0]+L*t[0],o[1]+L*t[1]],color,1.5);
        drawText(c,i?'Y':'X',[o[0]+t[0]*70+8,o[1]+t[1]*70-12],color,11,v);
    }
    disk(c,...o,4,'white','#122e34');c.restore();
}
function arrow(c,p,col,width){
    const [x,y]=p.slice(-2),[a,b]=p.slice(-4,-2),t=Math.atan2(y-b,x-a),r=10+2*width;
    path(c,[x,y,x-r*Math.cos(t-.38),y-r*Math.sin(t-.38),x-r*.7*Math.cos(t),y-r*.7*Math.sin(t),x-r*Math.cos(t+.38),y-r*Math.sin(t+.38)],true);
    c.fillStyle=col;c.fill();
}
function wavy(p){
    const out=[p[0],p[1]];
    for(let i=2;i<p.length;i+=2){
        const x=p[i-2],y=p[i-1],dx=p[i]-x,dy=p[i+1]-y;
        const len=dist([x,y],[p[i],p[i+1]]);
        for(let j=1;j<len;j+=2){
            const a=3*Math.sin(j*.45);
            out.push(x+(dy*a+dx*j)/len,y+(dy*j-dx*a)/len);
        }
        out.push(p[i],p[i+1]);
    }
    return out;
}
function drawOne(c,d,s,t,v,m,src,alpha,selected,hover,pixelScale,showHandles){
    const kind=s.type, color=s.color, raw=positions(s,t),p=v.project(raw);
    const [x,y,a,b]=p, reach=p.length>=4?dist([x,y],[a,b]):0;
    const w=s.width*pixelScale,fs=(s.fontSize||15)*pixelScale;
    const hit={id:s.id,p,paths:[],closed:false,type:kind};
    let labelAt=[x+34,y-20],show=s.show;
    c.save();c.globalAlpha=alpha;c.lineWidth=w;c.strokeStyle=color;c.lineCap='round';c.lineJoin='round';
    c.shadowColor='#091c32a1';c.shadowBlur=2.4;c.shadowOffsetY=1;
    if(s.dashed||kind.includes('Dash')) c.setLineDash([w*3.5,w*2.4]);
    if((s.trail??kind==='Track')&&s.samples.length){
        const through=s.fullTrail?s.samples:s.samples.filter(a=>a.t<=t+.00001);
        const trail=through.flatMap(a=>v.view(...at(a.p,s.tracePoint||0)));
        if(trail.length>=4){
            stroke(c,trail,color,w);hit.paths.push(trail);
            const every=Math.max(1,Math.round(d.video.fps/10));
            for(let i=0;i<trail.length;i+=every*2)disk(c,trail[i],trail[i+1],2.5,color,'white',1);
        }
    }
    if(isModel(kind)){
        const model=models[kind];
        hit.handles=model.handles;hit.segmentHandles=model.segmentHandles;
        hit.polygons=model.polygons.map(indices=>indices.flatMap(i=>at(p,i)));
        for(const [i,j,co,style,end,start,width] of model.segments){
            const path=[...at(p,i),...at(p,j)];
            if(path.length!==4)continue;
            c.setLineDash(s.dashed||style==='Dash'?[w*3,w*2]:[]);
            const lineColor=s.uniform?color:co||color;
            stroke(c,path,lineColor,w*width/2);hit.paths.push(path);
            if(end)arrow(c,path,lineColor,w);
            if(start)arrow(c,[...at(p,j),...at(p,i)],lineColor,w);
        }
        c.setLineDash([]);
        for(const [indices,co,width] of model.paths){
            const curve=Array.from(E.CardinalPath(indices.flatMap(i=>at(p,i)),12));
            stroke(c,curve,s.uniform?color:co||color,w*width/2);hit.paths.push(curve);
        }
        hit.circles=model.circles.map(([i,r,co,width],n)=>{
            const center=at(p,i);
            const radius=v.scale*(s.radii?.[n]??r*Math.min(d.video.w/800,d.video.h/600));
            disk(c,...center,radius,'',s.uniform?color:co||color,w*width/2);
            return {center,radius,handle:model.circleHandles.includes(n)};
        });
        for(const [i,j,k,,co,mode] of model.angles){
            if(!show)continue;
            const q=[...at(p,i),...at(p,j),...at(p,k)];
            if(q.length!==6)continue;
            const xy=angleArc(c,q,s.uniform?color:co||color,w);
            const value=E.Angle(E.Project([...at(raw,i),...at(raw,j),...at(raw,k)],m),angleTools.includes(kind)?s.mode:mode);
            drawText(c,num(value,s.digits)+'°',xy,'#fff',Math.max(10,fs*.78),v);
        }
        for(const i of model.handles)disk(c,...at(p,i),3.5,s.uniform?color:model.handleColors[i]||color,'#fff',1);
        if(model.weights.length&&s.center){
            const rawCenter=modelCenter(s,raw,m);
            if(rawCenter.length){
                const [cx,cy]=v.view(...rawCenter);
                disk(c,cx,cy,7,'#fff','#182733',1.5);disk(c,cx,cy,4,'#008e7b');
                labelAt=[cx,cy-22];
            }
        }
        if(model.distance.length){const [i,j]=model.distance[0];labelAt=[(p[2*i]+p[2*j])/2,(p[2*i+1]+p[2*j+1])/2-20]}
        show=show&&(model.distance.length>0||s.center&&model.weights.length>0);
    } else if(kind==='TimeSegment'){
        const [cx,cy]=E.Interpolate([x,y],[a,b],0,1,s.fraction??.5);
        stroke(c,p,color,w);hit.paths.push(p);hit.p=[...p,cx,cy];
        disk(c,x,y,4,color);disk(c,a,b,4,color);disk(c,cx,cy,6,'#fff',color,2.5);
        labelAt=[cx,cy-21*pixelScale];
    } else if(angleTools.includes(kind)){
        const arms=[a,b,x,y,p[4],p[5]];
        stroke(c,arms,color,w);hit.paths.push(arms);
        labelAt=angleArc(c,p,color,w,s.mode===3);
        for(const xy of points(p))disk(c,...xy,Math.max(3,w*1.45),color,'#182733',1);
    } else if(['Track','CrossMark'].includes(kind)){
        const r=9*pixelScale;
        if(kind==='Track')disk(c,x,y,r,'',color,w);
        stroke(c,[x-r,y,x+r,y],color,w);stroke(c,[x,y-r,x,y+r],color,w);
        labelAt=[x+30,y-24];
    } else if(['Circle','Spotlight','Magnifier'].includes(kind)){
        hit.radius=reach;
        if(kind==='Spotlight'){
            c.beginPath();c.rect(0,0,v.w,v.h);c.arc(x,y,reach,0,Math.PI*2,true);c.fillStyle='rgba(0,0,0,.57)';c.fill('evenodd');
        } else if(kind==='Magnifier'){
            c.save();c.beginPath();c.arc(x,y,reach,0,2*Math.PI);c.clip();
            c.translate(x,y);c.scale(s.power||2,s.power||2);c.translate(-x,-y);
            image(c,src,v,d);c.restore();
        }
        disk(c,x,y,reach,s.filled?color+'44':'',color,w);
        if(kind==='Circle')disk(c,x,y,2.5,color);
        labelAt=[x,y-reach-16];
    } else if(kind==='Curve'||kind==='ArrowCurve'){
        c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(a,b,p[4],p[5]);c.stroke();
        hit.paths.push(Array.from(E.Curve(p,28)));
        if(kind==='ArrowCurve')arrow(c,p,color,w);
        labelAt=[a,b-18*pixelScale];
    } else if(kind==='NumberSequence'){
        disk(c,x,y,fs*.88,color,'#ffffff',1.5);c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';c.font='bold '+fs+'px sans-serif';c.fillText(s.text,x,y);
        show=false;
    } else if(kind==='Sticker'){
        c.font=(fs*2.5)+'px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText(s.text,x,y);hit.radius=fs*1.25;show=false;
    } else if(p.length===2){
        labelAt=[x,y];
    } else {
        hit.closed=quads.includes(kind)||kind==='Polygon';
        const coords=kind.includes('Squiggly')?wavy(p):p;
        path(c,coords,hit.closed);
        if(hit.closed&&s.filled){c.fillStyle=color+'44';c.fill()}
        c.stroke();hit.paths.push(coords);
        if(kind==='Plane'||kind==='Grid'){
            const paths=v.project(E.Grid(raw,s.cols||5,s.rows||5)); c.shadowColor='transparent';
            for(let i=0;i<paths.length;i+=4)stroke(c,paths.slice(i,i+4),color,Math.max(.7,w*.55));
        }
        if(kind.startsWith('Arrow'))arrow(c,p,color,w);
        if(kind==='Line'||kind==='Calibration')for(const z of points(p))disk(c,...z,Math.max(w,3),color);
        labelAt=hit.closed?[(x+p[4])/2,(y+p[5])/2]:[(x+p.at(-2))/2,(y+p.at(-1))/2-16*pixelScale];
    }
    c.setLineDash([]);c.shadowColor='transparent';
    if(show){
        const text=measure(s,raw,d,t,m);
        if(text)hit.label=drawText(c,text,labelAt,s.type==='Angle'?'#ffe591':s.text&&s.type==='Label'?s.color:'#fff',fs,v,s.background!==false,s.offset);
    }
    if(showHandles&&(selected||hover)&&!s.locked){
        const all=points(hit.p),active=selected;
        for(let i=0;i<all.length;i++){
            if(hit.handles&&!hit.handles.includes(i))continue;
            if(kind==='Pencil'&&i!==0&&i!==all.length-1)continue;
            const [x,y]=all[i];
            disk(c,x,y,active?5:3.5,'#fff','#183749',1.8);
            if(active)disk(c,x,y,2,color);
        }
    }
    c.restore();return hit;
}
export function paint(c,d,src,t,v,opts={}){
    const {w,h}=v;
    if(opts.direct)c.clearRect(0,0,w,h);
    else{
        if(!opts.transparent){c.fillStyle=opts.paper||'#222b31';c.fillRect(0,0,w,h);}
        image(c,src,v,d);
    }
    const hits=[];
    if(!opts.hidden){
        const m=matrix(d);
        if(d.coordinates)drawAxes(c,d,v);
        for(const s of [...d.shapes,...(opts.draft?[opts.draft]:[])]){
            if(s.id===d.stabilization)continue;
            let alpha=opacity(s,t,d);
            if(alpha<=.0001)continue;
            hits.push(drawOne(c,d,s,t,v,m,src,alpha,s.id===opts.selected,s.id===opts.hover,opts.pixelScale||1,opts.handles!==false));
        }
    }
    if(opts.timecode)drawText(c,formatTime(real(d,t)),[w-77,h-23],'#fff',16,v);
    if(opts.overlay)opts.overlay(c,v);
    return hits;
}
export function hitTest(hits,x,y,r=9,prefer=null){
    let best=null;
    for(const hit of [...hits].reverse()){
        const p=hit.p;
        for(let i=0;i<p.length;i+=2){
            if(hit.handles&&!hit.handles.includes(i/2))continue;
            const d=E.Distance(x,y,p[i],p[i+1]);
            if(d>r || (hit.type==='Pencil'&&i!==0&&i!==p.length-2))continue;
            const score=d+(hit.id===prefer?-2:0);
            if(!best||score<best.score)best={id:hit.id,part:'point',index:i/2,score};
        }
    }
    if(best)return best;
    for(const item of [...hits].reverse()){
        const {id,p,label,paths,closed,radius}=item;
        if(label){
            const [l,t,w,h]=label;
            if(x>=l-3&&x<=l+w+3&&y>=t-3&&y<=t+h+3)
                return {id,part:p.length>2?'label':'body',index:0};
        }
        if(radius!=null){
            const delta=E.Distance(x,y,p[0],p[1]);
            if(Math.abs(delta-radius)<r)return {id,part:p.length>2?'rim':'body',index:1};
            if(delta<radius)return {id,part:'body',index:0};
        }
        for(const [index,circle] of (item.circles||[]).entries()){
            const delta=E.Distance(x,y,...circle.center);
            if(circle.handle&&Math.abs(delta-circle.radius)<r*.7)return {id,part:'model-circle',index};
            if(delta<circle.radius+r*.35)return {id,part:'body',index:0};
        }
        for(const key of Object.keys(item.segmentHandles||{})){
            if(paths[key]&&E.Near(x,y,paths[key],false)<r*.82)return {id,part:'segment',index:+key};
        }
        if(paths.some(path=>E.Near(x,y,path,closed)<r*.82))return {id,part:'body',index:0};
        for(const poly of closed?[p]:item.polygons||[]){
            const region=new Path2D();
            const pts=points(poly);region.moveTo(...pts[0]);for(const xy of pts.slice(1))region.lineTo(...xy);region.closePath();
            if(hitCanvas.isPointInPath(region,x,y))return {id,part:'body',index:0};
        }
    }
    return null;
}
const hitCanvas=document.createElement('canvas').getContext('2d');
export function outputSize(d,limit=Infinity){
    let w=d.view.aspect?d.video.h*d.view.aspect:d.video.w,h=d.video.h;
    if(d.view.rotation%180)[w,h]=[h,w];
    const scale=Math.min(1,limit/Math.max(w,h));
    return [w,h].map(n=>Math.max(2,Math.round(n*scale/2)*2));
}
export function renderFrame(deck,canvas,options={}){
    const {doc,media}=deck;
    const [w,h]=options.size||outputSize(doc);
    const c=setup(canvas,w,h);
    paint(c,doc,media.canvas,media.t,viewport(w,h,doc,1,0,0,media.t),{
        handles:false,pixelScale:Math.max(.8,h/560),hidden:deck.hideDrawings,...options});
    return canvas;
}
export function getPNG(canvas){return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Cannot export image')),'image/png'))}

