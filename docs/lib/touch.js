// SPDX-License-Identifier: GPL-2.0-only
// Touchscreens don't expose native title tooltips. One gesture can also
// generate both a long press and a contextmenu event on Android.
import {$,clampToScreen} from './ui.js?v=070341bac533';

let blockUntil=0;
export function heldPress(){
    // Block only the compatibility click belonging to this gesture. A new
    // pointerdown (including the next tap on a menu item) clears this guard.
    blockUntil=performance.now()+1000;
}
export function bindControls(openTools){
    let active=null,lastTouch=null,fade,tipAnchor;
    const tip=document.createElement('div');
    tip.id='touch-tooltip';tip.hidden=true;tip.setAttribute('role','tooltip');
    document.body.append(tip);
    const hide=()=>{
        clearTimeout(fade);tip.hidden=true;
        if(tipAnchor?.getAttribute('aria-describedby')===tip.id)tipAnchor.removeAttribute('aria-describedby');
        tipAnchor=null;
    };
    // A modal dialog lives above the page's stacking contexts. Keep the
    // tooltip in the same top layer as the button that owns it.
    document.addEventListener('close',e=>{
        if(e.target.contains(tip)){hide();document.body.append(tip)}
    },true);
    function show(button){
        hide();
        if(!button.isConnected||!$('#menu').hidden)return;
        const label=(button.title||button.getAttribute('aria-label')||'')
            .replace(/ · Right-click or hold for more tools$/,'')
            .replace(/\s*\((?:Ctrl\+|Shift\+|Alt\+|F\d+|Esc|Home|End|Del|Insert|[A-Z]|[←→↑↓])[^)]*\)$/,'');
        if(!label)return;
        const parent=button.closest('dialog[open]')||document.body;
        if(tip.parentElement!==parent)parent.append(tip);
        tip.textContent=label;tipAnchor=button;button.setAttribute('aria-describedby',tip.id);
        if(button.classList.contains('sub')){
            const help=document.createElement('small');help.textContent='Hold for more tools';tip.append(help);
        }
        const r=button.getBoundingClientRect();
        tip.hidden=false;tip.style.left='0';tip.style.top='0';
        const x=r.left+(r.width-tip.offsetWidth)/2;
        const above=r.top-tip.offsetHeight-15;
        clampToScreen(tip,x,above>6?above:r.bottom+21,6);
    }
    const toolButton=b=>b.closest('.tool-group')?.querySelector('button.sub');
    function choose(g){
        if(!g||g.moved||g.held||!g.button.isConnected)return;
        g.held=true;heldPress();clearTimeout(g.hint);
        if(g.group){
            hide();
            // Showing an already open group must never toggle it off.
            const menu=$('#menu');
            if(menu.hidden||menu.anchor!==g.group)openTools(g.group);
        }else if(g.touch)show(g.button);
    }
    function clear(g){
        if(!g)return;
        clearTimeout(g.timer);clearTimeout(g.hint);
    }
    function finish(e,cancel=false){
        const g=active;
        if(!g||g.id!==e.pointerId)return;
        active=null;clear(g);
        if(g.held)heldPress();
        if(!g.touch)return;
        g.ended=performance.now();lastTouch=g;
        if(g.moved||cancel&&!g.held){hide();return;}
        if(!g.held)show(g.button);
        if(!tip.hidden)fade=setTimeout(hide,g.held?2200:1550);
    }
    // Capture before the outside-pointer handler. Some browsers follow a
    // touch with mouse events at the very same point, even after a hold.
    window.addEventListener('pointerdown',e=>{
        if(e.pointerType==='mouse'&&performance.now()<blockUntil&&lastTouch?.held&&
            e.sourceCapabilities?.firesTouchEvents!==false&&lastTouch.button.contains(e.target)){
            e.preventDefault();e.stopImmediatePropagation();return;
        }
        blockUntil=0;hide();
        if(active){clear(active);active=null}
        if(!e.isPrimary||e.button!==0)return;
        const b=e.target.closest('button[title],button[aria-label]');
        if(!b||b.closest('#menu')||b.matches('.handle'))return;
        const touch=e.pointerType==='touch'||e.pointerType==='pen',group=toolButton(b);
        if(!touch&&!group)return;
        const g=active={button:b,group,touch,id:e.pointerId,x:e.clientX,y:e.clientY,held:false,moved:false};
        if(touch){
            lastTouch=g;
            if(!b.closest('#menubar'))g.hint=setTimeout(()=>show(b),100);
        }
        g.timer=setTimeout(()=>choose(g),460);
    },true);
    document.addEventListener('pointermove',e=>{
        const g=active;if(!g||g.id!==e.pointerId||g.held||g.moved)return;
        if(Math.hypot(e.clientX-g.x,e.clientY-g.y)>10){
            g.moved=true;clear(g);hide();
        }
    },true);
    document.addEventListener('pointerup',e=>finish(e),true);
    document.addEventListener('pointercancel',e=>finish(e,true),true);
    document.addEventListener('click',e=>{
        if(performance.now()<blockUntil||active?.held){
            e.preventDefault();e.stopImmediatePropagation();
        }
    },true);
    document.addEventListener('contextmenu',e=>{
        const b=e.target.closest('button[title],button[aria-label]');
        if(!b)return;
        const g=active?.button===b?active:
            lastTouch?.button===b&&performance.now()-lastTouch.ended<950?lastTouch:null;
        const group=toolButton(b);
        if(!group&&e.pointerType!=='touch'&&!g?.touch)return;
        e.preventDefault();
        if(g){clear(g);choose(g)}
        else if(group){hide();openTools(group)}
    },true);
    window.addEventListener('keydown',()=>{blockUntil=0;hide()},true);
    window.addEventListener('blur',()=>{clear(active);active=null;hide()});
    const resize=()=>{hide();$('#menu').reposition?.()};
    window.addEventListener('resize',resize);
    window.visualViewport?.addEventListener('resize',resize);
    document.addEventListener('scroll',e=>{
        if(tipAnchor&&e.target.contains?.(tipAnchor))hide();
    },true);
}
