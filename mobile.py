"""本机打开地图，同时在指定的私有地址接收 GPSLogger 文件。"""
import argparse
import os
import threading
import webbrowser
from http.server import ThreadingHTTPServer
from app import Handler,TOKEN
from receiver import address, prepare, create_server, PORT
from export_map import export


def snapshots(event):
    while event.wait():
        event.clear()
        try:
            export()
        except Exception:
            print('已归档，但离线地图生成失败。检查备份后再运行 export_map.py。', flush=True)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument('--host',help='本机私有 IPv4 地址')
    parser.add_argument('--port',type=int,default=PORT)
    parser.add_argument('--no-browser',action='store_true')
    parser.add_argument('--prepare',action='store_true',help='仅生成本机配对资料，不开启监听')
    args=parser.parse_args()
    host=args.host or address()
    conf=prepare(host,args.port)
    print('配对资料仅保存在本机，请勿分享密码或私钥。',conf[3],flush=True)
    if args.prepare:
        return
    with create_server(host,args.port,conf) as upload, ThreadingHTTPServer(('127.0.0.1',0),Handler) as view:
        threading.Thread(target=upload.serve_forever,daemon=True).start()
        threading.Thread(target=snapshots,args=(upload.changed,),daemon=True).start()
        url=f'http://127.0.0.1:{view.server_port}/#'+TOKEN
        print(f'正在接收 https://{host}:{upload.server_port}/upload ，按 Control+C 停止。',flush=True)
        if args.no_browser:
            print(url,flush=True)
        else:
            webbrowser.open(url,new=0)
        try:
            view.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            upload.shutdown()


if __name__=='__main__':
    main()
