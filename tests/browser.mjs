// Use only the generated demo and repository fixtures. Chrome uses an isolated
// profile and synthetic camera and audio devices for this test.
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
const frames=async(n,slot=0)=>page.waitForFunction(([slot,n])=>document.querySelectorAll('.frame-counter')[slot].textContent.split(' /')[0]===String(n),[slot,n]);
const download=async (fn,save)=>{
    const [file]=await Promise.all([page.waitForEvent('download',{timeout:45000}),fn()]);
    const path=join(out,save||file.suggestedFilename());await file.saveAs(path);
    const bytes=await readFile(path);assert.ok(bytes.length>0,'Empty download '+path);return {path,bytes,name:file.suggestedFilename()};
};
const start=async()=>{
    await page.goto(base,{waitUntil:'domcontentloaded',timeout:45000});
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
    const result=await page.evaluate(async()=>{
        const {E}=await import('./lib/core.js'),{frame}=await import('./lib/media.js');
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
        const {readKva,writeKva}=await import('./lib/kva.js');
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
            const {readKva,writeKva}=await import('./lib/kva.js');
            const meta={w:848,h:480,duration:15,fps:60,count:900,name:'fixture.mp4'};
            const d=readKva(text,meta),round=readKva(writeKva(d,false),meta,false);
            return [round.keys.length,round.shapes.length,round.shapes.reduce((n,s)=>n+s.samples.length,0)];
        },source));
    }
    assert.deepEqual(legacy,[[1,1,0],[0,0,0],[9,20,9]]);
    console.log('PASS all three legacy Kinovea fixtures',legacy);




    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    console.log('PASS no browser errors or third-party network requests');
} catch(e){
    console.error('Last message:',await text('#toast'),'Dialog:',await q('dialog h2').allTextContents(),errors.slice(0,3));
    await page.screenshot({path:join(out,'failure.png')});throw e;
} finally {await ctx.close();await browser.close()}
