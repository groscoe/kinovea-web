// SPDX-License-Identifier: GPL-2.0-only
import {desktop} from './catalog.js?v=b3f4bcc53804';
import {symbols} from './icons.js?v=b3f4bcc53804';
import {clamp} from './core.js?v=b3f4bcc53804';
export const $=(q,r=document)=>r.querySelector(q);
export const $$=(q,r=document)=>Array.from(r.querySelectorAll(q));
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function icon(name,cls='') {
    if(desktop[name])return `<img class="native ${cls}" src="./assets/desktop/${desktop[name]}" alt="" draggable="false">`;
    return `<svg class="icon ${cls}" aria-hidden="true" viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke="currentColor">${symbols[name]||symbols['circle']}</svg>`;
}
export function btn(action,title,symbol,label='',cls='',attrs=''){
    return `<button type="button" data-cmd="${esc(action)}" title="${esc(title)}" aria-label="${esc(title)}" class="${cls}" ${attrs}>${symbol?icon(symbol):''}${label?`<span>${esc(label)}</span>`:''}</button>`;
}
export function options(items,value){
    return items.map(item=>{
        const [v,label]=Array.isArray(item)?item:[item,item];
        return `<option value="${esc(v)}" ${String(value)===String(v)?'selected':''}>${esc(label)}</option>`;
    }).join('');
}
let timer;
export function toast(message,delay=3600){
    clearTimeout(timer);const t=$('#toast'); t.textContent=message;t.hidden=false;
    timer=setTimeout(()=>{t.hidden=true},delay);
}
export function report(e) {console.error(e);toast(e.message||String(e),6500);}
export const attempt=f=>(...args)=>Promise.resolve().then(()=>f(...args)).catch(report);
export function clampToScreen(el,x,y,gap=3){
    const vp=window.visualViewport,left=vp?.offsetLeft||0,top=vp?.offsetTop||0;
    const w=vp?.width||innerWidth,h=vp?.height||innerHeight;
    el.style.left=clamp(x,left+gap,Math.max(left+gap,left+w-el.offsetWidth-gap))+'px';
    el.style.top=clamp(y,top+gap,Math.max(top+gap,top+h-el.offsetHeight-gap))+'px';
}
export function menuHide(){
    const m=$('#menu');
    m.hidden=true; m.replaceChildren();m.onclick=null;m.reposition=null;m.anchor=null;
    for(const b of $$('button[aria-expanded="true"]'))b.setAttribute('aria-expanded','false');
}
export function menu(anchor,items,callback,{x,y,above=false}={}){
    const menu=$('#menu'); const old=menu.anchor;
    if(!menu.hidden&&anchor&&anchor===old){
        // A long press may reach us as both a timer and a native context
        // event. Opening a tool list twice must leave the same list open.
        if(!anchor.matches('button.sub'))menuHide();
        return;
    }
    menuHide();
    menu.anchor=anchor;
    menu.innerHTML=items.filter(Boolean).map(i=>{
        if(i==='-')return '<hr>';
        if(typeof i==='string')return '<h4>'+esc(i)+'</h4>';
        const [key,title,glyph,shortcut,disabled,selected]=i;
        return `<button type="button" role="menuitem" data-item="${esc(key)}" ${disabled?'disabled':''} class="${selected?'marked':''}"><i>${selected?icon('check'):glyph?icon(glyph):''}</i><span>${esc(title)}</span><kbd>${esc(shortcut)}</kbd></button>`;
    }).join('');
    menu.hidden=false;menu.style.left='0px';menu.style.top='0px';menu.style.maxHeight='';
    menu.scrollTop=0;
    const tip=$('#touch-tooltip');if(tip)tip.hidden=true;
    anchor?.setAttribute('aria-expanded','true');
    anchor?.closest('.tool-group')?.querySelector('.tool-options')?.setAttribute('aria-expanded','true');
    menu.reposition=()=>{
        // Android can rotate or expand its browser chrome mid-gesture.
        // Recompute the available space without replacing the menu items.
        const vp=window.visualViewport,top=vp?.offsetTop||0,height=vp?.height||innerHeight;
        const r=anchor?.getBoundingClientRect(),scroll=menu.scrollTop;
        const before=r?r.top-top:0,after=r?top+height-r.bottom:0;
        const fit=above&&before>155&&before>after?before-12:height-6;
        menu.style.maxHeight=Math.max(32,fit)+'px';
        menu.scrollTop=scroll;
        let yy=y??(above?r.top-menu.offsetHeight-4:r.bottom+3);
        if(anchor&&above&&yy<top&&after>before)yy=r.bottom+4;
        clampToScreen(menu,x??r.left,yy);
    };
    menu.reposition();
    menu.onclick=attempt(e=>{const b=e.target.closest('[data-item]'); if(!b)return;
        menuHide();return callback(b.dataset.item);
    });
}
document.addEventListener('pointerdown',e=>{
    const menu=$('#menu');
    const anchor=menu?.anchor?.closest('.tool-group')||menu?.anchor;
    if(menu&&!menu.hidden&&!menu.contains(e.target)&&!anchor?.contains(e.target)){
        menuHide();
        if(e.pointerType==='touch'&&e.target.matches('.scene')){
            e.preventDefault();e.stopImmediatePropagation();
        }
    }
},true);
document.addEventListener('keydown',e=>{
    const m=$('#menu'); if(!m||m.hidden)return;
    if(e.key==='Escape'||e.key==='Tab'){
        const anchor=m.anchor;
        if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();}
        menuHide();anchor?.focus({preventScroll:true});return;
    }
    if(m.contains(e.target)&&(e.key==='Enter'||e.key===' ')){
        // Let the native button click run without also starting playback.
        e.stopImmediatePropagation();return;
    }
    if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
        e.preventDefault();e.stopImmediatePropagation();
        const buttons=$$('button:not(:disabled)',m);
        const i=buttons.indexOf(document.activeElement);
        const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:
            e.key==='ArrowUp'?(i<=0?buttons.length-1:i-1):(i+1)%buttons.length;
        buttons[next]?.focus();
    }
},true);

