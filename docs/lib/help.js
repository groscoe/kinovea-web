// SPDX-License-Identifier: GPL-2.0-only
import {dialog,esc} from './ui.js?v=d650e525c07c';
const keys=[
    ['Open video / load annotations / save annotations','Ctrl+O / Ctrl+L / Ctrl+S'],
    ['Play or pause','Space'],['Previous or next frame','← / → or scroll wheel'],
    ['Wrap at the working-zone boundary','Shift+← / Shift+→'],['Jump by 10% or 1%','Page Up / Down, hold Shift for 1%'],
    ['First / last frame in working zone','Home / End'],['Adjust speed by 10 or 1 percentage points','↑ / ↓ or Shift+↑ / ↓'],
    ['Previous / next key image','Ctrl+← / Ctrl+→'],['Add key image / delete key image','Insert or K / Ctrl+Delete'],
    ['Start or stop stopwatch, increment counter / split / cadence','F5 / F6 / F7'],
    ['Go to synchronization / overlay','F8 / F9'],['Zoom in or out','Ctrl++ / Ctrl+− or Ctrl+wheel'],
    ['Fit video / leave tool / cancel drawing','Esc'],['Finish polyline','Enter or double-click'],
    ['Copy / cut / paste drawing','Ctrl+C / Ctrl+X / Ctrl+V'],['Undo / redo','Ctrl+Z / Ctrl+Y'],
    ['Delete drawing','Delete or Backspace'],['Copy image / save image','Ctrl+Shift+C / Ctrl+Shift+S'],
    ['Set start or end of the working zone','I / O'],['Go to frame or time','G'],
    ['Select / angle / line / arrow','V / A / L / W'],['Text / pencil / marker / track path','T / P / M / R'],
    ['Stopwatch / show or hide drawings','C / H'],['Pan while drawing / snap a line','Alt+drag / Shift+drag'],
    ['Full screen / shortcut list','F11 / ?']
];
export function showHelp(cmd){
    if(cmd==='shortcuts')return dialog('Keyboard shortcuts',`<p>Use Command on macOS in place of Ctrl. Some browser or OS shortcuts have priority. Use the equivalent menu command when needed.</p>
        <table>${keys.map(([a,b])=>'<tr><td>'+esc(a)+'</td><td><kbd>'+esc(b)+'</kbd></td></tr>').join('')}</table>`,
        {wide:true,ok:'Close',cancel:''});
    if(cmd==='about')return dialog('About Kinovea Web',`<p>An independent port of the <a href="https://www.kinovea.org" target="_blank" rel="noopener">Kinovea</a> motion analysis workflow. Based on the work of Joan Charmant and Kinovea contributors at revision f905b9fc.</p>
        <p>Web build <code>${esc(new URL(import.meta.url).searchParams.get('v')||'development')}</code></p>
        <p>The local .NET WebAssembly engine handles geometry, calibration, time mapping, template matching and kinematics. The playback controls and file readers use browser APIs. The sample video is synthetic.</p>
        <p><a href="https://github.com/groscoe/kinovea-web" target="_blank" rel="noopener">Source code</a> · <a href="./LICENSE.md" target="_blank" rel="noopener">GNU GPL v2</a></p>
        <p>Includes <a href="./licenses/DotNet.txt" target="_blank">.NET</a> and <a href="./licenses/DotNet-third-party.txt" target="_blank">runtime notices</a>, <a href="./licenses/MP4Box.txt" target="_blank">MP4Box.js</a>, <a href="./licenses/mp4-muxer.txt" target="_blank">mp4-muxer</a>, <a href="./licenses/fflate.txt" target="_blank">fflate</a>, <a href="./licenses/Lucide.txt" target="_blank">Lucide</a> and original Kinovea resources.</p>
        <p>Includes <a href="https://ffmpeg.org" target="_blank" rel="noopener">FFmpeg</a> 8.1.4, under the <a href="./licenses/FFmpeg.txt" target="_blank">LGPL 2.1 or later</a>. <a href="./licenses/ffmpeg-8.1.4.tar.xz" download>FFmpeg source</a> · <a href="https://github.com/groscoe/kinovea-web/blob/main/scripts/build-decoder.sh" target="_blank" rel="noopener">Build instructions</a></p>`,{ok:'Close',cancel:''});
    return dialog('Using Kinovea Web',`<h3>1. Open and review</h3>
        <p>Choose File → Open video, drop a clip onto a playback screen, or try the sample. Space plays and pauses. Use the wheel or left and right arrows for single frames. An Indexed badge means paused frames use presentation timestamps. Otherwise, check the frame rate under Video → Configure video timing. Native browser seeks are approximate. On a phone, tap the playback badge or choose Video → Playback mode to switch between direct browser video and decoded frames if a clip looks black. For a codec problem try Software decoder (Wasm). The software decoder uses local FFmpeg and runs without audio.</p>
        <h3>2. Define a working zone</h3><p>Drag the blue endpoints or press I and O. Use the pin to set the time origin. Loop and Reverse apply to the working zone. Use Video → Overview for a contact sheet. Choose Video → Kinogram to save a sequence of poses as a PNG. Crop the images, drag the first and last tiles, then select Interpolate crops.</p>
        <h3>3. Annotate and calibrate</h3><p>Press Insert or K to add a key image. A drawing also creates one. Right-click or hold tools marked with a triangle for more choices. On touchscreens, tap a tool to see its name. Tap the arrow beside a tool or hold the tool until its list opens, then lift your finger and tap an option. Swipe along the toolbar to reach more tools. Hold a button to see its tooltip without activating it. Hold a drawing to open its configuration menu. Click an angle vertex and drag its handles. Press Esc to return to the pointer. Right-click or double-click drawings to configure them.</p>
        <p>For physical distances, draw a line along a known length and right-click → Calibrate measure. For perspective, position the four grid corners on a rectangle and calibrate the plane. Measurements are valid in that plane. Distortion, perspective and marker placement can affect results. The reference line can also set the direction of an axis. Use Tools → Configure coordinate system to place the origin, show the grid or offset the readouts.</p>
        <p>Choose a model and tap the video to place it. Drag the joints to match the subject. Open Configuration on Human model to show the estimated center of mass or on Bike fit to lock segment lengths. For a Time segment, drag its middle handle to mark an instant between frames.</p>
        <h3>4. Track movement</h3><p>Pause on the first frame you want to measure. Choose Tools → Track path (R) and place a point on a distinct detail. On a phone, hold and drag to see a magnified view. Tap the preview to refine the position. For an existing drawing, right-click or hold a handle and choose Track drawing.</p>
        <p><a href="./rastreio/" target="_blank" rel="noopener" lang="pt-BR">Rastreio de pontos</a> · Video tutorial in Portuguese with an editable cycling example.</p>
        <p><b>Automatic</b> follows the point in either direction. Set how many frames to analyze and choose Start tracking. If tracking pauses, place the point on the missed frame and choose Resume. For fast motion, try a larger search radius under Matching settings.</p>
        <p><b>Manual</b> saves the first position and advances one frame. Tap the same feature on each frame, then choose Done. To correct a saved position, go to its frame and drag the marker. Delete end of track removes the positions after the current frame. Undo restores them.</p>
        <p>Open Tools → Linear or Angular kinematics to plot samples and export CSV. The angle-angle diagram uses only the time covered by both tracks.</p>
        <p>To steady the picture, track a stationary background detail and choose it under Image → Image stabilization. This shifts the view and exported frames without changing the original measurement coordinates.</p>
        <h3>5. Compare</h3><p>Choose View → Two playback screens. Open the other clip, move each to the same event, then click Synchronize. Use F8 to return to those frames or F9 to overlay. Click the link button to move independently. File → Export comparison video saves both views side by side, stacked or overlaid. The active working zone sets the duration.</p>
        <h3>6. Save your work</h3><p>Ctrl+S downloads a KVA sidecar for the active video. Keep it with the original. Save web project retains both screens and synchronization. To reopen, drop the project and source videos here. File → Load annotations can merge an existing KVA. Keep a backup when exchanging files with desktop Kinovea. Some specialized drawing types and device settings differ.</p>
        <p>Files stay on this device. The app keeps only preferences in browser storage. Browser camera, codec, and recording support varies. Annotated videos are silent.</p>`,{wide:true,ok:'Close',cancel:''});
}
