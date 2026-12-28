"""Refresh the upstream resources in a sibling Kinovea checkout.
Run only when syncing the desktop definitions. The site already includes the result.
"""
from pathlib import Path
import base64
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
    'ArrowPolyline':'polyarrow','ArrowPolylineDash':'dashpolyarrow','ArrowSquiggly':'squigglyarrow',
    'ArrowPolylineSquiggly':'squigglyarrow','Polyline':'polyline2','Sticker':'sticker','TimeSegment':'merge-vertical-16',
    'HumanModel2':'running-16','Canis':'dog-16','Equus':'horse-16','Genu':'leg-right-16','Profile':'squats-16',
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

def posture_rules(root):
    # The four-number instructions correspond to Engine.MoveJoint.
    out={}
    positions=['BeforeSegment','BeforeAndOnSegment','OnSegment','AfterAndOnSegment','AfterSegment','Anywhere']
    for handle in root.findall('Handles/Handle'):
        if handle.get('type')!='Point':
            continue
        row=[]
        c=handle.find('Constraint')
        if c is not None:
            name=c.get('type')
            if name in ('VerticalSlide','HorizontalSlide'):
                row.extend([1 if name=='VerticalSlide' else 2,0,0,0])
            elif name=='LineSlide':
                n=c.find(name)
                row.extend([3,int(n.get('point1')),int(n.get('point2')),positions.index(n.get('position','Anywhere'))])
            elif name=='RotationSteps':
                n=c.find(name)
                row.extend([4,int(n.get('origin')),int(n.get('leg1')),int(n.get('step'))])
            elif name=='DistanceToPoint':
                row.extend([5,int(c.find(name).get('point')),int(bool(c.get('optionGroup'))),0])
        for e in handle.findall('Impacts/*'):
            def values(*keys):
                return [int(e.get(key)) for key in keys]
            if e.tag=='KeepAngle':
                row.extend([6,*values('origin','leg1','leg2')])
            elif e.tag=='Pivot':
                for k in e.get('impacted').split(';'):
                    row.extend([7,int(e.get('pivot')),int(k),0])
            elif e.tag in ('VerticalAlign','HorizontalAlign'):
                # The XML specifies the component to update, not the axis of the line.
                row.extend([8 if e.tag=='HorizontalAlign' else 9,int(e.get('point')),0,0])
            elif e.tag in ('SegmentCenter','Align'):
                row.extend([10 if e.tag=='SegmentCenter' else 11,*values('pointToMove' if e.tag=='SegmentCenter' else 'pointToAlign','point1','point2')])
        if row:
            out[int(handle.get('reference'))]=row
    return out

def center_weights(root):
    source=root.find('ComputedPoints/ComputedPoint')
    if source is None:
        return []
    weights=[0.0]*len(root.findall('Points/Point'))
    def visit(node,weight):
        for item in node:
            w=weight*float(item.get('weight',1))
            if item.tag=='ReferencePoint':
                weights[int(item.get('ref'))]+=w
            elif item.tag=='ComputedPoint':
                visit(item,w)
    visit(source,1)
    return weights

def segment_handles(root):
    segments=root.findall('Segments/Segment')
    def pair(i):
        seg=segments[int(i)]
        return [int(seg.get(k)) for k in ('point1','point2')]
    out={}
    for h in root.findall('Handles/Handle[@type="Segment"]'):
        i=h.get('reference')
        sym=h.find('Impacts/HorizontalSymmetry')
        points=pair(i)
        if sym is not None:
            points+=pair(sym.get('impacted'))+pair(sym.get('axis'))
        c=h.find('Constraint')
        axis={'VerticalSlide':1,'HorizontalSlide':2}.get(c.get('type'),0) if c is not None else 0
        out[i]=[points,axis]
    return out

models={}
for path in sorted((tools/'Custom').glob('*.xml')):
    r=ET.parse(path).getroot()
    name=r.findtext('Name')
    icon=''.join((r.findtext('Icon') or '').split())
    if icon.startswith(('iVBORw','R0lGOD')):
        # The upstream XML includes images for several tools without a
        # separate resource in Kinovea.ScreenManager.
        path=dest/('tool-'+name+('.png' if icon.startswith('iVBORw') else '.gif'))
        path.write_bytes(base64.b64decode(icon,validate=True))
        icons[name]=path.name
    models[name]=dict(guid=r.findtext('Id'),
        p=[float(n) for pt in r.findall("Points/Point") for n in pt.get('value').split(';')],
        names=[pt.get('name','') for pt in r.findall('Points/Point')],
        handles=[int(h.get("reference")) for h in r.findall('Handles/Handle') if h.get('type')=='Point'],
        rules=posture_rules(r),weights=center_weights(r),
        lengths=any(n.get('optionGroup') for n in r.findall('Handles/Handle/Constraint')),
        distance=[[int(n.get('point1')),int(n.get('point2'))] for n in r.findall('Distances/Distance')],
        circles=[[int(n.get('center')),float(n.get('radius','1')),n.get('color'),float(n.get('width','2'))] for n in r.findall('Circles/Circle') if n.get('center')],
        circleHandles=[int(h.get('reference')) for h in r.findall('Handles/Handle') if h.get('type') in ('Circle','Ellipse')],
        segmentHandles=segment_handles(r),
        handleColors={h.get('reference'):h.get('color') for h in r.findall('Handles/Handle[@type="Point"]') if h.get('color')},
        polygons=[[int(i) for i in n.get('points').split(';')] for n in r.findall('HitZone/Polygon')],
        paths=[[[int(i) for i in n.get('points').split(';')],n.get('color'),float(n.get('width','2'))] for n in r.findall('Polylines/Polyline')],
        segments=[[int(s.get('point1')),int(s.get('point2')),s.get('color'),s.get('style'),s.get('arrowEnd')=='true',s.get('arrowStart')=='true',float(s.get('width','2'))] for s in r.findall('Segments/Segment')],
        angles=[[int(a.get('origin')),int(a.get('leg1')),int(a.get('leg2')),a.get('name',''),a.get('color'),2 if a.get('supplementary')=='true' else (1 if a.get('ccw')!='false' else 4) if a.get('signed')=='true' else 0] for a in r.findall('Angles/Angle')])
toolbar=[[e.get('name')]+[s.get('name') for s in e.findall('subentry') if s.get('name')!='%separator%']
         for e in ET.parse(tools/'Toolbars/player.xml').getroot().findall('entry')]
dest = root/'site/lib/catalog.js'
with dest.open('w') as out:
    out.write('// Generated from Kinovea player.xml and the Standard and Custom tool definitions.\n')
    for key,val in dict(desktop=icons,standard=standard,models=models,toolbar=toolbar).items():
        out.write(f'export const {key} = {json.dumps(val,ensure_ascii=False)};\n')
shutil.copyfile(upstream/'Kinovea/Resources/kinovea-256x256.ico',root/'site/assets/kinovea.ico')
