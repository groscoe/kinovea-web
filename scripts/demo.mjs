// Original synthetic side-view ride. One revolution per second. A solved
// two-link leg keeps the shoe connected to each moving pedal.
import { Resvg } from '@resvg/resvg-js';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';

const {sin,cos,atan2,acos,hypot,PI} = Math;
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const p=(d,c,extra='')=>`<path d="${d}" fill="${c}" ${extra}/>`;
const line=(d,c,n,opts='')=>p(d,'none',`stroke="${c}" stroke-width="${n}" stroke-linecap="round" stroke-linejoin="round" ${opts}`);
const circ=(x,y,r,c,opts='')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" ${opts}/>`;
const ring=(x,y,r,c,n,opts='')=>circ(x,y,r,'none',`stroke="${c}" stroke-width="${n}" ${opts}`);
const rect=(x,y,w,h,c,opacity=1)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" opacity="${opacity}"/>`;
const grad=(id,colors,vert=true)=>`<linearGradient id="${id}" x2="${vert?0:1}" y2="${vert?1:0}">${colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const gray='#3d4d52', edge='#121e25', steel='#8c9da2', black='#0d1b22', ink='#142c36', bright='#ddf596', cream='#ecedef';
const defs=`<defs>${grad('wall',['#a6bec2','#dce6e4','#d9e4e3','#b4c8cb'])}
${grad('ground',['#697f86','#93a7ac','#b8c5c4'])}
${grad('jersey',['#12b6b8','#0298a5','#036b79'])}
${grad('rim',['#273b42','#0a1621','#39494e'])}
${grad('bib',['#303b50','#171d30','#0f182c'])}
${grad('skin',['#e0a179','#c9825c','#a7543a'],false)}
${grad('skin2',['#b96847','#86412e','#5b312e'],false)}
${grad('steel',['#c2cfce','#74838a','#e3e7e8'])}
${grad('visor',['#f78a38','#ca4341','#5a2747'])}
<radialGradient id="shadow"><stop stop-color="#0d2032" stop-opacity=".7"/><stop offset="1" stop-color="#0d2032" stop-opacity="0"/></radialGradient></defs>`;
const wall=rect(0,0,1280,720,'url(#wall)')+
  repeat(7,i=>rect(22+i*210,0,1.55,590,'#789299',.48)+rect(24+i*210,0,1.4,590,'#ffffff',.45)+
  repeat(3,k=>circ(36+i*210,36+k*250,1.8,'#718c96','opacity=".42"')+circ(218+i*210,36+k*250,1.8,'#718c96','opacity=".42"')))+
  rect(0,282,1280,2,'#8da3aa',.4)+rect(0,284,1280,1,'#fff',.6)+
  p('M0 105L220 0H431L0 295ZM0 367L545 0H635L0 419ZM504 524L1250 0H1280V274L860 524Z','#ffffff','opacity=".24"')+
  rect(0,493,1280,64,'#376773')+rect(0,501,1280,4,'#86b9b8')+rect(0,509,1280,1,'#9bcacb')+
  rect(0,555,1280,29,'#4d686e')+rect(0,584,1280,136,'url(#ground)')+
  line('M0 591H1280','#abbfbe',2)+line('M0 636H1280','#506f76',1,'opacity=".39"')+
  repeat(6,i=>line(`M${i*205+120} 584l${(i-2.5)*132} 136`,'#43636b',1.5,'opacity=".29"'))+
  rect(0,681,1280,8,'#e8eadc',.85)+rect(0,693,1280,2,'#e8eadc',.82)+
  repeat(22,i=>rect(84,566-22*i,i%5===0?25:11,2,'#49646b',.7))+
  line('M78 92V567','#415e65',2)+repeat(5,i=>rect(71,124+110*i,7,6,'#435c63'))+
  p('M1160 156l34 -22v118h-23v-84l-11 6ZM1130 253l-40 0q-15 0-15-15v-87q0-16 15-16h40q15 0 15 16v87q0 15-15 15M1097 154v80h26v-80Z','#738e93','opacity=".43" fill-rule="evenodd"')+
  `<ellipse cx="635" cy="655" rx="503" ry="28" fill="url(#shadow)"/>`+
  `<ellipse cx="619" cy="657" rx="367" ry="10" fill="url(#shadow)"/>`;
function wheel(x,a) {
    return `<g transform="translate(${x},496) rotate(${a})">${ring(0,0,151,black,13)}${ring(0,0,145,'#b1a087',2.7)}
    ${ring(0,0,137,'url(#rim)',12)}${ring(0,0,134,gray,1)}
    ${repeat(20,i=>line(`M${[5*cos((i+2)*PI/10),5*sin((i+2)*PI/10)]} L${[133*cos(i*PI/10),133*sin(i*PI/10)]}`,gray,1.35))}
    ${repeat(3,i=>p('M-36 -135L-21 -138L-13 -134L-29 -131Z M-13 -139L24 -138L28 -133L-7 -134Z',steel,`transform="rotate(${i*120})"`))}
    ${circ(0,0,14,gray)}${ring(0,0,24,'#869ba2',4,'stroke-dasharray="3,2"')}${circ(0,0,7,'url(#steel)')}</g>`;
}
const bicycle=line('M311 497L500 312L574 528L311 497',ink,12)+
   line('M574 528L485 220',edge,18)+line('M517 338L480 219',gray,4)+
   line('M311 497L500 312L810 296L574 528L500 312',black,11)+
   p('M496 302L809 277L829 330L578 537L489 301L518 304L579 500L798 315L791 300L506 323Z','#04505a','fill-rule="evenodd"')+
   p('M491 302L810 276L815 290L510 317ZM567 512L810 301L821 325L584 532Z','#058f91')+
   line('M503 303L797 279M602 486L801 313','#74b9b1',2)+
   p('M543 309L586 306L579 311L541 314Z M604 304L619 303L612 308L599 310Z',bright)+
   repeat(6,i=>p('M0 -7L14 -7L9 7H-5Z',i===0?bright:'#e2ecdc',`transform="translate(${653+i*16},${453-i*14}) rotate(-41)"`))+
   p('M788 249L800 242L835 327Q848 387 928 497L918 502Q834 413 817 346Z',edge)+
   line('M812 291L832 340Q865 432 921 492','#087478',6)+
   line('M791 265L779 232L843 214',edge,15)+line('M781 229L845 211',gray,4)+
   line('M801 242Q777 334 655 333M848 217Q792 331 829 354',gray,2)+
   line('M830 222Q868 215 876 244Q887 300 824 294L806 289',black,15)+
   line('M838 218L876 211L886 193',edge,15)+line('M883 200Q910 257 894 269',gray,6)+
   p('M441 195Q482 210 548 205Q581 206 574 219L492 225Q450 221 441 195',black)+
   line('M468 214L495 229L543 217',gray,4)+
   line('M311 479L574 478L575 574L371 539L315 536L292 516Z',edge,3)+
   ring(311,496,18,gray,13)+circ(312,496,9,edge)+circ(312,496,4,steel)+
   line('M315 509L301 532L360 538',black,8)+ring(575,526,45,black,9)+ring(575,526,50,gray,3,'stroke-dasharray="3 2"')+
   circ(575,526,20,black)+ring(575,526,28,gray,7)+circ(575,526,6,steel);
function leg(a,hip,back) {
    const [x,y]=hip;
    const pedal=[575+77*cos(a),526+77*sin(a)];
    const ang=.22+.22*sin(a-.8), ankle=[pedal[0]-52*cos(ang)+27*sin(ang),pedal[1]-52*sin(ang)-27*cos(ang)];
    let dx=ankle[0]-x,dy=ankle[1]-y, d=hypot(dx,dy);
    const l1=199,l2=191;
    const thigh=atan2(dy,dx)-acos(Math.max(-1,Math.min(1,(d*d+l1*l1-l2*l2)/(2*d*l1))));
    const knee=[x+l1*cos(thigh),y+l1*sin(thigh)];
    const shin=atan2(ankle[1]-knee[1],ankle[0]-knee[0]);
    const coloured=back?'url(#skin2)':'url(#skin)';
    const body=`<g transform="translate(${knee}) rotate(${shin*180/PI})">
      ${p('M0 -20C35 -19 53 -7 83 -8L181 -10L199 -10L196 11C146 9 129 17 98 22Q54 40 31 18L5 19Q-23 18 -19 -6Q-18 -20 0 -20Z',coloured)}
      ${p('M95 -10Q104 4 95 23Q132 15 193 12L194 -12Z',back?'#bdced1':'#eaf1ed')}
      ${p('M96 -10Q105 5 96 23L106 21Q115 7 106 -10Z',ink)}
      ${line('M110 -8Q115 5 109 19','#078e95',3)}
      ${p('M123 7L127 -1L154 -3L146 4Z','#4e6469')}
      </g>
      <g transform="translate(${ankle}) rotate(${ang*180/PI})">
      ${p('M-17 -8L-19 15Q-21 23 -1 25L67 29Q111 26 89 15L52 6L24 -12Q14 6 -17 -8Z',back?'#92a4a8':'#f6f5ed')}
      ${line('M-15 19Q47 33 90 23',edge,6)}
      ${p('M-15 0L-5 2L8 15L-14 13Z M26 -8L41 3L34 14L18 8Z',ink)}
      ${line('M55 7L50 14M65 10L60 16',steel,3)}
      ${circ(1,0,4,gray)}</g>
      <g transform="translate(${hip}) rotate(${thigh*180/PI})">
      ${p('M4 -36Q115 -46 169 -23Q207 -26 217 -7Q215 19 191 22Q154 20 132 26L62 42L0 40Z',coloured)}
      ${p('M-22 -34Q43 -52 135 -38Q150 -3 137 31L58 45Q4 55 -30 40Q-62 6 -22 -34Z',back?black:'url(#bib)')}
      ${p('M-6 -35Q43 -42 122 -36L126 -27L-2 -24Z',back?gray:'#35495a')}
      ${p('M124 -39L138 -38Q150 -8 136 31L122 33Q132 -4 124 -39Z','#04505a')}
      ${p('M134 -38L139 -38Q151 -6 137 31L131 32Q144 -4 134 -38Z','#2fb1a6')}
      ${line('M0 23Q67 17 86 -35',gray,1.6)}
      </g>`;
    return {knee,ankle,pedal,body};
}
function rider(a) {
    const hip=[481+2*cos(2*a),186+3*sin(2*a)];
    const near=leg(a,hip,false), far=leg(a+PI,hip,true);
    const back=line(`M575 526L${far.pedal}`,gray,15)+far.body+
      line('M701 127Q725 213 754 220L841 224','url(#skin2)',32);
    const front=`<g transform="translate(0,${hip[1]-186})">
      ${p('M666 80L735 90Q749 120 787 113L774 152L710 152L685 130Z','url(#skin2)')}
      ${p('M442 183Q450 139 508 101Q565 69 637 69Q720 58 741 103Q736 143 678 139L576 177L506 220Q474 240 453 220Q431 205 442 183Z','url(#bib)')}
      ${p('M476 114Q530 77 574 71L639 61Q691 54 730 85L724 136L656 154L601 174L545 201Q498 165 476 114Z','url(#jersey)')}
      ${p('M478 114L504 100Q506 135 554 196L545 203Q489 155 478 114Z','#104759')}
      ${p('M504 100L514 96Q514 127 564 193L553 198Q521 162 504 100Z',bright)}
      ${line('M525 90Q555 128 602 125Q655 122 684 75','#42b9b5',3)}
      ${p('M546 199Q582 154 653 129L699 142Q607 169 546 199Z','#08525e')}
      ${p('M702 79Q722 74 740 95L728 121L698 104Z',edge)}
      <g transform="rotate(16 788 84)">
      ${p('M744 64Q769 39 813 56L844 79L840 103L846 114L837 116L835 124L828 126L827 135Q813 151 776 127L749 104Z','url(#skin)')}
      ${p('M741 94Q735 86 731 68L801 44L846 70L842 85L797 88L781 109L774 91L760 105Z','#2f2927')}
      ${p('M771 84Q800 93 841 86L847 93L782 90Z',black)}
      ${p('M812 89L850 84L846 98L825 106L816 101Z','url(#visor)')}
      ${line('M763 87L788 130L817 140',black,4)}
      ${circ(782,97,9,'#c88763')}
      ${p('M700 76Q712 43 749 28Q802 12 828 34Q856 50 857 73Q851 82 806 80L772 89L737 81Z','#eff4ef')}
      ${p('M722 68Q757 18 810 30L755 48L744 60L796 47L845 46L850 54L812 52L768 68L742 76Z','#29404b')}
      ${p('M723 75L781 73L823 58L855 60L854 70L823 68L783 84L740 82Z','#097f88')}
      </g>
      </g>`+
      line('M697 104L734 209Q738 222 766 223L848 223','url(#skin)',32)+
      p('M732 203C756 196 780 201 812 212L851 210L850 234Q737 255 724 218Z','url(#skin)')+
      p('M666 95Q671 66 703 80Q722 86 725 111L738 163L694 177L671 132Z','url(#jersey)')+
      p('M691 163L735 149L740 162L695 180Z','#084352')+
      line('M694 164L735 151',bright,5)+
      p('M822 208L849 198L869 207L887 218L878 233L863 228L856 241Q838 242 832 232L817 231Z',black)+
      p('M824 209L849 203L866 208L846 211L832 221Z','#108d90')+
      line(`M575 526L${near.pedal}`,edge,16)+line(`M575 526L${near.pedal}`,gray,4)+near.body;
    const pts=[...near.knee,...hip,...near.ankle].map(n=>+n.toFixed(3));
    const marks=[hip,near.knee,near.ankle].map(([x,y])=>circ(x,y,11,'#13282f')+circ(x,y,8,'#edff86')+circ(x,y,3,'#194049')).join('');
    return {back,front:front+marks,pts};
}
const frames=[];
const child=spawn('ffmpeg',['-loglevel','error','-y','-f','rawvideo','-video_size','1280x720','-pix_fmt','rgba','-framerate','60','-i','pipe:0','-an','-c:v','libx264','-pix_fmt','yuv420p','-preset','fast','-crf','16','-g','15','-x264-params','scenecut=0:open-gop=0','-movflags','+faststart','site/assets/Pedal-stroke.mp4'],{stdio:['pipe','inherit','inherit']});
for(let i=0;i<60;i++){
    const phase=2*PI*i/60+.65;
    const {back,front,pts}=rider(phase);
    const source=`<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720">${defs}${wall}${wheel(311,12*i)}${wheel(923,12*i)}${back}${bicycle}${front}</svg>`;
    const im=new Resvg(source).render();
    if(i===0) writeFileSync('site/assets/demo.png',im.asPng());
    frames.push({pixels:Buffer.from(im.pixels),pts});
}
for(let turn=0;turn<5;turn++) for(const f of frames) if(!child.stdin.write(f.pixels)) await once(child.stdin,'drain');
child.stdin.end();
if((await once(child,'exit'))[0])throw new Error('FFmpeg encoding failed');
writeFileSync('site/lib/demo.js','// Original reference joint positions at 60 Hz, repeated for five turns.\nexport const cycle = '+JSON.stringify(frames.map(f=>f.pts))+';\n');