export function dialog(title,content,{ok='OK',cancel='Cancel',wide=false,onOpen,validate}={}){
    menuHide();
    const d=document.createElement('dialog');
    d.className=wide?'wide':'';
    d.innerHTML=`<form method="dialog"><header><h2>${esc(title)}</h2><button type="button" aria-label="Close dialog" class="close">${icon('x')}</button></header><section>${content}</section><p class="dialog-error" role="alert" hidden></p><footer>${cancel?`<button type="button" class="cancel">${esc(cancel)}</button>`:''}<button class="primary" type="submit">${esc(ok)}</button></footer></form>`;
    document.body.append(d);
    let result=null;
    const form=$('form',d);
    $('.close',d).onclick=()=>d.close();
    if(cancel) $('.cancel',d).onclick=()=>d.close();
    form.onsubmit=e=>{
        e.preventDefault();
        const data=Object.fromEntries(new FormData(form));
        const error=validate?.(data,d);
        if(error){const msg=$('.dialog-error',d);msg.hidden=false;msg.textContent=error;return;}
        result=data;d.close();
    };
    return new Promise(resolve=>{
        d.onclose=()=>{d.remove();resolve(result)};
        d.showModal();onOpen?.(d);
        const a=$('[autofocus]',d); if(a){a.focus(); a.select?.()}
    });
}
export const ask=(title,message,ok='OK')=>dialog(title,`<p>${esc(message)}</p>`,{ok});
export const field=(name,label,value,type='text',props='')=>`<label class="field"><span>${esc(label)}</span><input type="${type}" name="${esc(name)}" value="${esc(value)}" ${props}></label>`;
export const choice=(name,label,items,value)=>`<label class="field"><span>${esc(label)}</span><select name="${esc(name)}">${options(items,value)}</select></label>`;
export const checkbox=(name,label,checked)=>`<label class="check"><input type="checkbox" name="${esc(name)}" ${checked?'checked':''}> ${esc(label)}</label>`;
