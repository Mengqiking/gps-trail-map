"""将已核验备份及区域底图封装在一份仅限本机查看的 HTML 内。"""
from app import HERE,ROOT,get_files
from pathlib import Path
import os,json,re
def export():
    os.umask(0o077)
    files=get_files()
    if not files: raise SystemExit('请先备份轨迹')
    html=(HERE/'index.html').read_text()
    html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+re.sub(r'url\(images/[^)]+\)','none',(HERE/m[1]).read_text())+'</style>',html)
    scripts=re.findall(r'<script defer src="([^"]+)"></script>',html)
    html=re.sub(r'<script defer src="[^"]+"></script>','',html)
    payload=json.dumps(files,ensure_ascii=True).replace('<',r'\u003c')
    body='<script>window.localFiles='+payload+';</script>\n'
    for name in scripts:
        source=(HERE/name).read_text().replace('</script',r'<\/script')
        if name.endswith('leaflet.js'):source='/*\n'+(HERE/'vendor/Leaflet-LICENSE.txt').read_text()+'\n*/\n'+source
        body+='<script>\n'+source+'\n</script>\n'
    html=html.replace('</body>',body+'</body>').replace('<head>',"""<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">""")
    out=ROOT.parent/'行迹-离线轨迹地图.html'
    tmp=out.with_suffix('.tmp')
    tmp.write_text(html)
    tmp.chmod(0o600)
    tmp.replace(out)
    print(out,len(files),'份文件')
if __name__=='__main__':export()
