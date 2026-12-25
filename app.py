"""本机专用，仅允许访问静态资源及经过校验的备份。"""
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from pathlib import Path
import argparse, base64, json, mimetypes, os, secrets, webbrowser
from backup import ROOT, sha

HERE=Path(__file__).resolve().parent
PUBLIC={'index.html','style.css','app.js','parse.js','vendor/region.js','basemap.js','vendor/leaflet.js','vendor/leaflet.css','vendor/Leaflet-LICENSE.txt'}
TOKEN=secrets.token_urlsafe(24)
def get_files():
    files=[]
    if ROOT.exists():
        seen=set()
        for manifest in sorted(ROOT.glob('[0-9]*/manifest.json'),reverse=True):
            for record in json.loads(manifest.read_text())['files']:
                rel=record['relative']
                path=(manifest.parent/rel).resolve()
                if path.name in seen or not path.is_relative_to(manifest.parent.resolve()): continue
                if path.suffix.lower() not in ('.gpx','.csv','.geojson','.kml'): continue
                if sha(path)!=record['sha256']: raise ValueError('备份校验失败')
                files.append({'name':path.name,'data':base64.b64encode(path.read_bytes()).decode()})
                seen.add(path.name)
    return files
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.headers.get('Host')!=f'127.0.0.1:{self.server.server_port}':
            return self.send_error(403)
        name=self.path[1:] or 'index.html'
        if name in ('tracks','revision'):
            if not secrets.compare_digest(self.headers.get('X-Trail-Key',''),TOKEN):
                return self.send_error(403)
            try:
                if name=='revision':
                    latest=max(ROOT.glob('[0-9]*/manifest.json'),default=None)
                    data=json.dumps(latest.parent.name if latest else '').encode()
                else:
                    data=json.dumps(get_files()).encode()
            except (OSError,ValueError,KeyError): return self.send_error(409)
            mime='application/json'
        elif name in PUBLIC:
            data=(HERE/name).read_bytes()
            mime=mimetypes.guess_type(name)[0] or 'text/plain'
        else: return self.send_error(404)
        self.send_response(200)
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)
if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--no-browser',action='store_true')
    args=parser.parse_args()
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as http:
        url=f'http://127.0.0.1:{http.server_port}/#'+TOKEN
        print('本机轨迹地图已启动。关闭本窗口或按 Control+C 停止服务。',flush=True)
        if args.no_browser: print(url,flush=True)
        else: webbrowser.open(url,new=0)
        try: http.serve_forever()
        except KeyboardInterrupt: pass
