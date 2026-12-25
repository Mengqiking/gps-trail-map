"""从已授权的 Android 手机或指定的导出文件创建独立备份。"""
from datetime import datetime
from pathlib import Path
import hashlib, json, os, re, shlex, shutil, subprocess, sys

ROOT = Path.home() / "Library/Application Support/GPSLogger/备份"
ADB = shutil.which("adb") or str(Path.home()/"Library/Android/sdk/platform-tools/adb")
EXTS = {'.gpx','.csv','.kml','.kmz','.geojson','.nmea','.gpx.gz','.gpx.zip'}
def run(*args):
    return subprocess.run([ADB,*args],check=True,stdout=subprocess.PIPE).stdout
def shell(*args):
    return run("shell", shlex.join(args)).decode().strip()
def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''):
            h.update(b)
    return h.hexdigest()
def copy_one(src, dest):
    dest.parent.mkdir(parents=True,exist_ok=True)
    for _ in range(3):
        size = int(shell('stat','-c','%s',src))
        digest = shell('sha256sum',src).split()[0]
        run("pull",src,str(dest))
        if dest.stat().st_size == size and sha(dest) == digest:
            dest.chmod(0o400)
            return dict(bytes=size,sha256=digest,source=src)
    raise RuntimeError('手机文件可能仍在写入，未完成核对 '+src)
def phone_files():
    if run("get-state").strip()!=b'device':
        raise RuntimeError('请连接并允许一部手机调试')
    packages=shell("pm","list","packages","gpslogger").replace("package:","").splitlines()
    dirs=sys.argv[1:] or ["/sdcard/GPSLogger", "/sdcard/Download/GPSLogger", "/sdcard/Documents/GPSLogger"] + [f"/sdcard/Android/data/{p}/files" for p in packages if re.fullmatch(r'[\w.]+',p)]
    sources=set()
    for folder in dirs:
        if not folder.startswith(('/sdcard/','/storage/')) or '..' in Path(folder).parts: raise ValueError(folder)
        result=run("shell",f"if test -d {shlex.quote(folder)}; then find {shlex.quote(folder)} -type f -print0; fi")
        for name in result.decode().split('\x00'):
            if name.lower().endswith(tuple(EXTS)) and '..' not in Path(name).parts and name.startswith(folder+'/'):
                sources.add(name)
    if not sources: raise SystemExit("上述目录未找到轨迹文件，请核对 GPSLogger 的日志目录")
    return packages,sources
def main():
    os.umask(0o077)
    local=sys.argv[1:2]==['--local']
    if local:
        packages=[]
        sources=[Path(x).resolve() for x in sys.argv[2:]]
        if not sources or any(not f.is_file() or not f.name.lower().endswith(tuple(EXTS)) for f in sources):
            raise SystemExit("请选择导出的原始轨迹文件")
        if len(set(f.name for f in sources))!=len(sources):
            raise SystemExit("存在同名文件，请分批备份")
    else:
        packages,sources=phone_files()
    stamp=datetime.now().strftime('%Y%m%d-%H%M%S')
    dest=ROOT/('.核对中-'+stamp)
    dest.mkdir(exist_ok=False,parents=True)
    records=[]
    for src in sorted(sources):
        if local:
            rel='导出文件/'+src.name
            target=dest/rel
            target.parent.mkdir(exist_ok=True)
            digest=sha(src)
            shutil.copyfile(src,target)
            if sha(target)!=digest or sha(src)!=digest:
                raise RuntimeError('副本与导出文件内容不一致')
            target.chmod(0o400)
            records.append(dict(relative=rel,bytes=target.stat().st_size,sha256=digest,source=src.name))
        else:
            rel=src.lstrip('/')
            records.append(dict(relative=rel,**copy_one(src,dest/rel)))
    (dest/'manifest.json').write_text(json.dumps(dict(created=datetime.now().astimezone().isoformat(),packages=packages,files=records),indent=2,ensure_ascii=False))
    dest.rename(ROOT/stamp)
    print('校验完成',ROOT/stamp,len(records),'个文件',sum(r['bytes'] for r in records),'字节')
if __name__=='__main__': main()
