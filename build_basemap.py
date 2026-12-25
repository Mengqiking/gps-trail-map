"""从 Geofabrik 公开数据构建离线矢量底图，不读取 GPS 文件。"""
import json,sys,osmium,math
from shapely.geometry import LineString
from collections import Counter
from pathlib import Path
# 用法：输入 PBF、输出 JS、可选的西南东北边界
if len(sys.argv) not in (3,7):
    raise SystemExit("build_basemap.py input.osm.pbf vendor/region.js [west south east north]")
west,south,east,north=map(float,sys.argv[3:]) if len(sys.argv)==7 else (-180,-85,180,85)
def inside(x,y):
    return west<x<east and south<y<north
def pt(x,y):
    return [round(x*100000),round(y*100000)]
class Base(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.names=[]
        self.paths=[]
    def node(self,n):
        if not n.tags:return
        k=n.tags.get('place')
        if k not in ('city','town','county','suburb','village'):return
        name=n.tags.get('name:zh') or n.tags.get('name')
        if name and inside(n.location.lon,n.location.lat):
            self.names.append([{'city':7,'county':9,'town':10,'suburb':12,'village':14}[k],name,*pt(n.location.lon,n.location.lat)])
    def way(self,w):
        if len(w.nodes)<2:return
        t=w.tags; road=t.get('highway','').split('_link')[0]
        kind={'motorway':9,'trunk':8,'primary':7,'secondary':6,'tertiary':5,'residential':4,'unclassified':4,'service':3,'living_street':3,'pedestrian':3}.get(road)
        if not kind:
            if t.get('railway')=='rail' and not t.get('service'):kind=10
            elif t.get('waterway') in ('river','canal'):kind=2
            elif t.get('natural')=='water' or t.get('landuse')=='reservoir':kind=1
            elif t.get('leisure')=='park' or t.get('landuse') in ('forest','recreation_ground') or t.get('natural')=='wood':kind=0
            else:return
        if not any(n.location.valid() and inside(n.lon,n.lat) for n in (w.nodes[0],w.nodes[-1],w.nodes[len(w.nodes)//2])):return
        c=[(p.lon,p.lat) for p in w.nodes if p.location.valid()]
        if len(c)<2:return
        if kind<2 and (c[0]!=c[-1] or len(c)<4):return
        if len(c)>3:c=list(LineString(c).simplify(.00008 if kind<3 else .000035,preserve_topology=False).coords)
        if len(c)<2:return
        name=t.get('name:zh') or t.get('name') or ''
        if len(name)>18 or kind in [2,10]:name=''
        coords=[v for x,y in c for v in pt(x,y)]
        self.paths.append([kind,name,coords])
h=Base()
h.apply_file(sys.argv[1],locations=True,idx='flex_mem')
h.names.sort()
h.paths.sort(key=lambda p:p[0])
s=json.dumps(dict(names=h.names,paths=h.paths),ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
Path(sys.argv[2]).write_text('/* © OpenStreetMap contributors, ODbL 1.0 via Geofabrik */\nwindow.regionData='+s+';\n')
print(len(s),Counter(x[0] for x in h.paths),Counter(x[0] for x in h.names),[p[1] for p in h.names if p[0]==7])
