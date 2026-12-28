// Extract a small subset of the ISC-licensed Lucide icons for web-only actions.
import {readFileSync, writeFileSync} from 'node:fs';
const names=`monitor columns-2 panel-left panel-right video camera square circle-stop flip-horizontal flip-vertical
circle-plus refresh-cw settings-2 settings sliders-horizontal file-video camera-off folder-open folder-plus file-up
file-down images image image-plus clapperboard screen-share circle-play step-forward step-back zoom-in zoom-out
chevron-left chevron-right chevron-down chevron-up chevrons-left chevrons-right expand shrink activity chart-spline
crosshair scan-line scan search book-open keyboard circle-help file-json-2 file-pen-line circle-check info
mouse-pointer-2 hand undo-2 redo-2 layers arrow-left-right arrow-right-left link unlink circle-pause calendar-clock
move-horizontal arrow-big-up arrow-big-down corner-right-up repeat-2 repeat-1 repeat infinity alarm-clock timer
timer-reset pin lock lock-open lock-keyhole brackets list-start list-end rotate-ccw rotate-cw fast-forward rewind
gauge target map-pin plus minus x check settings-2 eye eye-off sun palette pencil-ruler ruler grid-3x3 map
circle-dot circle-dashed separator-horizontal square-dashed circle-ellipsis table-2 clipboard copy clipboard-paste scissor-line-dashed
trash-2 focus sparkle sun-dim brightness-low bike person-standing dog align-vertical-justify-center palette highlighter
sticky-note chart-no-axes-combined database table-properties film arrow-down-to-line circle-alert triangle-alert
save save-all download file-spreadsheet box-select book-marked maximize maximize-2 minimize minimize-2
list ordered-list list-ordered check-check tag message-square-text ellipsis ellipsis-vertical star bring-to-front
send-to-back target route move move-3d arrow-up-right circle-dot-dashed panel-bottom arrow-right clock-3 bookmark
rotate-3d rectangle-horizontal flame type spline badge-plus timer-reset file-text hard-drive check-square square-check
ban copy-plus paintbrush picture-in-picture-2 lightbulb view paperclip triangle-right arrow-up-down
folder-tree folder-closed panel-top video-off file-clock laptop play pause volume-2 volume-x folder-input
between-horizontal-start image-down save-as qr-code file-input upload git-fork circle-question-mark pencil
chevrons-up-down dot rows-2 external-link crop file-image shield-check notebook-pen milestone arrow-up arrow-down rotate-cw-square
scan-eye bolt footsteps combine chart-scatter file-video-camera line-chart hourglass scissors monitor-play monitor-up
arrow-down-to-line circle-off pencil-line unfold-vertical indent-increase swap arrow-big-right file-export grip-vertical
circle dot square-dashed-bottom-code hand-grab smile list-tree shield arrow-up-to-line sparkle battery-charging`.split(/\s+/);
const symbols={};
for(const n of new Set(names)){
    try{
        const svg=readFileSync('node_modules/lucide-static/icons/'+n+'.svg','utf-8');
        symbols[n]=svg.slice(svg.indexOf('>',svg.indexOf('<svg'))+1,svg.indexOf('</svg>')).trim();
    } catch{}
}
writeFileSync('site/lib/icons.js','// Lucide 1.96.0, ISC. See licenses/Lucide.txt.\nexport const symbols = '+JSON.stringify(symbols)+';\n');
