// SPDX-License-Identifier: GPL-2.0-only
import { dotnet } from '../_framework/dotnet.js?v=b3f4bcc53804';
export let E;
export async function startCore() {
    const version=new URL(import.meta.url).search;
    if(version){
        dotnet.withConfigSrc(new URL('../_framework/blazor.boot.json'+version,import.meta.url).href)
            .withResourceLoader((type,name,url)=>url.includes('?')?url:url+version);
    }
    const runtime=await dotnet.create();
    ({Engine:E}=await runtime.getAssemblyExports(runtime.getConfig().mainAssemblyName));
    // The signed result of the angle in the original Kinovea 0.8.16 fixture.
    if(Math.abs(E.Angle([224,205,298,256,224,155],1)+124.574196)>0.0001 ||
       E.Distance(0,0,3,4)!==5) throw new Error('Kinovea geometry self-test failed');
    return E;
}
export const clamp=(n,l,h)=>Math.max(l,Math.min(n,h));
export const num=(n,places=2)=>Number.isFinite(n)?n.toFixed(places):'—';
export const short=(n,digits=2)=>Number.isFinite(n)?Number(n.toFixed(digits)).toString():'—';
export const uid=()=>crypto.randomUUID?.() || 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{
    const v=crypto.getRandomValues(new Uint8Array(1))[0]%16;
    return (c==='x'?v:8|(v&3)).toString(16);
});
export const near=(a,b,eps=0.00001)=>Math.abs(a-b)<=eps;
export function formatTime(seconds,format='clock',fps=30){
    if(!Number.isFinite(seconds)) return '—';
    if(format==='seconds')return num(seconds,3);
    if(format==='milliseconds')return String(Math.round(seconds*1000))+' ms';
    if(format==='frames')return String(Math.round(seconds*fps));
    const all=Math.abs(Math.round(seconds*1000)), sec=Math.floor(all/1000), min=Math.floor(sec/60);
    const f=n=>String(n).padStart(2,'0');
    return (seconds<-.0005?'−':'')+(min>=60?f(Math.floor(min/60))+':':'')+f(min%60)+':'+f(sec%60)+'.'+String(all%1000).padStart(3,'0');
}
export const copy=v=>structuredClone(v);
export const at=(p,i)=>p.slice(2*i,2*i+2);
export const setAt=(p,i,xy)=>p.splice(i*2,2,...xy);
export const points=p=>Array.from({length:Math.floor(p.length/2)},(_,i)=>at(p,i));
export function waitEvent(target,event,ms=12000) {
    return new Promise((resolve,reject)=>{
        const clear=()=>{clearTimeout(timer);target.removeEventListener(event,ok); target.removeEventListener('error',bad);};
        const ok=e=>{clear();resolve(e)};
        const bad=()=>{clear();reject(new Error(target.error?.message||'The browser could not read this file.'))};
        const timer=setTimeout(()=>{clear();reject(new Error('Timed out waiting for '+event))},ms);
        target.addEventListener(event,ok,{once:true});target.addEventListener('error',bad,{once:true});
    });
}
export function suggestName(s) {return String(s||'analysis').replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').slice(0,120);}
export function download(name,data,type='application/octet-stream'){
    const url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));
    const a=document.createElement('a');
    a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
}
export const pauseTick=(ms=0)=>new Promise(resolve=>setTimeout(resolve,ms));
