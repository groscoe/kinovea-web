// Use only the generated demo and repository fixtures. Chrome uses an isolated
// profile and synthetic camera and audio devices for this test.
import {analysisChecks} from './analysis.mjs';
import {chromium} from 'playwright-core';
import {strict as assert} from 'node:assert';
import {mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const base=process.env.BASE_URL||'http://127.0.0.1:8708/';
const out=process.env.TEST_OUTPUT||await mkdtemp(join(tmpdir(),'kinovea-web-'));
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
const errors=[],external=[];
const ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
const page=await ctx.newPage();page.setDefaultTimeout(7000);
await page.addInitScript(()=>{
    window.moduleFor=name=>import(new URL(name,document.baseURI).href+
        new URL(document.querySelector('script[type=module]').src).search);
});
page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())});
page.on('pageerror',err=>{errors.push(String(err.stack||err));console.error(err.message)});
page.on('request',req=>{const u=new URL(req.url()); if(!['blob:','data:'].includes(u.protocol)&&u.origin!==new URL(base).origin)external.push(u.origin)});
page.on('dialog',d=>d.accept());
const first='.deck[data-slot="0"]', second='.deck[data-slot="1"]';
const q=(sel,parent='')=>page.locator((parent?parent+' ':'')+sel);
const cmd=(name,parent='')=>q('[data-cmd="'+name+'"]',parent).first().click();
const menu=async (name,item)=>{await cmd('menu:'+name);await q('[data-item="'+item+'"]','#menu').click()};
const key=k=>page.keyboard.press(k);
const field=n=>page.locator('dialog[open] [name="'+n+'"]');
const ok=async()=>{await q('dialog[open] footer button[type=submit]').click();await q('dialog').waitFor({state:'detached'});};
const close=async()=>{await q('dialog[open] button.close').click();await q('dialog').waitFor({state:'detached'});};
const text=sel=>q(sel).first().textContent();
const frames=async(n,slot=0)=>page.waitForFunction(([slot,n])=>document.querySelectorAll('.frame-counter')[slot]?.textContent.split(' /')[0]===String(n),[slot,n]);
const download=async (fn,save)=>{
    const [file]=await Promise.all([page.waitForEvent('download',{timeout:45000}),fn()]);
    const path=join(out,save||file.suggestedFilename());await file.saveAs(path);
    const bytes=await readFile(path);assert.ok(bytes.length>0,'Empty download '+path);return {path,bytes,name:file.suggestedFilename()};
};
const start=async()=>{
    const response=await page.goto(base,{waitUntil:'domcontentloaded',timeout:45000});assert.equal(response.status(),200);
    await page.locator('#startup').waitFor({state:'hidden',timeout:45000});
    await frames(1);await q('.scene',first).waitFor();
};
const selectFile=async path=>page.locator('#open-file').setInputFiles(path);
const waitJob=async()=>{await page.waitForTimeout(150);await q('#progress').waitFor({state:'hidden',timeout:60000})};
async function drag(x,y,x2,y2){
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x2,y2,{steps:7});await page.mouse.up();
}
const move=async n=>{await key('g');await field('value').fill(String(n));await ok();await frames(n)};
const reset=async()=>{await page.reload({waitUntil:'domcontentloaded'});await q('#startup').waitFor({state:'hidden'});await frames(1)};
try {
    console.log('Test output',out);
    await start();
    assert.equal(await text(first+' .quality'),'Indexed');
    await page.screenshot({path:join(out,'desktop.png')});
    console.log('PASS calibrated axes, native KVA, model constraints and stabilization',await page.evaluate(analysisChecks));
    const result=await page.evaluate(async()=>{
        const {E}=await window.moduleFor('./lib/core.js'),{frame}=await window.moduleFor('./lib/media.js');
        const plane=[10,10,140,15,107,96,19,93],m=E.Plane(plane,10,5);
        const q=E.Project(plane,m),back=E.Project(q,E.Inverse(m));
        const samples=E.Trajectory([0,0,0,1,3,4,2,6,8],E.Scale([0,0,100,0],1,0,0,0),0,8,false);
        return [E.Angle([224,205,298,256,224,155],1),E.Distance(0,0,3,4),Math.max(...back.map((n,i)=>Math.abs(n-plane[i]))),
            ...E.Summary([0,.125,.25],[1,4,2]),samples[12],samples[20],E.Plane([0,0,0,0,1,0,0,1],1,1).length];
    });
    assert.ok(Math.abs(result[0]+124.574196)<.00001);assert.equal(result[1],5);assert.ok(result[2]<.00001);
    assert.equal(result[8],.125);assert.equal(result[9],.125);assert.ok(Math.abs(result[10]-.4)<1e-6);assert.equal(result[11],0);
    console.log('PASS WebAssembly geometry, perspective, speed, time correction and summary');
    await key('ArrowRight');await frames(2);await key('Control+ArrowRight');await frames(10);
    await key('i');await key('Control+ArrowRight');await frames(25);await key('o');await key('Home');await frames(10);
    await cmd('lock',first);assert.ok(await q('[data-cmd=in]',first).isDisabled());await cmd('lock',first);
    await cmd('reset-zone',first);await key('Home');await frames(1);
    await key('Space');await page.waitForTimeout(350);await key('Space');
    assert.notEqual(await text(first+' .frame-counter'),'1 / 300');await key('Home');await frames(1);
    await key('ArrowDown');assert.equal(await text(first+' .speed-num'),'90%');await cmd('speed-normal',first);
    await key('ArrowRight');await frames(2);await key('Insert');assert.equal(await q('.key-row').count(),5);
    await key('Control+z');assert.equal(await q('.key-row').count(),4);
    console.log('PASS playback, working zone, speed, keyboard, add/undo key image');
    const modelsButton=q('[data-cmd="tool:HumanModel"]',first);
    await modelsButton.focus();await key('ArrowDown');
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.item),'HumanModel');
    await key('End');assert.equal(await page.evaluate(()=>document.activeElement.dataset.item),'OpenPoseBody25');
    await key('Home');await key('ArrowUp');
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.item),'OpenPoseBody25');
    await key('Escape');assert.ok(await q('#menu').isHidden());
    assert.ok(await modelsButton.evaluate(b=>b===document.activeElement));
    await key('ArrowDown');await key('ArrowDown');await key('Space');
    await q('#menu').waitFor({state:'hidden'});
    assert.equal(await q('[data-cmd="tool:HumanModel2"]',first).getAttribute('aria-pressed'),'true');
    assert.equal(await text(first+' .frame-counter'),'2 / 300');
    await key('Escape');
    console.log('PASS keyboard tool menu navigation, focus return and selection without starting playback');
    await key('Home');await frames(1);await key('l');await drag(170,320,370,320);
    await cmd('panel:objects','#sidepanel');
    assert.equal(await q('.object-row').count(),2);
    await q('.scene',first).click({button:'right',position:{x:265,y:215}});
    await q('[data-item=calibrate]').click();await field('length').fill('2');await ok();
    assert.match(await text('.live-reading'),/2\.0+ m/);
    await cmd('zoom-in','#mainbar');assert.match(await text('.live-reading'),/2\.0+ m/);
    await cmd('zoom-fit','#mainbar');
    await key('Escape');await key('a');await page.mouse.click(840,420);
    assert.match(await text('.live-reading'),/90\.0°/);
    await drag(890,420,888,470);assert.doesNotMatch(await text('.live-reading'),/90\.0°/);
    const angle=await text('.live-reading');
    await key('Control+c');await key('Control+v');assert.equal(await q('.object-row').count(),4);
    await key('Delete');assert.equal(await q('.object-row').count(),3);
    await key('Control+z');assert.equal(await q('.object-row').count(),4);
    await key('Control+y');assert.equal(await q('.object-row').count(),3);
    console.log('PASS line calibration, zoom, angle handles, copy, paste, undo and redo',angle);
    const kva=await download(()=>cmd('save','#mainbar'),'demo.kva');
    assert.match(kva.bytes.toString(),/<FormatVersion>2.1/);
    assert.match(kva.bytes.toString(),/<CalibrationLine>/);
    assert.match(kva.bytes.toString(),/<TrackPointList Count="300"/);
    const native=await page.evaluate(async text=>{
        const {readKva,writeKva}=await window.moduleFor('./lib/kva.js');
        const meta={w:1280,h:720,duration:5,name:'Pedal stroke.mp4',count:300,fps:60,timescale:15360};
        const d=readKva(text,meta,false),d2=readKva(writeKva(d,false),meta,false);
        return [d.shapes.length,d2.shapes.length,d2.shapes[0].samples.length,d2.cal.length];
    },kva.bytes.toString());
    assert.deepEqual(native,[3,3,300,2]);
    await reset();await selectFile(kva.path);
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('·  m  ·'));
    await cmd('panel:objects','#sidepanel');assert.equal(await q('.object-row').count(),3);
    console.log('PASS KVA native XML path and web round trip');
    const legacy=[];
    for(const name of ['simple','minimal','complete']){
        const source=await readFile(join(root,'tests/fixtures/'+name+'.kva'),'utf-8');
        legacy.push(await page.evaluate(async text=>{
            const {readKva,writeKva}=await window.moduleFor('./lib/kva.js');
            const meta={w:848,h:480,duration:15,fps:60,count:900,name:'fixture.mp4'};
            const d=readKva(text,meta),round=readKva(writeKva(d,false),meta,false);
            return [round.keys.length,round.shapes.length,round.shapes.reduce((n,s)=>n+s.samples.length,0)];
        },source));
    }
    assert.deepEqual(legacy,[[1,1,0],[0,0,0],[9,20,9]]);
    console.log('PASS all three legacy Kinovea fixtures',legacy);

    await reset();
    for(const kind of ['linear','angular','scatter']){
        await menu('Tools',kind);
        assert.match(await text('.graph-readout'),/ s |samples/);
        assert.match(await text('.graph-summary'),/Maximum/);
        assert.equal(await field('smooth').isEnabled(),true);
        await field('smooth').check();
        assert.doesNotMatch(await text('.graph-summary'),/NaN|Infinity/);
        const part=await download(()=>q('.download-series').click(),kind+'.csv');
        const lines=part.bytes.toString().trim().split(/\r?\n/);
        assert.equal(lines.length,301);assert.match(lines[0],kind==='angular'?/Angular velocity/:/Speed/);
        await close();
    }
    console.log('PASS linear, angular and scatter plots, Butterworth smoothing and CSV data');
    const png=await download(()=>cmd('png',first),'frame.png');
    assert.equal(png.bytes.readUInt32BE(16),1280);assert.equal(png.bytes.readUInt32BE(20),720);
    await cmd('csv',first);
    const events=await download(()=>ok(),'events.csv');assert.match(events.bytes.toString(),/Power stroke/);
    const trc=await download(()=>menu('File','trc'),'angles.trc');
    assert.match(trc.bytes.toString(),/Frame#\tTime/);assert.equal(trc.bytes.toString().trim().split(/\r?\n/).length,306);
    const subs=await download(()=>menu('File','srt'),'sample.srt');
    assert.match(subs.bytes.toString(),/00:00:00,000 --> 00:00:00,150/);
    await cmd('key-images',first);
    const zip=await download(()=>ok(),'keys.zip');await waitJob();
    const {unzipSync}=await import('../site/vendor/fflate.js');
    assert.equal(Object.keys(unzipSync(zip.bytes)).length,4);
    await move(16);await key('o');await key('Home');await frames(1);
    await cmd('movie',first);await field('size').selectOption('720');
    const video=await download(()=>ok(),'export.mp4');await waitJob();
    assert.match(video.name,/\.(mp4|webm)$/);
    if(video.name.endsWith('.mp4'))assert.equal(video.bytes.subarray(4,8).toString(),'ftyp');
    console.log('PASS image, spreadsheet, TRC, SRT, sequence and movie export',video.name,video.bytes.length);
    await reset();
    await key('ArrowRight');await frames(2);
    await menu('Video','kinogram');
    await field('source').selectOption('keys');await field('columns').fill('2');
    await field('width').fill('50');await field('reverse').check();await ok();
    await q('.kino-grid').waitFor();
    assert.equal(await q('[data-tile]').count(),4);
    const tile=q('[data-tile="0"]'),r=await tile.boundingBox();
    const pixels=()=>tile.locator('canvas').evaluate(c=>c.toDataURL().slice(-3000));
    const before=await pixels();
    await drag(r.x+r.width*.42,r.y+r.height*.4,r.x+r.width*.6,r.y+r.height*.4);
    assert.notEqual(await pixels(),before);
    await q('.fill-crops').click();
    await q('.kino-controls .later').click();
    await page.waitForFunction(()=>document.querySelector('.frame-label')?.textContent==='Frame 2');
    await page.screenshot({path:join(out,'kinogram-preview.png')});
    const kinogram=await download(()=>ok(),'kinogram.png');await waitJob();
    assert.deepEqual([kinogram.bytes.readUInt32BE(16),kinogram.bytes.readUInt32BE(20)],[1282,1442]);
    await frames(2);
    console.log('PASS kinogram key images, tile editing, crop interpolation, PNG and restored position');
    await reset();
    await cmd('two','#mainbar');await cmd('demo',second);await frames(1,1);
    await key('g');await field('value').fill('16');await ok();await frames(16,1);
    await cmd('sync-set','#joint');await cmd('both-next','#joint');await frames(2);await frames(17,1);
    await key('F8');await frames(1);await frames(16,1);
    await key('g');await field('value').fill('28');await ok();await frames(28,1);await key('o');await key('F8');await frames(1);await frames(16,1);
    await cmd('both-movie','#joint');
    assert.equal(await field('layout').inputValue(),'side');
    await field('size').selectOption('720');
    const paired=await download(()=>ok(),'paired.mp4');await waitJob();
    assert.match(paired.name,/-comparison\.(mp4|webm)$/);
    assert.ok(paired.bytes.length>2000);
    await frames(1);await frames(16,1);
    await cmd('reset-zone',second);
    if(paired.name.endsWith('mp4')){
        const result=await page.evaluate(async bytes=>{
            const v=document.createElement('video');v.muted=true;
            v.src=URL.createObjectURL(new Blob([Uint8Array.from(bytes)],{type:'video/mp4'}));
            try{
                await new Promise((resolve,reject)=>{v.onloadeddata=resolve;v.onerror=reject});
                const c=document.createElement('canvas');c.width=720;c.height=v.videoHeight;
                const ctx=c.getContext('2d',{willReadFrequently:true});
                const difference=()=>{
                    ctx.drawImage(v,0,0);
                    const a=ctx.getImageData(0,0,360,c.height).data,b=ctx.getImageData(360,0,360,c.height).data;
                    return a.filter((p,i)=>Math.abs(p-b[i])>20).length;
                };
                const initial=difference();
                await new Promise((resolve,reject)=>{v.onseeked=resolve;v.onerror=reject;v.currentTime=.3});
                return [v.videoWidth,v.videoHeight,difference(),v.duration,initial];
            }finally{URL.revokeObjectURL(v.src)}
        },Array.from(paired.bytes));
        assert.deepEqual(result.slice(0,2),[720,202]);assert.ok(result[2]>5000,'two different synchronized frames after the sync offset');
        assert.ok(result[4]<1000,'both views start on frame 1 while the earlier one is clamped');
        assert.ok(Math.abs(result[3]-.47)<.06,'duration '+result[3]);
    }
    console.log('PASS synchronized movie export and playhead restoration',paired.name);
    const joined=await download(()=>cmd('both-png','#joint'),'comparison.png');
    assert.equal(joined.bytes.readUInt32BE(16),2560);
    await key('F9');await q('#screens.merged').waitFor();
    const overlaid=await download(()=>cmd('both-png','#joint'),'overlay.png');
    assert.equal(overlaid.bytes.readUInt32BE(16),1280);
    const project=await download(()=>menu('File','project'),'dual.kinovea.json');
    const parsed=JSON.parse(project.bytes.toString());assert.equal(parsed.screens.length,2);assert.equal(parsed.merged,true);
    await reset();await selectFile(project.path);await q('#screens.merged').waitFor();await frames(16,1);
    await key('F9');await cmd('both-next','#joint');await frames(2);await frames(17,1);
    console.log('PASS two screens, synchronization, stepping, overlay, combined images and project restore');
    await reset();
    // Start on the center of the known knee marker. Measure the actual result
    // coming back out of the UI, including file serialization and decoding.
    await page.mouse.click(547,383,{button:'right'});
    await q('#menu [data-item=track-path]').click();
    await field('count').fill('60');await ok();await waitJob();
    assert.equal(await text('.track-count'),'61 positions');
    await frames(61);
    const tracked=await download(()=>cmd('save','#mainbar'),'tracked.kva');
    const quality=await page.evaluate(async xml=>{
        const {cycle}=await window.moduleFor('./lib/demo.js');
        const doc=JSON.parse(new DOMParser().parseFromString(xml,'application/xml').querySelector('KinoveaWeb').textContent);
        const points=doc.shapes.find(x=>x.type==='Track').samples;
        const errors=points.map(({p},i)=>Math.hypot(p[0]-cycle[i%60][0],p[1]-cycle[i%60][1]));
        return {count:points.length,mean:errors.reduce((a,v)=>a+v,0)/points.length,maximum:Math.max(...errors)};
    },tracked.bytes.toString());
    console.log('Wasm template matching errors (pixels)',quality);
    assert.ok(quality.mean<1&&quality.maximum<1.7);
    await cmd('stabilize-track','#sidepanel');
    assert.match(await text('#sidepanel [data-cmd="stabilize-track"]'),/Stop stabilization/);
    await menu('Image','stabilization');
    assert.ok(await field('anchor').inputValue());
    await close();await key('Control+z');
    assert.match(await text('#sidepanel [data-cmd="stabilize-track"]'),/Stabilize on this track/);
    await key('Control+z');assert.equal(await text('.track-count'),'1 position');
    await key('Control+y');assert.equal(await text('.track-count'),'61 positions');
    await cmd('step-point','#sidepanel');await frames(62);
    // Stepping must neither fabricate a position on the destination frame
    // nor overwrite the next measured sample while reviewing a track.
    assert.equal(await text('.track-count'),'61 positions');
    await cmd('frame-point','#sidepanel');
    assert.equal(await text('.track-count'),'62 positions');
    await move(1);await cmd('step-point','#sidepanel');await frames(2);
    const tracks=async name=>{
        const {bytes}=await download(()=>cmd('save','#mainbar'),name+'.kva');
        return page.evaluate(xml=>JSON.parse(new DOMParser().parseFromString(xml,'application/xml')
            .querySelector('KinoveaWeb').textContent).shapes.filter(s=>s.type==='Track'),bytes.toString());
    };
    const [beforeTrim]=await tracks('step-check');
    assert.notDeepEqual(beforeTrim.samples[1].p,beforeTrim.samples[0].p);
    await cmd('trim-track','#sidepanel');await ok();
    assert.equal(await text('.track-count'),'2 positions');
    assert.deepEqual((await tracks('trimmed'))[0].samples,beforeTrim.samples.slice(0,2));
    await key('Control+z');await frames(2);
    assert.deepEqual((await tracks('restored'))[0].samples,beforeTrim.samples);
    console.log('PASS automatic tracking, safe manual stepping, trimming, undo and redo');
    await reset();
    await key('r');await page.mouse.click(547,383);
    await field('count').waitFor();
    const preview=q('dialog .track-preview');
    assert.ok(await preview.isVisible());
    const patch=()=>preview.evaluate(c=>c.toDataURL().slice(-2800));
    const center=await patch();
    await preview.focus();await key('ArrowLeft');assert.notEqual(await patch(),center);
    await key('ArrowRight');assert.equal(await patch(),center);
    await close();
    assert.equal((await tracks('cancelled')).length,0);
    // Deliberately reject a real moving feature on the next frame.
    await key('r');await page.mouse.click(547,383);
    await field('count').fill('6');
    await q('dialog summary').click();
    await field('confidence').fill('100');
    await ok();await waitJob();await frames(2);
    assert.equal((await tracks('lost'))[0].samples.length,1);
    assert.ok(await q('.track-strip.guidance',first).isVisible());
    await page.mouse.click(541,387);
    assert.equal(await text('.track-count'),'2 positions');
    await cmd('track-selected',first);
    assert.equal(await field('count').inputValue(),'5');
    assert.equal(await field('confidence').inputValue(),'100');
    await q('dialog summary').click();await field('confidence').fill('65');
    await ok();await waitJob();await frames(7);
    const [resumed]=await tracks('resumed');
    assert.equal(resumed.samples.length,7);
    assert.notDeepEqual(resumed.samples[0].p,resumed.samples[1].p);
    await key('r');await page.mouse.click(547,383);
    await field('direction').selectOption('-1');await field('count').fill('2');
    await field('method').selectOption('manual');await ok();await frames(6);
    await page.mouse.click(542,390);await frames(5);
    await cmd('track-done',first);
    const paths=await tracks('manual-backward');
    assert.equal(paths.length,2);
    assert.notEqual(paths[1].name,paths[0].name);
    assert.deepEqual(paths[1].samples.map(v=>Math.round(v.t*60)),[5,6]);
    assert.deepEqual(paths[0].samples,resumed.samples);
    console.log('PASS tracking via R, cancel, lost-frame correction, resume and separate manual paths');
    await reset();
    const variablePath=join(root,'tests/fixtures/index-test.mp4');
    await selectFile(variablePath);
    await page.waitForFunction(()=>document.querySelector('.frame-counter').textContent==='1 / 60');
    assert.equal(await text(first+' .quality'),'Indexed');
    await move(60);await move(13);await move(1);
    const accuracy=await page.evaluate(async bytes=>{
        const {Media}=await window.moduleFor('./lib/media.js');
        const m=new Media(1);const failed=[];
        try{
            await m.open(new File([new Uint8Array(bytes)],'index-test.mp4',{type:'video/mp4'}));
            const order=[...Array.from({length:60},(_,i)=>i),59,0,33,16,32,14,56,1,19,39,5,48,12,0];
            for(const n of order){
                const got=await m.seek(n);let visible=0;
                for(let i=0;i<6;i++)visible|=Number(m.ctx.getImageData(16+i*32,24,1,1).data[0]>128)<<i;
                const t=(n+Math.floor(n/3))/60;
                if(!got||visible!==n||m.frame(t)!==n||Math.abs(t-m.t)>.000001)failed.push({n,visible,t,actual:m.t});
            }
            return {count:m.count,exact:m.exact,failed};
        }finally{m.close();m.video.remove()}
    },Array.from(await readFile(variablePath)));
    assert.deepEqual(accuracy,{count:60,exact:true,failed:[]});
    console.log('PASS all 60 variable-rate frame IDs and 14 non-sequential seeks with B-frames');

    const portrait=join(root,'tests/fixtures/portrait.mp4');
    await selectFile(portrait);
    await page.waitForFunction(()=>document.querySelector('.dimensions').textContent.startsWith('96 × 192'));
    assert.equal(await text(first+' .quality'),'Indexed');await move(14);
    const readVisible=()=>page.evaluate(()=>{
        const scene=document.querySelector('.scene'),c=scene.getContext('2d');
        let n=0;
        for(let i=0;i<6;i++){
            const x=scene.width/2-scene.height/8,y=scene.height*(1-(16+32*i)/192);
            if(c.getImageData(x,y,1,1).data[0]>128)n|=1<<i;
        }
        return n;
    });
    assert.equal(await readVisible(),13);
    await cmd('playback-mode',first);await field('mode').selectOption('browser');await ok();
    await q('.video-layer',first).waitFor();
    assert.equal(await text(first+' .quality'),'Browser video');
    await key('ArrowRight');await frames(15);
    const nativePNG=await download(()=>cmd('png',first),'portrait.png');
    assert.equal(nativePNG.bytes.readUInt32BE(16),96);assert.equal(nativePNG.bytes.readUInt32BE(20),192);
    await menu('Video','playback-mode');await field('mode').selectOption('canvas');await ok();
    await q('.video-layer',first).waitFor({state:'detached'});assert.equal(await readVisible(),14);
    console.log('PASS portrait rotation metadata, presentation order and direct video fallback');
    await cmd('playback-mode',first);await field('mode').selectOption('software');await ok();
    await page.waitForFunction(()=>document.querySelector('.quality').textContent==='Wasm video',null,{timeout:25000});
    assert.equal(await readVisible(),14);await move(3);assert.equal(await readVisible(),2);
    await move(59);assert.equal(await readVisible(),58);
    await selectFile(join(root,'tests/fixtures/legacy.avi'));
    await page.waitForFunction(()=>document.querySelector('.file').textContent==='legacy.avi',null,{timeout:30000});
    assert.equal(await text(first+' .quality'),'Wasm video');
    await move(12);
    const aviFrame=await download(()=>cmd('png',first),'avi.png');
    assert.equal(aviFrame.bytes.readUInt32BE(16),192);
    const sw=await page.evaluate(async bytes=>{
        const {SoftwareVideo}=await window.moduleFor('./lib/software.js'),m=new SoftwareVideo(),errors=[];
        try{
            const info=await m.open(new File([new Uint8Array(bytes)],'variable.mp4'),1920,true);
            const order=[...Array.from({length:60},(_,i)=>i),59,0,33,16,32,14,56,1,19,39,5,48,12,0];
            for(const n of order){
                const frame=await m.read(info.times[n],.000002);
                const rgb=new Uint8Array(frame.pixels);let visible=0;
                for(let i=0;i<6;i++)visible|=Number(rgb[(24*192+16+32*i)*4]>128)<<i;
                if(visible!==n||Math.abs(frame.time-(n+Math.floor(n/3))/60)>.000001)errors.push([n,visible,frame.time]);
            }
            return errors;
        }finally{m.close()}
    },Array.from(await readFile(variablePath)));
    assert.deepEqual(sw,[]);
    console.log('PASS Wasm FFmpeg decoding, 74 VFR frame selections, portrait orientation and automatic legacy AVI fallback');
    await reset();
    await cmd('capture','#mainbar');
    assert.equal(await q('#camera-preview').evaluate(v=>v.srcObject),null);
    await q('.start-camera').click();
    await page.waitForFunction(()=>!document.querySelector('.record').disabled);
    assert.equal(await q('#camera-preview').evaluate(v=>v.srcObject.getAudioTracks().length),0);
    await q('.record').click();await page.waitForTimeout(900);
    const recorded=await download(()=>q('.record').click(),'capture.webm');
    assert.ok(recorded.bytes.length>1000);
    await page.waitForFunction(()=>document.querySelector('.file').textContent.startsWith('Capture-'),null,{timeout:18000});
    await key('ArrowRight');await frames(2);
    console.log('PASS synthetic camera access, silent recording, local download and replay',recorded.name);
    await reset();
    for(const [w,h] of [[1280,720],[1024,768],[820,1024],[412,850],[1440,900]]){
        await page.setViewportSize({width:w,height:h});
        await page.waitForTimeout(150);
        const bounds=await q('.scene',first).boundingBox();
        assert.ok(bounds?.width>200&&bounds?.height>110,'Player at '+w+' × '+h+' '+JSON.stringify(bounds));
        assert.ok((await q('[data-cmd=play]',first).boundingBox()).y<h);
    }
    console.log('PASS player viewport and transport at phone, tablet and desktop sizes');
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    console.log('PASS no browser errors or third-party network requests');
} catch(e){
    console.error('Last message:',await q('#toast').allTextContents(),'Dialog:',await q('dialog h2').allTextContents(),errors.slice(0,3));
    await page.screenshot({path:join(out,'failure.png')});throw e;
} finally {await ctx.close();await browser.close()}
