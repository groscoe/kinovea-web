// SPDX-License-Identifier: GPL-2.0-only
// KVA is a video sidecar. The native payload is readable independently of the
// optional KinoveaWeb section, which preserves editor details for web round trips.
import {E,uid,short,at,copy,clamp,near,formatTime,suggestName} from './core.js?v=38022ab4d8ca';
import {fresh,make,positions,toolTypes,matrix,addSample,angleTools,isModel,units,defaultShow,title,quads,counters} from './model.js?v=38022ab4d8ca';
import {models,standard} from './catalog.js?v=38022ab4d8ca';

const xml=new XMLSerializer();
const get=(node,name,def='')=>node?.querySelector(name)?.textContent??def;
const finite=(n,d=0)=>Number.isFinite(+n)?+n:d;
const number=(node,name,def=0)=>finite(get(node,name,String(def)),def);
const bool=(node,name,def=false)=>get(node,name,String(def)).trim().toLowerCase()==='true';
const nums=s=>s?s.trim().split(';').map(v=>Number(v.trim().replace(',','.'))):[];
const guid=id=>/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)?id.toLowerCase():uid();
const unitNames={mm:'Millimeters',cm:'Centimeters',m:'Meters',in:'Inches',ft:'Feet',yd:'Yards',px:'Pixels','%':'Percentage'};
const toHex=s=>{
    const rgb=nums(s).slice(-3);if(rgb.length!==3||!rgb.every(Number.isInteger))return '';
    return '#'+rgb.map(n=>clamp(n,0,255).toString(16).padStart(2,'0')).join('');
};
const toRGB=s=>(/^#[a-f0-9]{6}$/i.test(s)?s:'#49a572').slice(1).match(/../g).map(n=>parseInt(n,16)).join(';');
const coords=p=>p.map(x=>short(x,7)).join(';');
const props={Angle:['o','a','b'],Line:['a','b'],Plane:['0','1','2','3'],CrossMark:['0']};
const propKeys=s=>props[s.type]||((s.type.startsWith('Arrow')||s.type==='HorizontalDistance')?props.Line: s.p.filter((x,i)=>i%2===0).map((_,i)=>String(i)));
const shapeRegex=/^#[0-9a-f]{6}$/i;
function cleanComment(str){
    if(!str.startsWith('{\\rtf'))return str;
    return str.replace(/\{\\(?:fonttbl|colortbl|stylesheet)[^\n]*\}/g,'')
        .replace(/\\par[d]?\s?/g,'\n').replace(/\\'([0-9a-f]{2})/gi,(_,b)=>String.fromCharCode(parseInt(b,16)))
        .replace(/\\u(-?\d+)\??/g,(_,n)=>String.fromCharCode(+n&65535))
        .replace(/\\[a-z]+\d* ?|[{}]/gi,'').trim();
}
function writeComment(str){
    const safe=str.replace(/[\\{}]/g,c=>'\\'+c).replace(/\n/g,'\\par ')
        .replace(/[^\x20-\x7e]/g,c=>'\\u'+((c.charCodeAt(0)<<16)>>16)+'?');
    return '{\\rtf1\\ansi\\uc1 '+safe+'}';
}
function validPoints(p,min=2){return Array.isArray(p)&&p.length>=min&&!(p.length%2)&&p.length<=200000&&p.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<1e10);}
function checkTimes(samples){
    return Array.isArray(samples)&&samples.length<=1000000&&samples.every((a,i)=>Number.isFinite(a.t)&&(!i||a.t>=samples[i-1].t));
}
function shapeLength(type){
    return isModel(type)?models[type].p.length:quads.includes(type)?8:angleTools.includes(type)||type==='Curve'||type==='ArrowCurve'?6:
        ['Label','Sticker','Track','NumberSequence','CrossMark',...counters].includes(type)?2:4;
}
// Whitelist types and rebuild user-controlled objects before they reach the UI.
export function checkedDocument(data,meta){
    if(!data||data.version!==1||!Array.isArray(data.keys)||!Array.isArray(data.shapes)||
       !Number.isFinite(data.video?.w)||!(data.video?.h>0)||data.keys.length>50000||data.shapes.length>20000)
        throw new Error('This file does not contain a supported Kinovea Web analysis.');
    const d=fresh(meta),base=data.video;
    if(!(base.w>0&&Number.isFinite(base.h)))throw new Error('Invalid image dimensions.');
    const sx=meta.w/base.w,sy=meta.h/base.h;
    const adapt=p=>p.map((n,i)=>n*(i%2?sy:sx));
    const tm=t=>clamp(finite(t),0,meta.duration);
    d.title=String(data.title||'');d.zero=tm(data.zero);d.sync=tm(data.sync);
    d.capture=clamp(finite(data.capture,meta.fps),.01,100000);
    d.locked=!!data.locked;d.coordinates=!!data.coordinates;
    if(validPoints(data.zone))d.zone=[tm(data.zone[0]),tm(data.zone[1])].sort((a,b)=>a-b);
    const v=data.view||{};
    Object.assign(d.view,{rotation:[0,90,180,270].includes(v.rotation)?v.rotation:0,mirror:!!v.mirror,
        aspect:clamp(finite(v.aspect),0,10),brightness:clamp(finite(v.brightness,100),0,200),
        contrast:clamp(finite(v.contrast,100),0,200),saturation:clamp(finite(v.saturation,100),0,200),grayscale:!!v.grayscale});
    d.keys=data.keys.map(k=>({id:guid(k.id),t:tm(k.t),title:String(k.title??''),comment:String(k.comment??''),
        color:shapeRegex.test(k.color)?k.color:'#46a369',extra:typeof k.extra==='string'?k.extra:''})).sort((a,b)=>a.t-b.t);
    const seen=new Set();
    for(const raw of data.shapes){
        if(!toolTypes.has(raw.type)||!validPoints(raw.p,shapeLength(raw.type)))throw new Error('Unsupported drawing or invalid coordinates in project.');
        const s=make(raw.type,adapt(raw.p),tm(raw.t),d);
        s.id=guid(raw.id);if(seen.has(s.id))s.id=uid();seen.add(s.id);
        for(const k of ['name','text','scope','extra'])if(typeof raw[k]==='string')s[k]=raw[k];
        for(const k of ['hidden','filled','locked','dashed','uniform','show','background','trail','fullTrail'])if(k in raw)s[k]=!!raw[k];
        for(const [k,l,h] of [['digits',0,6],['width',1,20],['fontSize',8,90],['rows',1,100],['cols',1,100],['fade',0,100000],['opaque',1,100000],
            ['mode',0,10],['power',1,12],['opacity',0,1],['start',0,meta.duration],['end',0,meta.duration],['tracePoint',0,s.p.length/2-1]])
            if(Number.isFinite(raw[k]))s[k]=clamp(raw[k],l,h);
        if(shapeRegex.test(raw.color))s.color=raw.color;
        if(validPoints(raw.offset))s.offset=adapt(raw.offset.slice(0,2));
        if(Array.isArray(raw.events))s.events=raw.events.filter(Number.isFinite).map(tm);
        if(Array.isArray(raw.splits))s.splits=raw.splits.filter(Number.isFinite).map(tm);
        if(checkTimes(raw.samples))for(const v of raw.samples)if(v.t<=meta.duration+.00001&&validPoints(v.p,s.p.length)&&v.p.length===s.p.length)
            s.samples.push({t:v.t,p:adapt(v.p)});
        d.shapes.push(s);
    }
    const c=data.cal;
    if(c&&['pixels','line','plane'].includes(c.kind)&&validPoints(c.origin)&&
       (c.kind==='pixels'||validPoints(c.p,c.kind==='line'?4:8))){
        const cal={...c,p:c.kind==='pixels'?undefined:adapt(c.p),origin:adapt(c.origin),turn:finite(c.turn),
            unit:[...units,'px','%'].includes(c.unit)?c.unit:'px'};
        for(const k of ['length','width','height'])if(k in cal)cal[k]=finite(cal[k]);
        const m=matrix({...d,cal});
        if(m.length===9&&m.every(Number.isFinite))d.cal=cal;
    }
    if(data.imported&&typeof data.imported==='object')d.imported={extra:Array.isArray(data.imported.extra)?data.imported.extra.filter(x=>typeof x==='string'):[],
        first:finite(data.imported.first),rate:finite(data.imported.rate),angle:finite(data.imported.angle)};
    return d;
}
function parseXML(str){
    if(/<!DOCTYPE|<!ENTITY/i.test(str))throw new Error('External XML definitions are not supported.');
    const x=new DOMParser().parseFromString(str,'application/xml');
    if(x.querySelector('parsererror'))throw new Error('Invalid KVA XML.');
    return x;
}
export function readKva(str,meta,useWeb=true){
    const root=parseXML(str).documentElement;
    if(root.nodeName!=='KinoveaVideoAnalysis')throw new Error('Choose a Kinovea .kva sidecar.');
    const web=get(root,'KinoveaWeb');
    if(web&&useWeb){
        try{return checkedDocument(JSON.parse(web),meta)}
        catch(e){console.info('Reading native KVA content',e.message)}
    }
    const size=nums(get(root,'ImageSize')),sx=meta.w/(size[0]||meta.w),sy=meta.h/(size[1]||meta.h);
    const first=number(root,'FirstTimeStamp');
    const rate=Math.max(.000001,(number(root,'AverageTimeStampsPerFrame',1)||1)*(number(root,'VideoFramerate')||meta.fps));
    const sec=t=>E.Seconds(t,first,rate);
    const time=(e,name,fallback=0)=>{const value=get(e,name);return value===''?fallback:sec(finite(value));};
    const pt=(s)=>{const v=nums(s);return [v[0]*sx,v[1]*sy];};
    const pts=(node,...keys)=>keys.flatMap(k=>pt(get(node,k)));
    const d=fresh(meta);
    d.imported={extra:[],first,rate};
    d.zero=time(root,'TimeOrigin');d.zone=[time(root,'SelectionStart'),time(root,'SelectionEnd',meta.duration)];
    d.capture=number(root,'CaptureFramerate')||meta.fps;d.title=get(root,'GlobalTitle','');
    d.view.mirror=bool(root,'Mirror');
    d.view.rotation=finite(get(root,'Rotation','0').match(/90|180|270/)?.[0]);
    const cal=root.querySelector('Calibration');
    if(cal){
        const unitTag=cal.querySelector('Unit'),unit=unitTag?.getAttribute('Abbreviation')||Object.keys(unitNames).find(u=>unitNames[u]===unitTag?.textContent)||'px';
        const line=cal.querySelector('CalibrationLine'),plane=cal.querySelector('CalibrationPlane'),id=get(cal,'CalibrationDrawingId').toLowerCase();
        if(line){
            const p=pts(line,'Segment > A','Segment > B'),origin=pts(line,'Origin'),axis=get(line,'Axis');
            d.cal={id,kind:'line',p,unit,length:number(line,'Length'),origin:validPoints(origin)?origin:[0,meta.h],
                turn:axis==='LineHorizontal'?E.Path(p)[5]*Math.PI/180:axis==='LineVertical'?E.Path(p)[5]*Math.PI/180+Math.PI/2:0};
        }else if(plane){
            const [width,height]=nums(get(plane,'Size'));
            d.cal={id,kind:'plane',width,height,unit,origin:[0,meta.h],p:pts(plane,...['A','B','C','D'].map(a=>'Quadrilateral > '+a))};
        }
    }else if(root.querySelector('CalibrationHelp')){
        const unit=root.querySelector('LengthUnit')?.getAttribute('UserUnitLength')||'px';
        const ratio=number(root,'PixelToUnit',1);
        if(unit!=='px'&&ratio>0)d.cal={kind:'line',p:[0,0,sx,0],unit,length:ratio,origin:[0,meta.h],turn:0};
    }

    function readShape(node,t){
        let kind=node.tagName,p=[],text='',events=[],samples=[];
        switch(kind){
            case 'Angle':p=pts(node,'PointO','PointA','PointB');break;
            case 'Line':case 'Arrow':
                p=pts(node,'Start','End');
                if(get(node,'Arrows Value','None')!=='None')kind='Arrow';
                break;
            case 'Circle':{
                const origin=pts(node,'Origin');p=[...origin,origin[0]+number(node,'Radius')*sx,origin[1]];break;
            }
            case 'Grid':case 'Plane':case 'Rectangle':p=pts(node,'PointUpperLeft','PointUpperRight','PointLowerRight','PointLowerLeft');break;
            case 'CrossMark':p=pts(node,'CenterPoint');break;
            case 'Label':p=pts(node,'Position');text=get(node,'Text');break;
            case 'Pencil':case 'Polyline':p=[...node.querySelectorAll('PointList Point')].flatMap(n=>pt(n.textContent));break;
            case 'GenericPosture':{
                kind=Object.keys(models).find(k=>models[k].guid.toLowerCase()===get(node,'ToolId').toLowerCase());
                if(!kind)return null;
                p=[...node.querySelectorAll('Positions Point')].flatMap(n=>pt(n.textContent));break;
            }
            case 'Counter':case 'ChronoMulti':case 'Chrono':{
                p=pts(node,'Position');
                t=number(node,'Visible')>=0?time(node,'Visible'):0;
                if(kind==='Chrono'){
                    kind='ChronoMulti';
                    for(const k of ['StartCounting','StopCounting'])if(number(node,k,-1)>=0)events.push(time(node,k));
                }else if(kind==='ChronoMulti'){
                    for(const part of node.querySelectorAll('Sections Section'))events.push(...nums(part.textContent).filter(v=>v>=0).map(sec));
                }else events=[...node.querySelectorAll('Beats Beat')].map(b=>sec(+b.textContent));
                break;
            }
            case 'Track':{
                const begin=number(node,'TimePosition',first);
                const rows=[...node.querySelectorAll('TrackPointList TrackPoint')].map(n=>nums(n.textContent));
                const relative=rows[0]?.[2]===0 && begin>0 && get(root,'FormatVersion')!=='2.1';
                samples=rows.filter(v=>v.length>=3&&v.every(Number.isFinite)).map(([x,y,ts])=>({
                    t:sec(ts+(relative?begin:0)),p:[x*sx,y*sy]})).sort((a,b)=>a.t-b.t);
                if(!samples.length)return null;
                p=samples[0].p;t=samples[0].t;break;
            }
            default:return null;
        }
        if(!validPoints(p,shapeLength(kind)))return null;
        const id=guid(node.getAttribute('id'));
        const s=make(kind,p,t,d,{id,samples,events,text,show:defaultShow(kind),name:node.getAttribute('name')||title(kind)});
        const color=toHex(get(node,'DrawingStyle Color Value'));
        if(color)s.color=color;
        s.width=number(node,'DrawingStyle LineSize Value',s.width);
        s.fontSize=number(node,'DrawingStyle FontSize Value',15);
        s.filled=bool(node,'Filled');s.hidden=!bool(node,'IsVisible',true);
        s.dashed=get(node,'DrawingStyle LineShape Value').includes('Dash');
        s.fullTrail=bool(node,'SeeFuture',false);s.locked=bool(node,'Locked');
        if(kind==='Angle'){
            s.mode=bool(node,'Supplementary')?2:bool(node,'Signed')?(bool(node,'CCW',true)?1:4):0;
            s.digits=number(node,'DrawingStyle Int[Key="DecimalPlaces"] Value',0);
        }
        const extra=get(node,'ExtraData');
        if(['Line','Arrow','Circle','CrossMark'].includes(kind)){
            s.show=extra?extra!=='None':bool(node,'MeasureVisible',bool(node,'CoordinatesVisible',s.show));
            s.mode=({HorizontalTravel:1,VerticalTravel:2,AngleToHorizontal:3,Diameter:1,Circumference:3})[extra]||0;
        }
        if(bool(node,'InfosFading AlwaysVisible')||!bool(node,'InfosFading Enabled',true))s.scope='all';
        s.fade=number(node,'InfosFading Frames',20);s.opaque=number(node,'InfosFading OpaqueFrames',1);
        s.opacity=number(node,'InfosFading MasterFactor',1);
        return s;
    }
    for(const k of root.querySelectorAll('Keyframes > Keyframe')){
        const t=time(k,'Timestamp',time(k,'Position'));
        const key={id:guid(k.getAttribute('id')),t,title:get(k,'Name')||get(k,'Title')||formatTime(t),color:toHex(get(k,'Color')),
            comment:cleanComment(get(k,'Comment')),extra:''};
        d.keys.push(key);
        for(const node of k.querySelectorAll('Drawings > *')){
            const s=readShape(node,t);if(s)d.shapes.push(s);else key.extra+=xml.serializeToString(node);
        }
    }
    const tracks=new Map();
    for(const node of root.querySelectorAll('Tracks > Track, Chronos > *')){
        const s=readShape(node,0);if(!s)continue;
        if(s.type==='Track')tracks.set(s.id,s);else d.shapes.push(s);
    }
    for(const drawing of root.querySelectorAll('Trackability > TrackableDrawing')){
        const s=d.shapes.find(item=>item.id===drawing.getAttribute('id')?.toLowerCase());
        if(!s)continue;
        const keys=propKeys(s);
        const matched=[...drawing.querySelectorAll('TrackablePoint')].map(node=>{
            return [keys.indexOf(node.getAttribute('key')),tracks.get(get(node,'TrackId').toLowerCase())];
        }).filter(([i,tr])=>i>=0&&tr);
        if(!matched.length)continue;
        const times=[...new Set(matched.flatMap(([,tr])=>tr.samples.map(x=>x.t)))].sort((a,b)=>a-b);
        for(const t of times){
            const p=[...s.p];for(const [i,tr] of matched)p.splice(2*i,2,...positions(tr,t));
            addSample(s,t,p);
        }
        s.scope='fade';
    }
    for(const track of tracks.values())if(!track.hidden)d.shapes.push(track);
    const handled=new Set('FormatVersion Producer GlobalTitle FullPath ByteLength ImageSize OriginalFilename AverageTimeStampsPerFrame FirstTimeStamp TimeOrigin VideoFramerate UserFramerate CaptureFramerate SelectionStart SelectionEnd Calibration CalibrationHelp Keyframes Tracks Chronos Trackability Mirror Rotation KinoveaWeb'.split(' '));
    for(const node of root.children)if(!handled.has(node.tagName))d.imported.extra.push(xml.serializeToString(node));
    return checkedDocument(d,meta);
}


export function writeKva(d,withWeb=true){
    const doc=document.implementation.createDocument('','KinoveaVideoAnalysis',null),root=doc.documentElement;
    const add=(node,key,value,attr={})=>{
        const child=doc.createElement(key);
        for(const [k,v] of Object.entries(attr))child.setAttribute(k,String(v));
        if(value!=null)child.textContent=String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');
        node.append(child);return child;
    };
    function appendExtras(node,str){
        if(!str)return;
        const parsed=parseXML('<Extra>'+str+'</Extra>').documentElement;
        for(const child of parsed.children)node.append(doc.importNode(child,true));
    }
    const nativeRate=d.video.timescale||d.imported?.rate||1000000;
    // Legacy readers read key timestamps as signed int32. Use a smaller
    // timebase and let Kinovea remap by frame number for long unknown files.
    const rate=nativeRate*d.video.duration>2147483000?Math.min(1000,Math.floor(2e9/d.video.duration)):nativeRate;
    const start=d.video.first??d.imported?.first??0;
    const stamp=t=>Math.round(t*rate+start);
    const header={
        FormatVersion:'2.1',Producer:'Kinovea.Web.1.0',OriginalFilename:suggestName(d.video.name),
        GlobalTitle:d.title||'',ImageSize:d.video.w+';'+d.video.h,Mirror:d.view.mirror,
        AverageTimeStampsPerFrame:rate/d.video.fps,CaptureFramerate:d.capture,VideoFramerate:d.video.fps,
        FirstTimeStamp:start,SelectionStart:stamp(d.zone[0]),SelectionEnd:stamp(Math.min(d.zone[1],d.video.last??d.video.duration)),
        TimeOrigin:stamp(d.zero)
    };
    if(d.video.timescale&&rate===d.video.timescale&&d.video.size)header.ByteLength=d.video.size;
    for(const [k,v] of Object.entries(header))add(root,k,v);
    const cal=add(root,'Calibration'),c=d.cal;
    if(c.kind==='line'){
        const line=add(cal,'CalibrationLine');add(line,'Length',c.length);
        const seg=add(line,'Segment');add(seg,'A',coords(at(c.p,0)));add(seg,'B',coords(at(c.p,1)));
        add(line,'Origin',coords(c.origin));add(line,'Offset','0;0');add(line,'Axis',c.turn?'LineHorizontal':'ImageAxes');
    }else if(c.kind==='plane'){
        const plane=add(cal,'CalibrationPlane');add(plane,'Size',coords([c.width,c.height]));
        const quad=add(plane,'Quadrilateral');
        for(let i=0;i<4;i++)add(quad,'ABCD'[i],coords(at(c.p,i)));
        add(plane,'Origin',coords(at(c.p,3)));add(plane,'Offset','0;0');
    }
    add(cal,'CalibrationDrawingId',c.id||'00000000-0000-0000-0000-000000000000');
    add(cal,'Unit',unitNames[c.unit]||'Pixels',{Abbreviation:c.unit});
    function style(parent,s,type){
        const st=add(parent,'DrawingStyle');
        const value=(name,key,x)=>add(add(st,name,null,{Key:key}),'Value',x);
        value('Color',type==='Angle'?'line color':['Label','CrossMark'].includes(type)?'back color':'color','255;'+toRGB(s.color));
        if(['Line','Polyline','Pencil','Rectangle','Track'].includes(type))value('LineSize','line size',s.width);
        value('FontSize',type==='Angle'||type==='Label'?'font size':'Font',s.fontSize||15);
        if(type==='Line'){
            value('Arrows','arrows',s.type.startsWith('Arrow')?'EndArrow':'None');
            value('LineShape','line shape',s.dashed||s.type.includes('Dash')?'Dash':'Solid');
        }
        if(type==='Angle'){
            const field=add(st,'Int',null,{Key:'DecimalPlaces',DisplayName:'Decimal places'});
            add(field,'Min',-1);add(field,'Max',6);add(field,'Value',s.digits);
        }
        if(['Track','ChronoMulti','Counter'].includes(type))return;
        const f=add(parent,'InfosFading');
        add(f,'Enabled',true);add(f,'UseDefault',false);add(f,'AlwaysVisible',s.scope==='all');
        add(f,'MasterFactor',s.hidden?0:s.opacity);add(f,'OpaqueFrames',s.scope==='key'?1:s.opaque);
        add(f,'Frames',s.scope==='key'?0:s.fade);
    }
    const keys=d.keys.map(k=>({...k,drawings:[]})),cron=[],tracks=[],linked=[];
    const capture=(s,type,visible=true)=>tracks.push({s,type,visible});
    for(const s of d.shapes){
        if(s.type==='Track'){capture(s,'Track',!s.hidden);continue;}
        if(counters.includes(s.type)){cron.push(s);continue;}
        let tag=s.type;
        if(isModel(tag))tag='GenericPosture';
        else if(angleTools.includes(tag))tag='Angle';
        else if(['Arrow','HorizontalDistance','ArrowDash','ArrowSquiggly','TimeSegment'].includes(tag))tag='Line';
        else if(tag==='Grid')tag='Plane';
        else if(['NumberSequence','Sticker'].includes(tag))tag='Label';
        else if(['Curve','Polygon','ArrowCurve'].includes(tag)||tag.startsWith('ArrowPolyline'))tag='Polyline';
        if(!['Angle','Line','Plane','CrossMark','Label','GenericPosture','Pencil','Circle','Rectangle','Polyline'].includes(tag))continue;
        let key=keys.find(k=>near(k.t,s.t,.42/d.video.fps));
        if(!key){key={id:uid(),t:s.t,title:formatTime(s.t),drawings:[]};keys.push(key);}
        key.drawings.push([tag,s]);
        if(s.samples.length>1&&(props[tag]||tag==='GenericPosture')){
            const bindings=propKeys(s).map((key,i)=>{
                const id=uid();
                capture({...s,id,name:s.name+' · '+key,samples:s.samples.map(v=>({t:v.t,p:at(v.p,i)}))},'Track',false);
                return {id,key,i};
            });
            linked.push({s,bindings});
        }
    }
    if(keys.length){
        const list=add(root,'Keyframes');
        for(const key of keys.sort((l,r)=>l.t-r.t)){
            const k=add(list,'Keyframe',null,{id:key.id});add(k,'Timestamp',stamp(key.t));
            add(k,'Name',key.title||formatTime(key.t));add(k,'Color',toRGB(key.color));
            if(key.comment)add(k,'Comment',writeComment(key.comment));
            if(!key.drawings.length&&!key.extra)continue;
            const drawings=add(k,'Drawings');
            for(const [name,s] of key.drawings){
                const node=add(drawings,name,null,{id:s.id,name:s.name}),p=positions(s,s.t);
                const pts=(...keys)=>keys.forEach((key,i)=>add(node,key,coords(at(p,i))));
                const reference=()=>add(node,'ReferenceTimestamp',stamp(s.t));
                if(name==='Line'){
                    pts('Start','End');reference();add(node,'ExtraData',s.show?(['Distance','HorizontalTravel','VerticalTravel','AngleToHorizontal'][s.mode]||'Distance'):'None');
                }else if(name==='Angle'){
                    pts('PointO','PointA','PointB');reference();
                    add(node,'Signed',s.mode===1||s.mode===4);add(node,'CCW',s.mode!==4);
                    add(node,'Supplementary',s.mode===2);add(node,'ShowCircle',false);
                }else if(name==='Circle'){
                    pts('Origin');add(node,'Radius',Math.round(E.Path(p)[0]));
                    add(node,'ExtraData',s.show?(['Radius','Diameter','Radius','Circumference'][s.mode]||'Radius'):'None');
                    add(node,'ShowCenter',true);add(node,'Filled',s.filled);
                }else if(name==='CrossMark'){
                    pts('CenterPoint');reference();add(node,'ExtraData',s.show?'Position':'None');add(node,'ShowAsDot',false);
                }else if(name==='Rectangle'||name==='Plane'){
                    pts('PointUpperLeft','PointUpperRight','PointLowerRight','PointLowerLeft');
                    if(name==='Plane'){reference();add(node,'ShowGrid',true);}
                    else add(node,'Filled',s.filled);
                }else if(name==='Label'){
                    add(node,'Text',s.text);pts('Position');add(node,'BackgroundVisible',s.background!==false);
                    add(node,'ArrowVisible',false);add(node,'CircleVisible',false);
                }else if(name==='GenericPosture'){
                    add(node,'ToolId',models[s.type].guid);const list=add(node,'Positions');
                    for(let i=0;i<p.length/2;i++)add(list,'Point',coords(at(p,i)));
                }else{
                    const list=add(node,'PointList',null,{Count:p.length/2});
                    for(let i=0;i<p.length/2;i++)add(list,'Point',coords(at(p,i)),name==='Polyline'?{key:i}:{});
                }
                style(node,s,name);
            }
            appendExtras(drawings,key.extra);
        }
    }

    if(cron.length){
        const list=add(root,'Chronos');
        for(const s of cron){
            const type=['ChronoMulti','Clock'].includes(s.type)?'ChronoMulti':'Counter';
            const node=add(list,type,null,{id:s.id,name:s.name});
            add(node,'Position',coords(at(s.p,0)));
            const values=add(node,'Values');add(values,'Visible',stamp(s.t));add(values,'Invisible',-1);
            if(type==='ChronoMulti'){
                const sections=add(values,'Sections');
                for(let i=0;i<s.events.length;i+=2)add(sections,'Section',stamp(s.events[i])+';'+(s.events[i+1]!=null?stamp(s.events[i+1]):-1));
            }else{
                const beats=add(values,'Beats');
                for(const t of s.events)add(beats,'Beat',stamp(t));
            }
            add(node,'Locked',s.locked);style(node,s,type);
        }
    }
    if(tracks.length){
        const list=add(root,'Tracks');
        for(const {s,visible} of tracks){
            const node=add(list,'Track',null,{id:s.id,name:s.name});
            const samples=s.samples.length?s.samples:[{p:s.p,t:s.t}];
            add(node,'TimePosition',stamp(samples[0].t));add(node,'IsVisible',visible);
            add(node,'Visible',stamp(samples[0].t));add(node,'Invisible',-1);
            add(node,'ExtraData',s.show?'Position':'None');
            const positions=add(node,'TrackPointList',null,{Count:samples.length});
            for(const v of samples)add(positions,'TrackPoint',coords(at(v.p,0))+';'+stamp(v.t)+';0');
            add(node,'SeeFuture',!!s.fullTrail);add(node,'ShowTrackLabel',s.show);
            add(node,'IsInteractiveTrack',visible);style(node,s,'Track');
        }
    }
    if(linked.length){
        const list=add(root,'Trackability');
        for(const {s,bindings} of linked){
            const obj=add(list,'TrackableDrawing',null,{id:s.id,name:s.name});
            for(const b of bindings){
                const pt=add(obj,'TrackablePoint',null,{key:b.key});
                add(pt,'TrackId',b.id);add(pt,'ReferenceTimestamp',stamp(s.t));add(pt,'ReferenceValue',coords(at(positions(s,s.t),b.i)));
            }
        }
    }
    for(const extra of d.imported?.extra||[])appendExtras(root,extra);
    if(withWeb)add(root,'KinoveaWeb',JSON.stringify(d),{version:'1'});
    return '<?xml version="1.0" encoding="utf-8"?>\n'+xml.serializeToString(doc);
}
