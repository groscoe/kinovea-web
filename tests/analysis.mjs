// SPDX-License-Identifier: GPL-2.0-only
// Runs inside the workbench's browser context. Test native XML separately
// from the optional web data so parsing a JSON copy cannot mask mistakes.
export async function analysisChecks() {
    const {E}=await window.moduleFor('./lib/core.js');
    const {readKva,writeKva,checkedDocument}=await window.moduleFor('./lib/kva.js');
    const {fresh,make,positions,matrix,editPoint,modelCenter,measure,updateCal,series}=await window.moduleFor('./lib/model.js');
    const {models}=await window.moduleFor('./lib/catalog.js');
    const {viewport,paint,hitTest}=await window.moduleFor('./lib/render.js');
    const {graphTable}=await window.moduleFor('./lib/analysis.js');
    const {timingFor,newPoints,setModelRadii}=await window.moduleFor('./lib/model.js');
    const meta={w:1280,h:720,duration:5,count:300,fps:60,timescale:15360,name:'scene.mp4'};
    const check=(b,label)=>{if(!b)throw new Error(label)};
    const close=(a,b,eps=.0001)=>check(a.length===b.length&&a.every((x,i)=>Math.abs(x-b[i])<eps),
        'Expected '+JSON.stringify(b)+' and got '+JSON.stringify(Array.from(a)));
    const native=doc=>readKva(writeKva(doc,false),meta,false);
    const d=fresh(meta);
    const p=[200,300,280,240];
    for(const axis of ['ImageAxes','LineHorizontal','LineVertical']){
        d.cal={kind:'line',length:5,p,origin:[200,300],unit:'m',axis,offset:[1,-2],anchorOrigin:true};
        const expected=axis==='ImageAxes'?[1,-2,5,1]:axis==='LineHorizontal'?[1,-2,6,-2]:[1,-2,1,3];
        close(E.Project(p,matrix(d)),expected);
        const str=writeKva(d,false);
        check(str.includes('<Origin>0;5</Origin>'),'line origin is in grid units');
        const withoutAxes=str.replace(/<CoordinateSystem [\s\S]*?<\/CoordinateSystem>/,'');
        for(const source of [str,withoutAxes])close(E.Project(p,matrix(readKva(source,meta,false))),expected);
        d.cal.id='line';
        updateCal(d,{id:'line',p:[270,370,370,370]});
        close(d.cal.origin,[270,370]);
    }
    d.cal={kind:'plane',unit:'m',p:[50,10,190,15,260,170,30,165],width:4,height:2,
        origin:[103,67],customOrigin:true,offset:[3,7]};
    d.coordinates=true;d.axes.grid=true;d.axes.graduations=true;
    const plane=native(d);
    close(E.Project(d.cal.origin,matrix(plane)),[3,7]);
    close(E.Project(d.cal.p,matrix(d)),E.Project(d.cal.p,matrix(plane)));
    check(plane.axes.grid&&plane.axes.graduations&&plane.coordinates,'coordinate system');
    const withoutAxes=writeKva(d,false).replace(/<CoordinateSystem [\s\S]*?<\/CoordinateSystem>/,'');
    close(readKva(withoutAxes,meta,false).cal.origin,d.cal.origin);
    const scale=E.TickSpacing(matrix(d,false),d.cal.origin,50);
    check(scale>0&&E.AxisTicks(matrix(d,false),scale,3,true).length===28,'grid divisions');
    const z=fresh(meta);
    z.view.rotation=270;z.view.aspect=4/3;z.view.mirror=true;
    for(const [type,model] of Object.entries(models)){
        const shape=make(type,model.p,.25,z,{lockLengths:!!model.lengths,center:!!model.weights.length});
        for(const i of model.handles){
            const to=[model.p[i*2]+42,model.p[i*2+1]+13];
            const moved=editPoint(shape,shape.p,i,to,false,z);
            check(moved.length===model.p.length&&moved.every(Number.isFinite),type+' handle '+i);
        }
        z.shapes.push(shape);
    }
    const posture=models.Posture;
    const [indices,axis]=posture.segmentHandles[0];
    const wider=E.MoveSegment(posture.p,indices,axis,-10,35);
    close(wider.slice(0,12),[90,100,130,100,170,100,90,220,130,220,170,220]);
    const curve=E.CardinalPath([0,0,30,50,70,80,120,20],8);
    close(curve.slice(16,18),[30,50]);close(curve.slice(-2),[120,20]);
    const screen=fresh(meta);
    const ctx=document.createElement('canvas').getContext('2d');
    const pose=make('Profile',newPoints('Profile',[640,360],100,meta),0,screen);
    setModelRadii(pose,400);screen.shapes.push(pose);
    const hits=paint(ctx,screen,null,0,viewport(1280,720,screen),{direct:true});
    check(hits[0].paths.length===4&&hits[0].circles.length===1,'squat profile spine and pelvis');
    check(hitTest(hits,pose.p[8]+pose.radii[0],pose.p[9],5)?.part==='model-circle','resize pelvic circle');
    close(checkedDocument(screen,meta).shapes[0].radii,pose.radii);
    const placed=newPoints('Bikefit',[0,710],50,meta);
    check(placed.every((v,i)=>v>=0&&v<=(i%2?720:1280)),'place near edge');
    const humanoid=z.shapes.find(s=>s.type==='HumanModel');
    const center=modelCenter(humanoid,humanoid.p,matrix(z));
    close(modelCenter(humanoid,humanoid.p.map((v,i)=>v+(i%2?4:7)),matrix(z)),[center[0]+7,center[1]+4]);
    const bike=z.shapes.find(s=>s.type==='Bikefit'),q=editPoint(bike,bike.p,0,[200,500],false,z);
    close([E.Distance(...q.slice(0,4))],[E.Distance(...bike.p.slice(0,4))]);
    const horizontal=z.shapes.find(s=>s.type==='HorizontalDistance');
    const slid=editPoint(horizontal,horizontal.p,4,[400,500],false,z);
    close(slid.slice(4,6),[100,500]);
    const seg=make('TimeSegment',[0,10,50,10],2,z,{fraction:.25,next:2.04});
    close([E.Fraction(seg.p,10,27),E.Fraction(seg.p,-10,10),E.Fraction(seg.p,60,0)],[.2,0,1]);
    close([E.Between(2,2.04,.25,1,2),E.Elapsed([0,1,2,3],2.5,2)],[.505,.75]);
    check(measure(seg,seg.p,z,2)==='2.0100 s','fractional time label');
    timingFor([seg],{count:5,fps:30,frame:t=>t===2?2:4,time:i=>[0,1,2,2.12,2.17][i]});
    close([seg.next],[2.12]);
    const angles=fresh(meta);angles.zero=.5;angles.capture=120;
    const angle=(name,times)=>make('Angle',[0,0,4,0,0,-4],0,angles,{name,
        samples:times.map(t=>({t,p:[0,0,4,0,t,-4]}))});
    const first=angle('Knee',[0,1,2]),second=angle('Hip',[.5,1.5,4]);
    const paired=graphTable({doc:angles},'angle-angle',first,0,false,second);
    close(paired.times,[.5,1,1.5,2]);
    close(paired.data.filter((n,i)=>!(i%3)),[0,.25,.5,.75]);
    for(let i=0;i<paired.data.length;i+=3)close([paired.data[i+1]],[paired.data[i+2]]);
    for(const other of [first,angle('Ankle',[3,4]),angle('Foot',[2,3])]){
        const empty=graphTable({doc:angles},'angle-angle',first,0,false,other);
        check(empty.error&&!empty.data.length,'need two distinct angles with a common interval');
    }
    const track=make('Track',[5,6],0,z,{samples:[{t:0,p:[5,6]},{t:1,p:[9,17]}]});
    z.stabilization=track.id;
    z.shapes.push(seg,track,make('Clock',[70,40],0,z,{clockOrigin:1}),make('Counter',[10,20],0,z,{events:[1,2]}),
        make('Cadence',[20,30],0,z,{events:[0,.5,1]}),make('Spotlight',[100,100,125,100],.3,z),
        make('NumberSequence',[200,160],1,z,{text:'4'}));
    const a=native(z),b=readKva(writeKva(z),meta);
    for(const doc of [a,b]){
        check(doc.shapes.length===z.shapes.length,'native shape count '+doc.shapes.length);
        for(const old of z.shapes){
            const shape=doc.shapes.find(s=>s.type===old.type);
            check(!!shape,'missing '+old.type);close(shape.p,old.p);
        }
        check(doc.view.rotation===270&&doc.view.aspect===4/3&&doc.view.mirror,'image transform');
        check(doc.stabilization===track.id,'stabilization reference');
        close(viewport(640,360,doc,1,0,0,0).view(5,6),viewport(640,360,doc,1,0,0,1).view(9,17));
        close([doc.shapes.find(s=>s.type==='TimeSegment').fraction],[.25]);
    }
    check(b.shapes.find(s=>s.type==='HumanModel').center&&b.shapes.find(s=>s.type==='Bikefit').lockLengths,'model options');
    const old=fresh(meta);
    for(const [type,points] of [['AngleToVertical',[0,0,4,0,0,-4]],['AngleToHorizontal',[0,0,4,0,0,-4]],['HorizontalDistance',[0,5,6,10]]])
        old.shapes.push(make(type,points,0,old,{samples:[{t:0,p:points},{t:1,p:points}]}));
    for(const obj of checkedDocument(old,meta).shapes)
        check(obj.p.length===models[obj.type].p.length&&obj.samples[1].p.length===obj.p.length,'upgrade '+obj.type);
    check(E.Uniform([0,.01,.02,.03])&&!E.Uniform([0,.01,.02,.04]),'irregular samples');
    return [Object.keys(models).length,a.shapes.length];
}
