// SPDX-License-Identifier: GPL-2.0-only
import {strict as assert} from 'node:assert';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

const base=process.env.BASE_URL||'http://127.0.0.1:8708/';
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
try{
    for(const touch of [false,true]){
        const viewport=touch?{width:390,height:844}:{width:1366,height:830};
        const page=await browser.newPage({viewport,hasTouch:touch,isMobile:touch});
        page.setDefaultTimeout(15000);
        const q=s=>page.locator(s).first();
        const press=locator=>touch?locator.tap():locator.click();
        const errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
        const response=await page.goto(new URL('rastreio/',base).href,{waitUntil:'domcontentloaded',timeout:45000});
        assert.equal(response.status(),200);
        assert.equal(await q('html').getAttribute('lang'),'pt-BR');
        const video=q('video');
        await page.waitForFunction(()=>document.querySelector('video').readyState>=1);
        assert.deepEqual(await video.evaluate(v=>[v.videoWidth,v.videoHeight,v.duration,v.paused]),[864,1536,35,true]);
        // Play the browser's first choice, then explicitly try the fallback.
        for(const fallback of [false,true]){
            await video.evaluate(async(v,fallback)=>{
                if(fallback)v.src=v.querySelector('source[type="video/webm"]').src;
                v.muted=true;
                await v.play();
            },fallback);
            await page.waitForFunction(()=>document.querySelector('video').currentTime>.1);
            await video.evaluate(v=>v.pause());
            assert.equal(await video.evaluate(v=>Math.round(v.duration)),35);
        }
        const open=q('a.open');
        assert.ok(await open.evaluate(a=>a.getBoundingClientRect().bottom<=innerHeight));
        await press(q('summary'));
        assert.ok(await q('details ol').isVisible());
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        for(const file of ['tutorial.mp4','Joelho.kinovea.json']){
            const [download]=await Promise.all([page.waitForEvent('download'),press(q('a[download][href="./'+file+'"]'))]);
            const actual=await readFile(await download.path());
            const expected=await readFile(new URL('../site/rastreio/'+file,import.meta.url));
            assert.ok(actual.equals(expected),'Unexpected bytes in '+file);
        }
        // A deliberate example link must work even with the startup sample turned off.
        if(touch)await page.evaluate(()=>localStorage.setItem('kinovea-web-prefs','{"demo":false}'));
        await Promise.all([page.waitForURL(new URL('?example=joelho',base).href),press(open)]);
        await q('#startup').waitFor({state:'hidden',timeout:45000});
        assert.equal(await q('.frame-counter').textContent(),'49 / 300');
        assert.equal(await q('.speed').inputValue(),'15');
        assert.ok(await q('dialog').isHidden());
        const play=q('.deck [data-cmd="play"]');
        await press(play);
        await page.waitForFunction(()=>parseInt(document.querySelector('.frame-counter').textContent)<47);
        await press(play);
        await press(q('.deck [data-cmd="panel:tracks"]'));
        await q('.track-choice').selectOption({label:'Track 1'});
        assert.equal(await q('.track-count').textContent(),'49 positions');
        if(!touch){
            await q('.sample-time').selectOption('1');
            await page.waitForFunction(()=>document.querySelector('.frame-counter').textContent==='2 / 300');
            await q('#sidepanel [data-cmd="trim-track"]').click();
            await q('dialog button[type=submit]').click();
            await q('dialog').waitFor({state:'detached'});
            assert.equal(await q('.track-count').textContent(),'2 positions');
            await page.keyboard.press('Control+z');
            assert.equal(await q('.track-count').textContent(),'49 positions');
        }
        assert.deepEqual(errors,[]);
        await page.close();
        console.log('PASS tutorial, video formats, downloads and editable knee example on '+(touch?'touch':'desktop'));
    }
}finally{await browser.close()}
