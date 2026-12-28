"""Refresh the upstream resources in a sibling Kinovea checkout.
Run only when syncing the desktop definitions. The site already includes the result.
"""
from pathlib import Path
import json
import shutil
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
upstream = root.parent
tools = upstream / 'Tools' / 'DrawingTools'
dest = root/'site/assets/desktop'
dest.mkdir(parents=True, exist_ok=True)
icons = {}
for name, path in {
    'pointer':'handtool4', 'key':'createkeyframe','notes':'comment','Label':'TextToolIcon',
    'Pencil':'drawing-16','HumanModel':'running-16','Line':'line6','Arrow':'arrow-000-medium',
    'CrossMark':'cross5','Angle':'angle5','ChronoMulti':'stopwatch_multi','Plane':'plane4',
    'Counter':'counter-6','Grid':'border-all','Clock':'clock-16','Curve':'polyline2',
    'ArrowCurve':'curvedarrow','ArrowDash':'dasharrow','Rectangle':'rectangle','Circle':'circle3-16',
    'Magnifier':'magnifier2','track':'trajectory6','Bikefit':'cycling-16','Archery':'archery-16',
    'play':'flatplay40x301','pause':'flatpause3b','prev':'flatprev3','next':'flatnext3',
    'first':'flatstart3','last':'flatend3','lock-open':'primselec_unlocked3',
    'zin':'handlersetleft','zout':'handlersetright','reset-zone':'outward4',
    'save':'save-annotations','snapshot':'export_image_keys','movie':'export_video_video',
    'swap':'flatswap3d','sync':'flatsync3c','table':'export_spreadsheet','keys':'keyframe-bookmark',
    'folder':'folder','undo':'arrow_undo','redo':'arrow_redo','explorer':'file-browser','fit':'fullscreen'
}.items():
    file = next((p for p in (upstream/f/ 'Resources'/f'{path}.png' for f in ('Kinovea.ScreenManager','Kinovea')) if p.exists()),None)
    if file:
        # Keep distinct output paths even on case-insensitive file systems.
        shutil.copyfile(file,dest/file.name)
        icons[name]=file.name

standard={}
for path in sorted((tools/'Standard').glob('*.xml')):
    r=ET.parse(path).getroot()
    color=r.findtext("DefaultStyle/Color/Value")
    if color and len(color.split(';'))==4:
        color='#'+''.join(f'{int(c):02x}' for c in color.split(';')[1:])
    standard[r.findtext('Name')]=dict(guid=r.findtext('Id'),attached=r.findtext('Attached')=='true',
        keep=r.findtext('KeepToolAfterDrawingCreation')=='true',color=color)

models={}
for path in sorted((tools/'Custom').glob('*.xml')):
    r=ET.parse(path).getroot()
    models[r.findtext('Name')]=dict(guid=r.findtext('Id'),
        p=[float(n) for pt in r.findall("Points/Point") for n in pt.get('value').split(';')],
        names=[pt.get('name','') for pt in r.findall('Points/Point')],
        segments=[[int(s.get('point1')),int(s.get('point2')),s.get('color'),s.get('style')] for s in r.findall('Segments/Segment')],
        angles=[[int(a.get('origin')),int(a.get('leg1')),int(a.get('leg2')),a.get('name',''),a.get('color')] for a in r.findall('Angles/Angle')])
toolbar=[[e.get('name')]+[s.get('name') for s in e.findall('subentry') if s.get('name')!='%separator%']
         for e in ET.parse(tools/'Toolbars/player.xml').getroot().findall('entry')]
dest = root/'site/lib/catalog.js'
with dest.open('w') as out:
    out.write('// Generated from Kinovea player.xml and the Standard and Custom tool definitions.\n')
    for key,val in dict(desktop=icons,standard=standard,models=models,toolbar=toolbar).items():
        out.write(f'export const {key} = {json.dumps(val,ensure_ascii=False)};\n')
shutil.copyfile(upstream/'Kinovea/Resources/kinovea-256x256.ico',root/'site/assets/kinovea.ico')
