// SPDX-License-Identifier: GPL-2.0-only
import {$,toast} from './ui.js?v=24656aab6ee1';

export async function job(a,d,label,body){
    if(a.job)throw new Error('Finish the current operation first.');
    a.pauseAll();
    const box=$('#progress');
    const state={stop:false,update:(done,total,note='')=>{
        $('span',box).textContent=label+'  '+done+' / '+total+(note?'  ·  '+note:'');
        $('progress',box).value=done/Math.max(1,total);
    }};
    a.job=state;d.busy=true;box.hidden=false;document.body.classList.add('busy');
    try{return await body(state)}
    finally{box.hidden=true;document.body.classList.remove('busy');a.job=null;d.busy=false;d.refresh();}
}
// Use a UTF-8 BOM for spreadsheet compatibility. Prevent text fields such as
// user comments or filenames from being treated as spreadsheet formulas.
function field(value){
    if(typeof value==='number')return Number.isFinite(value)?String(+value.toFixed(8)):'';
    let str=String(value??'');
    if(/^\s*[=+\-@]/.test(str))str="'"+str;
    return '"'+str.replaceAll('"','""')+'"';
}
export function csv(rows){return '\ufeff'+rows.map(row=>row.map(field).join(',')).join('\r\n')+'\r\n'}
export function tableRows(series){
    const {data,stride,names,units}=series;
    const rows=[names.map((n,i)=>n+' ('+units[i]+')')];
    for(let i=0;i<data.length;i+=stride)rows.push(Array.from(data.slice(i,i+stride)));
    return rows;
}
