// SPDX-License-Identifier: GPL-2.0-only
// Exercise the actual touchscreen path in Chromium, including the additional
// contextmenu Android dispatches during a sustained touch.
import {chromium} from 'playwright-core';
import {strict as assert} from 'node:assert';
const base=process.env.BASE_URL||'http://127.0.0.1:8708/';
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
try{
    const ctx=await browser.newContext({viewport:{width:412,height:846},deviceScaleFactor:2.625,hasTouch:true,isMobile:true});
    const page=await ctx.newPage();page.setDefaultTimeout(8000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const q=s=>page.locator(s).first();
    const tool=t=>q('.deck[data-slot="0"] .drawbar [data-cmd="tool:'+t+'"]');
    const menu=q('#menu'),tip=q('#touch-tooltip');
    await page.goto(base,{waitUntil:'domcontentloaded',timeout:45000});
    await q('#startup').waitFor({state:'hidden',timeout:45000});
    const driver=await ctx.newCDPSession(page);
    const finger=(type,x,y)=>driver.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1,radiusX:4,radiusY:4}]});
    const center=async b=>{
        await b.scrollIntoViewIfNeeded();
        const r=await b.boundingBox();
        return [r.x+r.width/2,r.y+r.height/2];
    };
    const hold=async(b,duplicate=true)=>{
        const [x,y]=await center(b);
        await finger('touchStart',x,y);
        await page.waitForTimeout(180);
        if(await b.getAttribute('title'))assert.ok(await tip.isVisible());
        await page.waitForTimeout(440);
        if(duplicate)await b.dispatchEvent('contextmenu',{pointerType:'touch',clientX:x,clientY:y,button:2});
        await page.waitForTimeout(280);
        await finger('touchEnd');await page.waitForTimeout(220);
    };
    await tool('pointer').tap();assert.ok(await tip.isVisible());
    assert.match(await tip.innerText(),/Move or select/);
    await hold(q('.deck [data-cmd=play]'));
    assert.match(await tip.innerText(),/Play/);
    assert.equal(await q('.frame-counter').textContent(),'1 / 300');
    await page.waitForTimeout(2250);assert.ok(await tip.isHidden());
    console.log('PASS touch labels on tap and hold, no unintended activation and automatic dismissal');
    for(const [group,item] of [['Line','Circle'],['Circle','Polyline'],['Angle','Goniometer'],['HumanModel','Bikefit']]){
        await hold(tool(group));
        assert.ok(await menu.isVisible(),'hold '+group);
        assert.equal(await tool(group).getAttribute('aria-expanded'),'true');
        const r=await menu.boundingBox();
        assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=412&&r.y+r.height<=846);
        await q('#menu [data-item="'+item+'"]').tap();
        assert.ok(await menu.isHidden());
        assert.equal(await tool(item).getAttribute('aria-pressed'),'true');
    }
    console.log('PASS four long presses, native duplicate contextmenu handling, scrolled menus and selection');
    const arrow=tool('Bikefit').locator('..').locator('button.tool-options');
    await arrow.tap();
    assert.equal(await arrow.getAttribute('aria-expanded'),'true');
    assert.ok(await menu.isVisible());
    await page.waitForTimeout(650);
    assert.ok(await menu.isVisible());
    await q('#menu [data-item="HumanModel"]').tap();
    assert.equal(await tool('HumanModel').getAttribute('aria-pressed'),'true');
    await hold(tool('HumanModel'));
    // A second context event (with no pointerType) and a compatibility
    // click with detail zero must not close a menu or select a tool.
    await tool('HumanModel').dispatchEvent('contextmenu',{button:2});
    await tool('HumanModel').dispatchEvent('click',{detail:0});
    assert.ok(await menu.isVisible());
    await q('#menu [data-item="Bikefit"]').tap();
    assert.equal(await tool('Bikefit').getAttribute('aria-pressed'),'true');
    console.log('PASS direct arrow, repeated Human model holds, late context menu and compatibility click');
    await tool('pointer').tap();
    await hold(q('.scene'));assert.ok(await menu.isVisible());
    assert.ok(await q('#menu [data-item=properties]').isVisible());
    await page.touchscreen.tap(13,240);assert.ok(await menu.isHidden());
    const b=tool('Pencil'),[x,y]=await center(b);
    await finger('touchStart',x,y);await finger('touchMove',x-45,y);await finger('touchMove',x-100,y);
    await page.waitForTimeout(660);await finger('touchEnd');
    assert.ok(await tip.isHidden());assert.ok(await menu.isHidden());
    assert.equal(await tool('pointer').getAttribute('aria-pressed'),'true');
    console.log('PASS long press on the drawing, tap outside to dismiss and horizontal scroll cancellation');
    assert.deepEqual(errors,[]);
}finally{await browser.close()}
