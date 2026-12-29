// SPDX-License-Identifier: GPL-2.0-only
import {btn,icon,esc} from './ui.js?v=d650e525c07c';
import {groups,title} from './model.js?v=d650e525c07c';
import {desktop} from './catalog.js?v=d650e525c07c';
export const toolIcon=type=>desktop[type]?type:({
    ArrowSquiggly:'spline',ArrowPolyline:'arrow-up-right',ArrowPolylineDash:'arrow-up-right',ArrowPolylineSquiggly:'spline',
    Polyline:'route',Polygon:'spline',Spotlight:'sun',Sticker:'smile',NumberSequence:'list-ordered',HorizontalDistance:'move-horizontal',
    TimeSegment:'hourglass',AngleToHorizontal:'Angle',AngleToVertical:'Angle',Goniometer:'Angle',Cadence:'activity',
    Track:'track',Calibration:'ruler',Origin:'move-3d',Canis:'dog'
}[type]||'person-standing');
export const keyboardHint={Line:'L',Angle:'A',Pencil:'P',CrossMark:'M',Label:'T',Track:'R',Arrow:'W',ChronoMulti:'C'};
export function barTool(type,index,sub=false){
    const popup='aria-haspopup="menu" aria-controls="menu" aria-expanded="false"';
    const label=title(type)+(keyboardHint[type]?' ('+keyboardHint[type]+')':'');
    const tool=btn('tool:'+type,label+(sub?' · Right-click or hold for more tools':''),toolIcon(type),'','tool'+(sub?' sub':''),
        `data-group="${index}" aria-pressed="false" ${sub?popup:''}`);
    if(!sub)return tool;
    const arrow=btn('tool-menu','More tools · '+title(type),'chevron-down','','tool-options',popup);
    return '<div class="tool-group">'+tool+arrow+'</div>';
}
export function shellToolbar(){
    return [
        btn('explorer','Show or hide file explorer','explorer'),
        btn('open','Open video… (Ctrl+O)','folder','Open','labeled'),
        btn('save','Save annotations (Ctrl+S)','save','Save','labeled'),
        btn('load','Load annotations…','file-up'),
        '<i class="split"></i>',btn('undo','Undo (Ctrl+Z)','undo'),btn('redo','Redo (Ctrl+Y)','redo'),'<i class="split"></i>',
        btn('one','One playback screen','monitor','', 'view-mode'),btn('two','Two playback screens','columns-2','', 'view-mode'),
        btn('swap','Invert screens','arrow-left-right'),btn('capture','Open a capture screen','video','Capture','labeled'),
        '<i class="split"></i>',
        btn('rotate','Rotate image clockwise','rotate-cw'),btn('mirror','Mirror image','flip-horizontal'),
        btn('adjust','Adjust image…','sliders-horizontal'),
        '<i class="split"></i>',btn('zoom-out','Zoom out (Ctrl+−)','zoom-out'),
        btn('zoom-fit','Fit image in screen (Esc)','maximize','Fit','labeled'),
        btn('zoom-in','Zoom in (Ctrl++)','zoom-in'),
        btn('full','Full screen (F11)','fit'),
        '<b class="spacer"></b>',btn('export','Export…','download','Export','labeled export-btn'),
        btn('shortcuts','Keyboard shortcuts (?)','keyboard')
    ].join('');
}
export function deckLayout(slot){
    const id=slot===0?'A':'B';
    const btns=groups.map((g,i)=>barTool(g[0],i,g.length>1)).join('');
    return `<div class="deck-info">
        <button data-cmd="file-menu" class="file-title"><i class="deck-letter">${id}</i>${icon('film')}<strong class="file">Playback screen</strong>${icon('chevron-down')}</button>
        <span class="dimensions"></span><span class="clip-fps"></span><button type="button" data-cmd="playback-mode" class="quality" aria-label="Playback mode"></button>
        <b class="spacer"></b>
        ${btn('mute','Toggle sound','volume-x')}
        ${btn('panel','Show or hide side panel','panel-right')}
        ${btn('close','Close video (Ctrl+F4)','x')}
    </div>
    <div class="deck-info track-strip" hidden>
        <strong class="track-status" role="status"></strong>
        ${btn('track-selected','Track the selected point…','track','Track…','primary')}
        ${btn('manual-track','Mark a point on each frame','pin','Manual')}
        ${btn('linear','Linear kinematics…','chart-spline')}
        ${btn('track-done','Finish tracking','check','Done')}
    </div>
    <div class="image-viewport" tabindex="0" aria-label="Playback screen ${id}. Right-click for measurements and tracking.">
        <canvas class="scene" aria-label="Video and annotations"></canvas>
        <canvas class="track-loupe" width="264" height="264" aria-hidden="true" hidden></canvas>
        <div class="empty">
          <div>${icon('film')}<h2>Playback screen ${id}</h2><p>Drop a video or image here</p>
          <div class="button-row">${btn('open','Open video…','folder','Open video','primary')}${btn('demo','Load sample video','bike','Sample')}</div></div>
        </div>
        <div class="overlay-tag" hidden></div>
    </div>
    <div class="deck-controls">
      <div class="drawbar" role="toolbar" aria-label="Drawings toolbar">
        ${btn('tool:pointer','Move or select a drawing (Esc)','pointer','','tool')}
        <i class="split"></i>
        ${btn('key','Add key image (Insert)','key')+btn('panel:keys','Key images and comments','notes')}
        <i class="split"></i>${btns}
        <i class="split"></i>
        ${barTool('Magnifier',-1)+barTool('Track',-2)}
        ${btn('tool:Calibration','Calibrate a line','ruler','','tool')}
        ${btn('style','Color profile and drawing style','palette','','style-btn')}
        ${btn('visibility','Show or hide drawings','eye')}
        <b class="spacer"></b>
        ${btn('panel:objects','Drawings list','layers')+btn('panel:tracks','Tracking and measurements','chart-spline')}
      </div>
      <div class="workrow">
        <div class="wz-tools">
          ${btn('zero','Set time origin to current frame','map-pin','','setzero')}
          ${btn('lock','Lock or unlock working zone','lock-open')}
          ${btn('in','Set start of working zone (I)','zin')}
          ${btn('out','Set end of working zone (O)','zout')}
          ${btn('reset-zone','Reset working zone','reset-zone')}
        </div>
        <div class="zone" aria-label="Working zone">
          <div class="zone-bg"><div class="zone-fill"></div></div>
          <button type="button" aria-label="Working zone start" class="handle start" data-edge="start"></button>
          <button type="button" aria-label="Working zone end" class="handle end" data-edge="end"></button>
        </div>
        <div class="wz-caption"><span>Working zone</span><span>Start <b class="zstart"></b></span>
        <span>Duration <b class="zdur"></b></span><span>End <b class="zend"></b></span></div>
      </div>
      <div class="seekrow">
        <div class="seekbar">
          <div class="markers"></div>
          <input type="range" min="0" step="1" max="100" value="0" class="timeline" aria-label="Timeline">
        </div>
        <div class="time-fields">
          <button class="current" data-cmd="goto" title="Go to frame or time…">Position <strong>00:00.000</strong></button>
          <span class="frame-counter"></span>
          <span class="speed-label">Speed</span>
          ${btn('slower','Reduce speed by 10% (↓)','minus')}
          <input type="range" min="0" max="200" value="100" step="1" aria-label="Playback speed" class="speed">
          ${btn('faster','Increase speed by 10% (↑)','plus')}
          <button class="speed-num" data-cmd="speed-normal" title="Restore nominal playback speed">100%</button>
        </div>
      </div>
      <div class="transport">
        <div class="transport-keys">
          ${btn('first','First frame (Home)','first')+btn('prev','Previous frame (←)','prev')}
          ${btn('play','Play / pause (Space)','play','','play-button')}
          ${btn('next','Next frame (→)','next')+btn('last','Last frame (End)','last')}
          ${btn('loop','Loop working zone','repeat')+btn('reverse','Reverse playback','rewind')}
          <i class="split"></i>
          ${btn('prev-key','Previous key image (Ctrl+←)','chevrons-left')+btn('next-key','Next key image (Ctrl+→)','chevrons-right')}
        </div>
        <b class="spacer"></b>
        <div class="exports">
          ${btn('png','Save current image (Ctrl+Shift+S)','image-down')+btn('key-images','Export key images','snapshot')}
          ${btn('movie','Export video…','movie')+btn('csv','Export to spreadsheet…','table')}
        </div>
      </div>
    </div>`;
}
export function panelLayout(){
    return `<div class="sidebar-top"><strong>Analysis</strong>${btn('panel','Hide side panel','x')}</div>
    <div class="tabs">${btn('panel:keys','Key images','bookmark','Key images')+btn('panel:objects','Drawings','layers','Drawings')+btn('panel:tracks','Tracking','activity','Tracking')}</div>
    <div class="sidebar-content"></div>`;
}
export function syncLayout(){
    return `<div class="joint-actions">
       <strong>Synchronization</strong>
       ${btn('sync-set','Synchronize the current frames','sync','Synchronize')}
       ${btn('sync-lock','Link or unlink playback','link','Linked')}
       ${btn('sync-goto','Jump to synchronization points (F8)','pin','Go to sync')}
       ${btn('merge','Superimpose screens (F9)','layers','Overlay')}
       <label class="alpha-control">Opacity <input type="range" aria-label="Overlay opacity" id="alpha" min="0" max="100" value="50"></label>
       <b class="spacer"></b>
       ${btn('both-prev','Both screens back','prev')+btn('both-play','Play or pause both','play')+btn('both-next','Both screens forward','next')}
       ${btn('both-png','Save comparison image','image-down')+btn('both-movie','Export comparison video…','movie')}
    </div>`;
}
