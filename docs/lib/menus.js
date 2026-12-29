// SPDX-License-Identifier: GPL-2.0-only
import {btn,menu,$,icon} from './ui.js?v=070341bac533';
import {title,groups,trackable,modes,quads,angleTools} from './model.js?v=070341bac533';
import {barTool,toolIcon} from './layout.js?v=070341bac533';

export const menuNames=['File','Edit','View','Image','Video','Tools','Options','Help'];
export function entries(a,d,which){
    const s=d.shape,r=!!d.ready,dual=a.dual,sel=!!s;
    const open=['open','Open video…','folder','Ctrl+O'],load=['load','Load annotations…','file-up','Ctrl+L',!r];
    const snap=['png','Save current image…','image-down','Ctrl+Shift+S',!r];
    const outputs=[snap,['copy-image','Copy image','clipboard','Ctrl+Shift+C',!r],['key-images','Export key images…','snapshot','',!r],
        ['movie','Export video…','movie','',!r||d.media.image],
        dual&&['both-png','Save comparison image…','image-down','',!a.decks.every(s=>s.ready)],
        dual&&['both-movie','Export comparison video…','movie','',!a.decks.every(s=>s.ready)||a.decks.every(s=>s.media.image)],
        ['csv','Export to spreadsheet…','table','',!r],
        ['trc','Export trajectory data…','route','',!r],['srt','Export subtitles…','file-text','',!r]];
    const capture=['capture','One capture screen','video'];
    const speed=['timing','Configure video timing…','timer','',!r||d.media.image];
    const edit=[['cut','Cut drawing','scissors','Ctrl+X',!sel],['copy','Copy drawing','copy','Ctrl+C',!sel],
        ['paste','Paste drawing','clipboard-paste','Ctrl+V',!a.clipboard||!r],['delete','Delete drawing','trash-2','Del',!sel]];
    const kin=[['linear','Linear kinematics…','chart-spline','',!r],['angular','Angular kinematics…','activity','',!r],
        ['scatter','Scatter diagram…','chart-scatter','',!r],['angle-angle','Angle-angle diagram…','chart-scatter','',!r]];
    const calibration=[['cal-tool','Calibrate a line…','ruler','',!r],['plane-tool','Calibrate a plane…','Plane','',!r],
        ['coordinates','Coordinate system','move-3d','',!r,d.doc?.coordinates],
        ['axes-settings','Configure coordinate system…','settings-2','',!r],['set-origin','Place coordinate origin','crosshair','',!r],['reset-cal','Reset calibration','rotate-ccw','',!r||d.doc?.cal.kind==='pixels']];
    const panels=[['panel:keys','Key images','bookmark','',!r],['panel:objects','Drawings','layers','',!r],['panel:tracks','Tracking','activity','',!r]];
    switch(which){
        case 'File':return [open,['folder','Open folder…','folder-open'],['demo','Open sample video','bike'],'-',load,
            ['save','Save annotations (.kva)','save','Ctrl+S',!r],['save-as','Save annotations as…','save-all','',!r],
            ['project','Save web project…','file-json-2','',!r],'-',...outputs,'-',['close','Close','x','Ctrl+F4',!r]];
        case 'Edit':return [['undo','Undo','undo','Ctrl+Z',!d.undoStack.length],['redo','Redo','redo','Ctrl+Y',!d.redoStack.length],
            '-',...edit,'-',['key','Add key image','key','Insert',!r],['delete-key','Delete key image','trash-2','Ctrl+Del',!d.key],
            ['properties','Drawing properties…','settings-2','',!s],['clear','Clear annotations…','trash-2','',!r]];
        case 'View':return [['explorer','File explorer','explorer','',false,!a.explorer.hidden],['full','Full screen','fit','F11'],'-',
            ['one','One playback screen','monitor','',false,!dual],['two','Two playback screens','columns-2','',false,dual],
            capture,['swap','Invert screens','arrow-left-right','',!dual],['joint','Show common controls','panel-bottom','',!dual,!a.joint.hidden],'-',
            ...panels,['panel','Show side panel','panel-right','',false,!a.sidebar.hidden],['visibility','Show drawings','eye','',!r,!d.hideDrawings]];
        case 'Image':return [['adjust','Image format and adjustments…','sliders-horizontal','',!r],['rotate','Rotate 90° clockwise','rotate-cw','',!r],
            ['counter-rotate','Rotate 90° counterclockwise','rotate-ccw','',!r],['mirror','Mirror','flip-horizontal','',!r,d.doc?.view.mirror],
            ['restore-image','Reset image adjustments','rotate-ccw','',!r],
            ['stabilization','Image stabilization…','crosshair','',!r||!d.doc.shapes.some(s=>s.type==='Track'&&s.samples.length>1),!!d.doc?.stabilization],'-',
            ['zoom-in','Zoom in','zoom-in','Ctrl++',!r],['zoom-out','Zoom out','zoom-out','Ctrl+−',!r],['zoom-fit','Fit to screen','maximize','Esc',!r],snap];
        case 'Video':return [speed,['playback-mode','Playback mode…','film','',!r||d.media.image],['overview','Overview…','grid-3x3','',!r],['kinogram','Kinogram…','grid-3x3','',!r||d.media.image],['reverse','Reverse','rewind','',!r,d.reverse],
            ['loop','Loop','repeat','',!r,d.loop],['pause-keys','Pause on key images','circle-pause','',!r,a.pauseOnKey],'-',
            ['goto','Go to frame…','scan-line','G',!r],['zero','Set time origin','pin','',!r],['reset-zero','Reset time origin','rotate-ccw','',!r],'-',
            ['in','Set start of working zone','zin','I',!r],['out','Set end of working zone','zout','O',!r],
            ['reset-zone','Reset working zone','reset-zone','',!r],['lock','Lock working zone','lock','',!r,d.doc?.locked]];
        case 'Tools':return [['models','Observational reference…','HumanModel','',!r],['tool:Track','Track path','track','R',!r],
            ['tool:ChronoMulti','Stopwatch','ChronoMulti','C',!r],['tool:Cadence','Cadence','activity','F7',!r],'-',...calibration,'-',...kin];
        case 'Options':return [['style','Color profile…','palette','',!r],['time-format','Time format…','timer'],
            ['timecode','Display timecode','clock-3','',!r,a.timecode],['defaults','Preferences…','settings'],['project','Save workspace…','save-all','',!r]];
        case 'Help':return [['help','Using Kinovea Web','book-open','F1'],['shortcuts','Keyboard shortcuts','keyboard','?'],
            ['manual','Kinovea reference manual','external-link'],['source','Source and license','git-fork'],['about','About Kinovea Web','info']];
        case 'export':return [...outputs,'-',['save','Save annotations (.kva)','save','Ctrl+S',!r],['project','Save web project…','file-json-2','',!r]];
        case 'file-menu':return [open,load,['demo','Open sample video','bike'],'-',speed,['close','Close video','x','',!r]];
    }
}
export function context(a,d,e,hit,p){
    const s=d.shape;
    const common=[['key','Add key image','key','Insert'],['panel:keys','Key images…','bookmark'],
        ['zero','Set time origin here','pin'],['in','Set start of working zone','zin'],['out','Set end of working zone','zout'],
        ['timing','Configure video timing…','timer','',d.media.image],'-',['visibility','Show drawings','eye','',false,!d.hideDrawings],
        ['paste','Paste drawing','clipboard-paste','Ctrl+V',!a.clipboard],['copy-image','Copy image','clipboard','Ctrl+Shift+C'],['png','Save current image…','image-down']];
    const items=s?[s.name,['properties','Configuration…','settings-2'],['style','Color profile…','palette'],
        modes(s).length&&['show-measure','Display measurement','ruler','',false,s.show],
        ['always','Always visible','eye','',false,s.scope==='all'],['lock-shape','Lock drawing','lock','',false,s.locked],'-',
        s.type==='Line'&&['calibrate','Calibrate measure…','ruler'],
        ['Plane','Grid','Rectangle'].includes(s.type)&&['calibrate','Calibrate plane…','Plane'],
        trackable(s.type)&&['track-selected',s.type==='Track'?'Track this point…':'Track drawing…','track','',d.media.image||s.locked],
        ['Track','CrossMark'].includes(s.type)&&['manual-track','Mark manually','pin','',d.media.image||s.locked],
        ['track-path','New track here…','crosshair','',d.media.image],['frame-point','Add position at this frame','pin','',s.locked],
        s.samples.length>1&&['trim-track','Delete end of track…','trash-2','',s.locked||d.t>=s.samples.at(-1).t],
        s.samples.length>1&&[angleTools.includes(s.type)?'angular':'linear','Kinematics…','activity'],
        s.type==='Track'&&s.samples.length>1&&['stabilize-track','Stabilize on this track','crosshair','',false,d.doc.stabilization===s.id],
        s.type==='Counter'&&['chrono','Count event','Counter','F5'],s.type==='Cadence'&&['cadence','Mark beat','activity','F7'],
        s.type==='ChronoMulti'&&['chrono','Start / stop','timer','F5'],s.type==='ChronoMulti'&&['split','Split','timer','F6'],
        '-',['cut','Cut','scissors','Ctrl+X'],['copy','Copy','copy','Ctrl+C'],['duplicate','Duplicate','copy-plus'],['delete','Delete','trash-2','Del']]:
        [['track-path','Track path','track','',d.media.image],['place-origin','Set coordinate origin','move-3d'],
        ['cal-tool','Calibrate a line…','ruler'],['plane-tool','Calibrate a plane…','Plane'],'-',...common];
    d.currentHandle=hit?.index||0;
    menu(null,items,k=>a.action(k,d,null,p),{x:e.clientX,y:e.clientY});
}
export function subtools(d,b){
    const i=Number(b.dataset.group),g=groups[i];if(!g||g.length<=1)return;
    menu(b,g.map(t=>[t,title(t),toolIcon(t),'',false,d.tool===t]),type=>{
        const group=b.closest('.tool-group')||b;
        group.outerHTML=barTool(type,i,true);d.setTool(type);
    },{above:true});
}
