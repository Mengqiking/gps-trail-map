"""GPSLogger 的局域网 HTTPS 文件接收端。此端口只允许写入，地图继续只在回环地址提供。"""
from datetime import datetime
from email import policy
from email.parser import BytesParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import base64
import hashlib
import ipaddress
import json
import re
import secrets
import shutil
import ssl
import subprocess
import tempfile
import threading
import xml.etree.ElementTree as ET

from backup import ROOT, sha

LIMIT = 12 * 1024 * 1024
LOCK = threading.Lock()
PORT = 8743
TEST = b'<x>This is a test file</x>'


def check_address(host):
    ip = ipaddress.IPv4Address(host)
    if not any(ip in ipaddress.ip_network(cidr) for cidr in
               ('10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '127.0.0.0/8')):
        raise ValueError('请指定 Mac 在可信局域网中的私有 IPv4 地址')
    return str(ip)


def address():
    for device in ('en0', 'en1'):
        try:
            host = subprocess.check_output(['/usr/sbin/ipconfig', 'getifaddr', device],
                                           text=True, stderr=subprocess.DEVNULL).strip()
            return check_address(host)
        except (ValueError, OSError, subprocess.CalledProcessError):
            continue
    raise SystemExit('未找到局域网地址，请用 --host 指定本机的局域网 IPv4 地址。')


def prepare(host, port=PORT):
    host = check_address(host)
    folder = ROOT.parent / '手机接收' / host
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    folder.chmod(0o700)
    cert = folder / 'GPSLogger.crt'
    key = folder / 'server.key'
    password = folder / 'password'
    if not cert.exists() or not key.exists():
        config = ('[req]\ndistinguished_name=dn\nprompt=no\nx509_extensions=ext\n'
                  '[dn]\nCN=' + host + '\n[ext]\nsubjectAltName=IP:' + host +
                  '\nbasicConstraints=critical,CA:FALSE\nextendedKeyUsage=serverAuth\n')
        with tempfile.TemporaryDirectory(dir=folder) as temp:
            tmp = Path(temp)
            (tmp/'ssl.cnf').write_text(config)
            subprocess.run(['openssl','req','-new','-x509','-newkey','rsa:3072','-nodes',
                            '-sha256','-days','365','-config',str(tmp/'ssl.cnf'),
                            '-keyout',str(tmp/'key'),'-out',str(tmp/'crt')],
                           check=True, capture_output=True)
            (tmp/'key').chmod(0o600)
            (tmp/'key').replace(key)
            (tmp/'crt').replace(cert)
    if not password.exists():
        with password.open('x') as stream:
            password.chmod(0o600)
            stream.write(secrets.token_urlsafe(24))
    secret = password.read_text().strip()
    if len(secret) < 24:
        raise ValueError('接收密码文件无效')
    fingerprint = hashlib.sha256(ssl.PEM_cert_to_DER_cert(cert.read_text())).hexdigest()
    config = folder/'配对说明.txt'
    config.write_text(f"""此文件含本机专用的上传密码，请勿上传或转发。
只在可信的同一 Wi-Fi 下使用。请保持 Mac 唤醒并打开「接收手机轨迹.command」。
在 GPSLogger 的「自动上传和发送」里找到「HTTP 文件上传」。
地址 https://{host}:{port}/upload
编码 form-data，方法 POST
Basic Authentication 用户名 trail
Basic Authentication 密码 {secret}

请只把同目录的 GPSLogger.crt 传给自己的手机，在 GPSLogger 内导入受信任证书。
部分版本的入口在「自定义 URL」的「上传自定义 CA 证书」中，不用开启自定义 URL 记录。
证书 SHA-256 指纹 {fingerprint}
请勿安装系统级证书或传送 server.key。不要关闭证书验证。
选择「Test upload」，测试成功后使用主界面的上传箭头，选「HTTP 文件上传」和 GPX 文件。
手动上传无需打开自动发送。地址变化后请重新启动接收端并按新说明配对。
""")
    config.chmod(0o600)
    return cert, key, secret, config


def parse_part(content_type, body):
    if not content_type.lower().startswith('multipart/form-data;'):
        raise ValueError()
    message = BytesParser(policy=policy.default).parsebytes(
        b'Content-Type: ' + content_type.encode('ascii') + b'\r\nMIME-Version: 1.0\r\n\r\n' + body)
    parts = list(message.iter_parts())
    if message.defects or len(parts) != 1:
        raise ValueError()
    part = parts[0]
    if (part.is_multipart() or part.defects or part.get_content_disposition() != 'form-data'
            or part.get_param('name', header='content-disposition') != 'file'):
        raise ValueError()
    return part.get_filename() or '', part.get_payload(decode=True)


def track(data):
    text = data.decode('utf-8-sig')
    if '<!DOCTYPE' in text.upper() or '\x00' in text:
        raise ValueError()
    root = ET.fromstring(text)
    if root.tag.split('}')[-1] != 'gpx':
        raise ValueError()
    points = []
    for pt in root.findall('./{*}trk/{*}trkseg/{*}trkpt'):
        lat, lon = float(pt.attrib['lat']), float(pt.attrib['lon'])
        stamp = datetime.fromisoformat(pt.findtext('{*}time','').strip().replace('Z','+00:00'))
        if stamp.tzinfo is None or not -85.051129 <= lat <= 85.051129 or not -180 <= lon <= 180:
            raise ValueError()
        points.append((stamp,lat,lon))
    if not points:
        raise ValueError()
    return points


class Conflict(Exception):
    pass


def receive(name, data):
    if name == 'gpslogger_test.xml' and data.strip() == TEST:
        return 'test'
    if (not re.fullmatch(r'[\w][\w .()-]{0,150}\.gpx',name, re.I)
            or '..' in name):
        raise ValueError()
    points = track(data)
    digest = hashlib.sha256(data).hexdigest()
    with LOCK:
        same_name = None
        for manifest in sorted(ROOT.glob('[0-9]*/manifest.json'), reverse=True):
            for rec in json.loads(manifest.read_text())['files']:
                path = manifest.parent / rec['relative']
                if rec['sha256'] == digest and sha(path) == digest:
                    return 'duplicate'
                if path.name == name and same_name is None:
                    same_name = path
        if same_name:
            old = track(same_name.read_bytes())
            if len(old) > len(points) or old != points[:len(old)]:
                raise Conflict()
        now = datetime.now().astimezone()
        final = ROOT / now.strftime('%Y%m%d-%H%M%S-%f')
        ROOT.mkdir(parents=True,exist_ok=True,mode=0o700)
        pending = Path(tempfile.mkdtemp(dir=ROOT,prefix='.接收中-'))
        try:
            rel = '导出文件/' + name
            target = pending / rel
            target.parent.mkdir()
            target.write_bytes(data)
            target.chmod(0o400)
            if sha(target) != digest:
                raise OSError('备份校验失败')
            meta = dict(created=now.isoformat(), source='GPSLogger HTTPS', files=[
                dict(relative=rel,bytes=len(data),sha256=digest,source=name)])
            (pending/'manifest.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2))
            pending.rename(final)
        finally:
            if pending.exists():
                shutil.rmtree(pending)
        return 'saved'


class Upload(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def answer(self, status, message):
        data = message.encode()
        self.send_response(status)
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Type','text/plain; charset=utf-8')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if self.path != '/upload':
            return self.answer(404,'not found')
        auth = self.headers.get('Authorization','').encode('latin1')
        if not secrets.compare_digest(auth,self.server.expected):
            return self.answer(401,'authentication required')
        sizes = self.headers.get_all('Content-Length',[])
        if self.headers.get('Transfer-Encoding') or len(sizes)!=1 or not re.fullmatch('[0-9]{1,9}',sizes[0]):
            return self.answer(400,'invalid length')
        size = int(sizes[0])
        if not 0 < size <= LIMIT:
            return self.answer(413,'size limit')
        payload = self.rfile.read(size)
        if len(payload)!=size:
            return self.answer(400,'incomplete upload')
        try:
            status = receive(*parse_part(self.headers.get('Content-Type',''),payload))
        except Conflict:
            return self.answer(409,'same name with different history; rename file first')
        except (ValueError, KeyError, TypeError, ET.ParseError, OverflowError, RecursionError):
            return self.answer(400,'expected one GPSLogger GPX file with timestamps')
        except OSError:
            return self.answer(500,'archive failed')
        if status == 'saved':
            self.server.changed.set()
        print({'saved':'已校验并保存轨迹','test':'手机上传测试通过','duplicate':'已有相同备份，跳过重复上传'}[status],flush=True)
        self.answer(200,status)


class SecureServer(ThreadingHTTPServer):
    def get_request(self):
        sock,addr = super().get_request()
        sock.settimeout(12)
        return self.context.wrap_socket(sock,server_side=True,do_handshake_on_connect=False),addr

    def handle_error(self,request,client_address):
        print('连接未完成，请检查手机网络与证书信任。',flush=True)


def create_server(host,port,config):
    cert,key,secret,_ = config
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.minimum_version=ssl.TLSVersion.TLSv1_2
    ctx.load_cert_chain(cert,key)
    server = SecureServer((check_address(host),port),Upload)
    server.context = ctx
    server.expected = b'Basic ' + base64.b64encode(('trail:'+secret).encode())
    server.changed = threading.Event()
    return server
