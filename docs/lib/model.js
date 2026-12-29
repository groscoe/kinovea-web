// SPDX-License-Identifier: GPL-2.0-only
import {standard,models,toolbar} from './catalog.js?v=d650e525c07c';
import {E,clamp,uid,near,at,points,num,formatTime} from './core.js?v=d650e525c07c';
import {cycle} from './demo.js?v=d650e525c07c';

export const titles={
    pointer:'Move / select',key:'Add key image',notes:'Show key images',Label:'Text',NumberSequence:'Number sequence',
    HumanModel:'Human model', HumanModel2:'Human model with angles', CSVL:'Central sacral vertical line',Genu:'Genu flexum',
    Bikefit:'Bike fit',Profile:'Squat profile',Canis:'Dog',Equus:'Horse',OpenPoseBody25:'Body 25',BodyWithFeet:'Body with feet',
    Plane:'Perspective grid',Grid:'Grid',ChronoMulti:'Stopwatch',Counter:'Counter',Clock:'Clock',AngleToHorizontal:'Angle to horizontal',
    AngleToVertical:'Angle to vertical',HorizontalDistance:'Horizontal distance',TimeSegment:'Time segment',CrossMark:'Cross marker',
    ArrowDash:'Dashed arrow',ArrowCurve:'Curved arrow',ArrowSquiggly:'Squiggly arrow',ArrowPolyline:'Polyline arrow',
    ArrowPolylineDash:'Dashed polyline arrow',ArrowPolylineSquiggly:'Squiggly polyline arrow',Polygon:'Polygon',Track:'Track path',
    Magnifier:'Magnifier',Calibration:'Calibrate a line',Origin:'Coordinate system',Interval:'Time interval',
    Cadence:'Cadence',Sticker:'Sticker',Circle:'Circle',Polyline:'Polyline',Rectangle:'Rectangle'
};
export function pointNames(s,derived=false) {
    const labels=models[s.type]?.names||({
        Angle:['Vertex O','Endpoint A','Endpoint B'],Line:['Start','End'],Circle:['Center','Edge'],
        Plane:['Top left','Top right','Bottom right','Bottom left']
    })[s.type]||[];
    const names=Array.from({length:s.p.length/2},(_,i)=>[i,labels[i]||'Point '+(i+1)]);
    if(derived&&models[s.type]?.weights.length)names.push([-1,'Center of mass']);
    return names;
}
export const title=t=>titles[t]||t;
export const groups=toolbar.map(group=>group.slice());
groups.find(g=>g[0]==='Line').push('Polygon');
groups.find(g=>g[0]==='ChronoMulti').push('Cadence');
groups.find(g=>g[0]==='HumanModel').push('Posture','BodyWithFeet','OpenPoseBody25');
export const angleTools=['Angle','AngleToHorizontal','AngleToVertical','Goniometer'];
export const multis=['Polyline','Polygon','ArrowPolyline','ArrowPolylineDash','ArrowPolylineSquiggly'];
export const quads=['Plane','Grid','Rectangle'];
export const lines=['Line','Arrow','ArrowDash','ArrowSquiggly','TimeSegment','HorizontalDistance','Calibration'];
export const counters=['Clock','Counter','ChronoMulti','Cadence'];
export const toolTypes=new Set([...groups.flat(),'Track','Calibration','Origin','Magnifier']);
export const isModel=t=>Object.hasOwn(models,t);
export const keeps=t=>!!standard[t]?.keep||t==='NumberSequence';
export const trackable=t=>angleTools.includes(t)||isModel(t)||lines.includes(t)||quads.includes(t)||['Track','CrossMark','Label','Circle','Spotlight'].includes(t);
export const shapeColor=t=>standard[t]?.color||({Track:'#7c3aed',Label:'#7036b2',Pencil:'#df2727',CrossMark:'#cd3029',Plane:'#19bdbe',Grid:'#19bdbe',Calibration:'#fe8e26',Clock:'#fff4ca'})[t]||'#ef6223';
export const units=['mm','cm','m','in','ft','yd','%'];
export function fresh(meta) {
    return {version:1,title:'',stabilization:null,video:{...meta},capture:meta.fps,zero:0,zone:[0,meta.duration],locked:false,
        sync:0, keys:[],shapes:[],cal:{kind:'pixels',unit:'px',origin:[0,meta.h],offset:[0,0],turn:0},coordinates:false,
        axes:{grid:false,graduations:false,id:uid(),t:0},
        view:{mirror:false,rotation:0,contrast:100,brightness:100,grayscale:false,aspect:0,saturation:100},
        data:{},defaults:{fade:20,opaque:1,scope:'fade',digits:1}, imported:null};
}
export function sampleAnalysis(meta) {
    const d=fresh(meta);
    const samples=Array.from({length:300},(_,i)=>({t:i/60,p:[...cycle[i%60]]}));
    const knee={...make('Angle',cycle[0],0,d),name:'Knee angle',color:'#ffdf56',width:3,scope:'all',samples};
    d.shapes.push(knee);
    for(const [i,label] of [[0,'Power stroke'],[9,'Bottom of stroke'],[24,'Recovery'],[39,'Top of stroke']])
        d.keys.push({id:uid(),t:i/60,title:label,comment:i===0?'Synthetic reference clip. The three markers show the hip, knee and ankle.':''});
    return d;
}
export const factor=d=>d.capture/d.video.fps;
export const real=(d,t)=>E.Seconds(t,d.zero,factor(d));
export function displayTime(d,t,mode='clock'){
    return formatTime(real(d,t),mode,d.capture);
}
export const lineTurn=(p,axis)=>E.LineTurn(p,axis==='LineHorizontal'?1:axis==='LineVertical'?2:0);
export const originOf=c=>c.kind==='plane'&&!c.customOrigin?at(c.p,3):c.origin;
export function baseMatrix(c){
    if(c.kind==='plane')return E.Plane(c.p,c.width,c.height);
    if(c.kind==='line')return E.Scale(c.p,c.length,c.p[0],c.p[1],c.axis?lineTurn(c.p,c.axis):c.turn||0);
    return E.Scale([0,0,1,0],1,0,0,0);
}
export function matrix(d,offset=true){
    const c=d.cal;
    return E.Rebase(baseMatrix(c),originOf(c),offset&&c.offset?c.offset:[0,0]);
}
export function keyAt(d,t){return d.keys.find(x=>near(x.t,t,.42/d.video.fps))}
export function addKey(d,t,text=''){
    let key=keyAt(d,t);
    if(!key){
        key={id:uid(),t,title:text||displayTime(d,t),comment:''};
        d.keys.push(key);d.keys.sort((a,b)=>a.t-b.t);
    }
    return key;
}
export function make(type,p,t,d,extra={}) {
    const def=d.defaults;
    return {id:uid(),type,p:[...p],t,name:title(type),color:shapeColor(type),width:2,show:true,
        digits:def.digits,mode:angleTools.includes(type)?models[type]?.angles[0]?.[5]||0:0,
        opacity:1,text:'',offset:[0,0],samples:[],fraction:.5,
        fade:def.fade,opaque:def.opaque,scope:counters.includes(type)||type==='Track'||type==='NumberSequence'?'all':def.scope,
        filled:false,locked:false,events:[],...extra};
}
export function positions(s,t) {
    const samples=s.samples;
    if(!samples?.length)return s.p;
    const i=sampleIndex(samples,t);
    if(!i)return samples[0].p;
    if(i===samples.length)return samples[i-1].p;
    const a=samples[i-1],b=samples[i];
    if(near(t,b.t))return b.p;
    if(near(t,a.t))return a.p;
    return Array.from(E.Interpolate(a.p,b.p,a.t,b.t,t));
}
function sampleIndex(arr,t){
    let lo=0,hi=arr.length;
    while(lo<hi){const m=(lo+hi)>>1; if(arr[m].t<t)lo=m+1;else hi=m;}
    return lo;
}
export function addSample(s,t,p,tolerance=.00001){
    const a=s.samples;
    const i=sampleIndex(a,t-tolerance);
    const next={t,p:[...p]};
    if(a[i]&&near(a[i].t,t,tolerance))a[i]=next;else a.splice(i,0,next);
    if(near(t,s.t,tolerance))s.p=[...p];
}
export function moveShape(s,t,p){
    if(s.samples.length) addSample(s,t,p);
    else s.p=[...p];
}
export function opacity(s,t,d){
    if(s.hidden)return 0;
    if(s.scope==='all')return s.opacity;
    if(s.scope==='zone')return t>=s.start-.00001&&t<=s.end+.00001?s.opacity:0;
    if(s.scope==='key')return near(t,s.t,.42/d.video.fps)?s.opacity:0;
    return s.opacity*E.Fading(t,s.samples[0]?.t??s.t,s.samples.at(-1)?.t??s.t,d.video.fps,s.opaque,s.fade);
}
export function newPoints(type,[x,y],size,video={}) {
    if(type==='Angle')return [x,y,x+size,y,x,y-size];
    if(quads.includes(type))return [x,y,x+size*2,y,x+size*2,y+size,x,y+size];
    if(type==='Curve'||type==='ArrowCurve')return [x,y,x+size*.75,y-size*.5,x+size*1.5,y];
    if(type==='Circle'||type==='Spotlight'||type==='Magnifier')return [x,y,x+size,y];
    if(lines.includes(type)&&!isModel(type))return [x,y,x+size*1.5,y];
    if(isModel(type)){
        return Array.from(E.ModelPlacement(models[type].p,x,y,size*4,video.w||0,video.h||0));
    }
    return [x,y];
}
export function dragPoints(type,base,end){
    const [x,y]=base,[a,b]=end;
    if(quads.includes(type))return [x,y,a,y,a,b,x,b];
    if(type==='Angle')return [x,y,a,b,x,y-E.Distance(x,y,a,b)];
    if(type==='Curve'||type==='ArrowCurve')return [x,y,(x+a)/2+(b-y)*.25,(y+b)/2-(a-x)*.25,a,b];
    return [x,y,a,b];
}
export function setModelRadii(s,size){
    const model=models[s.type];
    if(!model?.circles.length)return;
    const scale=E.ModelRatio(model.p,size);
    s.radii=model.circles.map(([,r])=>scale*r);
}
export function editPoint(s,p,i,q,constrain=false,d=null){
    if(isModel(s.type)){
        const rules=models[s.type].rules[i]||[];
        return Array.from(E.MoveJoint(p,i,...q,constrain,!!s.lockLengths,rules,d?matrix(d):[1,0,0,0,1,0,0,0,1]));
    }
    const a=[...p],k=i*2;
    if(constrain && i && a.length>=4)q=Array.from(E.Snap(a[0],a[1],...q,45));
    if(s.type==='Rectangle'||s.type==='Grid'){
        const v=i*2,nb=((i+1)%4)*2,prev=((i+3)%4)*2;
        a[(i%2?nb:prev)]=q[0];a[(i%2?prev:nb)+1]=q[1];
    }
    a[k]=q[0];a[k+1]=q[1];
    return a;
}
export function stopwatch(s,t,d){return E.Elapsed(s.events,t,factor(d))}
export function anglePoints(s,p){
    const angle=models[s.type]?.angles[s.joint||0];
    return angle?angle.slice(0,3).flatMap(i=>at(p,i)):p;
}
export function modelCenter(s,p,m){
    const weights=models[s.type]?.weights;
    if(!weights?.length||p.length!==weights.length*2)return [];
    return Array.from(E.WeightedCenter(p,weights,m));
}
export function cameraOffset(d,t){
    const anchor=d.shapes.find(s=>s.id===d.stabilization);
    if(!anchor?.samples.length)return [0,0];
    return E.Translated([0,0],anchor.samples[0].p,positions(anchor,t));
}
export function angleSubjects(s){
    if(angleTools.includes(s.type))return [s];
    return (models[s.type]?.angles||[]).map((angle,joint)=>({
        ...s,joint,mode:angle[5],name:s.name+' · '+(angle[3]||'Angle '+(joint+1))
    }));
}
export function angleValue(s,p,m){
    return E.Angle(E.Project(anglePoints(s,p),m),s.mode);
}
export function measure(s,p,d,t,m=matrix(d)){
    const kind=s.type;
    const u=d.cal.unit;
    const fmt=(v,unit=u)=>num(v,s.digits)+(unit?' '+unit:'');
    if(kind==='Clock')return formatTime(E.Seconds(t,s.clockOrigin??d.zero,factor(d)));
    if(kind==='ChronoMulti')return formatTime(stopwatch(s,t,d));
    if(kind==='Counter')return String(s.events.filter(v=>v<=t+.00001).length);
    if(kind==='Cadence')return num(E.Cadence(s.events.filter(v=>v<=t+.00001),factor(d)),1)+' /min';
    if(['Label','NumberSequence','Sticker'].includes(kind))return s.text;
    if(angleTools.includes(kind))return num(angleValue(s,p,m),s.digits)+'°';
    if(['Track','CrossMark'].includes(kind)){
        const [x,y]=E.Project(p.slice(0,2),m);
        return '('+num(x,s.digits)+', '+num(y,s.digits)+') '+u;
    }
    if(kind==='TimeSegment'){
        const time=E.Between(s.t,s.next??s.t+1/d.video.fps,s.fraction??.5,d.zero,factor(d));
        return num(time,Math.min(7,Math.max(4,Math.ceil(Math.log10(d.capture))+2)))+' s';
    }
    if(models[kind]?.weights?.length&&s.center){
        const xy=E.Project(modelCenter(s,p,m),m);
        return xy.length?'Center of mass · ('+num(xy[0],s.digits)+', '+num(xy[1],s.digits)+') '+u:'';
    }
    if(models[kind]?.distance?.length){
        const [i,j]=models[kind].distance[0];
        return fmt(E.Path(E.Project([...at(p,i),...at(p,j)],m))[0]);
    }
    if(kind==='Calibration')return fmt(E.Path(p)[0],'px');
    if(p.length<4)return '';
    const q=E.Project(['Curve','ArrowCurve'].includes(kind)?E.Curve(p,64):p,m),path=E.Path(q);
    if(kind==='Circle')return s.mode===1?fmt(path[6]):s.mode===2?fmt(path[7],u+'²'):s.mode===3?fmt(path[8]):'r '+fmt(path[0]);
    if(kind==='Rectangle'||kind==='Polygon'||kind==='Plane'||kind==='Grid')
        return s.mode===1?fmt(path[4]):s.mode===2?fmt(E.Path(q.slice(0,4))[0])+' × '+fmt(E.Path(q.slice(2,6))[0]):fmt(path[1],u+'²');
    if(kind==='HorizontalDistance')return fmt(Math.abs(path[2]));
    if(kind==='Line'||kind==='Curve'||kind==='Polyline'||kind==='Pencil'||kind.startsWith('Arrow')){
        if(s.mode===1)return fmt(path[2]);if(s.mode===2)return fmt(path[3]);
        if(s.mode===3)return num(path[5],s.digits)+'°';
        if(s.mode===4)return fmt(E.Slope(q),'%');
        return fmt(path[0]);
    }
    return '';
}
export function modes(s){
    const t=s.type;
    if(angleTools.includes(t))return ['Angle','Signed angle','Supplementary','Reflex','Signed clockwise','Counterclockwise 0–360°'];
    if(['Rectangle','Polygon','Plane','Grid'].includes(t))return ['Area','Perimeter','Width × height'];
    if(t==='Circle')return ['Radius','Diameter','Area','Circumference'];
    if(['Line','Curve','Polyline','Pencil'].includes(t)||t.startsWith('Arrow'))return ['Length','Horizontal','Vertical','Orientation','Slope'];
    return [];
}
export function series(d,s,point=0,angular=false,smooth=false) {
    const m=matrix(d),sam=s.samples;
    if(angular){
        const times=sam.map(a=>a.t),angles=sam.map(a=>angleValue(s,a.p,m));
        return {names:['Time','Angle','Angular velocity','Angular acceleration'],units:['s','°','°/s','°/s²'],stride:4,
            data:E.Angular(times,angles,d.zero,factor(d),smooth)};
    }
    const u=d.cal.unit,v=u+'/s',a=u+'/s²';
    const triples=sam.flatMap(a=>[a.t,...(point===-1?modelCenter(s,a.p,m):at(a.p,point))]);
    return {names:['Time','X','Y','Displacement X','Displacement Y','Distance','Velocity X','Velocity Y','Speed','Acceleration X','Acceleration Y','Acceleration'],
        units:['s',u,u,u,u,u,v,v,v,a,a,a],stride:12,
        data:E.Trajectory(triples,m,d.zero,factor(d),smooth)};
}
// Resolve the end of a time segment from this clip's presentation table,
// including after a native import or moving its key image.
export function timingFor(shapes,media){
    for(const s of shapes)if(s.type==='TimeSegment'){
        const next=media.frame(s.t)+1;
        s.next=next<media.count?media.time(next):s.t+1/media.fps;
    }
}
export function bounds(d,media){
    return [media.frame(d.zone[0]),media.frame(d.zone[1])];
}
export function defaultShow(t){return !['Pencil','Rectangle','CrossMark','Grid','Plane','Spotlight','Curve','Magnifier'].includes(t)&&!t.startsWith('Arrow')}
export function updateCal(d,s){
    if(d.cal.id!==s.id)return;
    const prior={...d.cal};
    d.cal.p=[...s.p];
    if(d.cal.kind==='line'&&d.cal.axis&&d.cal.axis!=='ImageAxes'){
        d.cal.turn=lineTurn(s.p,d.cal.axis);
    }
    if(d.cal.anchorOrigin)d.cal.origin=s.p.slice(0,2);
    if(d.cal.kind==='plane'&&!d.cal.customOrigin)d.cal.origin=at(s.p,3);
    const m=matrix(d);
    if(m.length!==9 || m.some(n=>!Number.isFinite(n))){d.cal=prior;s.p=[...prior.p]}
}
