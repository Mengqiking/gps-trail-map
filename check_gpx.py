"""核对原始 GPX，终端摘要不打印经纬度。"""
from datetime import datetime,timedelta,timezone
from pathlib import Path
import sys, math, xml.etree.ElementTree as ET
from backup import ROOT,sha
import json
def inspect_gpx(path):
    root=ET.parse(path).getroot()
    if root.tag.split('}')[-1]!='gpx': raise ValueError('文件头不是 GPX')
    points=root.findall('.//{*}trkpt')
    stamps=[]
    for p in points:
        lat,lon=float(p.attrib['lat']),float(p.attrib['lon'])
        if not -90<=lat<=90 or not -180<=lon<=180: raise ValueError('定位点超出经纬度范围')
        s=p.findtext('{*}time')
        if s:
            dt=datetime.fromisoformat(s.replace('Z','+00:00'))
            stamps.append(dt.astimezone(timezone(timedelta(hours=8))))
    print(path.name,len(points),'点',len(stamps),'带时间',len(root.findall('.//{*}trkseg')),'原始段',sum((b-a).total_seconds()>300 for a,b in zip(stamps,stamps[1:])),'处超过5分钟')
    return len(points)
if __name__=='__main__':
    manifest=max(ROOT.glob('[0-9]*/manifest.json'),default=None)
    if not manifest: sys.exit('尚无已校验的备份')
    total=0
    for record in json.loads(manifest.read_text())['files']:
        path=manifest.parent/record['relative']
        if sha(path)!=record['sha256']:sys.exit('摘要不一致')
        if path.suffix.lower()=='.gpx':total+=inspect_gpx(path)
    print('本批次 GPX 共',total,'个轨迹点')
