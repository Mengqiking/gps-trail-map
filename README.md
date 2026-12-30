# 行迹 · GPS Trail Map

**[在线体验](https://mengqiking.github.io/gps-trail-map/)　·　[下载单文件离线版](https://github.com/Mengqiking/gps-trail-map/releases/latest/download/gps-trail-map-offline.html)　·　[版本说明](https://github.com/Mengqiking/gps-trail-map/releases/latest)**

行迹是一款可以离线使用的 GPS 轨迹查看器。遇到信号中断，它会按时间间隔拆分路线，避免把缺失的路程算进里程。你可以点开某一天，拖动时间轴，查看定位在哪一刻中断、又从哪里恢复。

[![行迹演示，摩纳哥三天的模拟路线，按日期着色，左侧是每日里程，下方是回放时间轴](demo.png)](https://mengqiking.github.io/gps-trail-map/)

打开演示，点 **「查看模拟路线」**，再选 **「05 月 20 日」**，按 ▶ 回放当天的 81 个点。示例沿摩纳哥公开路网生成，三天共 209 个模拟定位点。

## 选择使用方式

| 想做什么 | 打开方式 | 数据留在哪里 |
| --- | --- | --- |
| 立即体验，或临时查看文件 | [打开网页版](https://mengqiking.github.io/gps-trail-map/) | 文件由浏览器在本地解析，刷新页面即可清空 |
| 断网查看轨迹 | [下载离线 HTML](https://github.com/Mengqiking/gps-trail-map/releases/latest/download/gps-trail-map-offline.html)，用浏览器打开 | 脚本和示例底图已嵌入，导入的文件只在当前页面使用 |
| 自动归档并更新地图 | [下载源码](https://github.com/Mengqiking/gps-trail-map/archive/refs/heads/main.zip)，运行下方的 Python 服务 | 备份和离线快照保存在自己的电脑上 |

支持多选或拖入 GPX、GPSLogger CSV 以及部分 GeoJSON、KML 文件。内置底图只覆盖摩纳哥。其他地区仍能绘制轨迹，可自行构建区域底图，或在网页版和本机服务中按需打开在线底图。**开启在线底图后，图块服务商可以推断查看区域。**

## 实现要点

| 问题 | 处理方式 | 源码 |
| --- | --- | --- |
| 相同位置记录出现在多个文件里 | 按时间戳和经纬度去重，保留原始分段，按北京时间分日 | [解析与分段](parse.js) |
| 断网时如何对齐道路与轨迹 | 将 OSM 区域数据投影到与 Leaflet 一致的坐标系，用 Canvas 按视野和缩放级别绘制 | [底图生成](build_basemap.py) · [地图渲染](basemap.js) |
| 同一天的 GPX 多次上传 | 校验 SHA-256，跳过重复文件。同名追加需保留历史点序列，保留各版原件 | [接收与校验](receiver.py) |
| 如何分开上传与查看权限 | 局域网端口只接收经过认证的 HTTPS 上传，本机回环地址单独提供地图和轨迹 | [服务入口](mobile.py) · [本机地图](app.py) |

**验证范围**　浏览器测试覆盖文件导入、分段、日期切换、回放及窄屏布局。局域网接收已通过模拟 GPSLogger 请求的端到端测试，Android 实机兼容性待验证。

## 在电脑上使用

在项目目录运行以下命令，需要 Python 3.9 以上。Mac 上也可双击「打开轨迹地图.command」。

```sh
python3 app.py
```

地图服务只监听本机回环地址。终端按 Control+C 停止。默认不联网，选择并确认「在线底图」后会按视野请求 OpenStreetMap 图块。服务方可推断查看区域。请遵守[图块使用政策](https://operations.osmfoundation.org/policies/tiles/)，不要预取或批量下载。

### 从 GPSLogger 手动上传（实验功能）

手机和电脑需要接入同一可信局域网并能相互访问。电脑保持唤醒。Mac 双击「接收手机轨迹.command」，或运行下面的命令。其他系统请显式指定电脑的私有 IPv4 地址。需要 Python 和支持 X.509 的 OpenSSL 命令。

```sh
python3 mobile.py
# 如果没有自动识别到地址，可指定自己的局域网地址
python3 mobile.py --host 192.168.1.23
```

1. 在终端给出的目录查看「配对说明.txt」。将同目录的 `GPSLogger.crt` 通过可信方式传给自己的手机，核对证书指纹。**不要分享 server.key、密码文件或配对说明。**
2. 在 GPSLogger 应用内导入证书。部分版本将入口放在「自定义 URL」的「上传自定义 CA 证书」里，证书库由应用共用。不需要开启自定义 URL 逐点记录。若版本不支持，使用可信服务器证书或本地导入，切勿关闭证书校验或把本项目证书安装成系统根证书。
3. 找到「自动上传和发送」中的「HTTP 文件上传」。填写配对说明中的 HTTPS 地址和 Basic Authentication，编码选 `form-data`，方法为 `POST`，试用内置的测试上传。手动发送无需开启自动发送。
4. 在主界面点上传箭头，选择「HTTP 文件上传」，勾选 GPX 文件。接收成功后，运行中的本机网页约每 3 秒检查一次变化，并自动重绘。静态离线 HTML 会重新生成，已打开的旧快照需要刷新。

接收端仅监听指定的私有地址，默认端口 8743，仅提供上传入口。地址改变或证书到期后需要重新配对。不要映射到公网。请参考 GPSLogger 的[上传实现](https://github.com/mendhak/gpslogger/blob/master/gpslogger/src/main/java/com/mendhak/gpslogger/senders/http/HttpFileUploadWorker.java)。不同手机版本可能缺少这个入口。项目的自动化测试使用合成 GPX 模拟相同协议。

### 归档与离线文件

```sh
python3 backup.py --local /path/to/track.gpx
python3 check_gpx.py
python3 export_map.py
```

- 本机数据位于用户主目录下的 `Library/Application Support/GPSLogger/`。直接拖进网页只会临时查看。归档命令保留原件并检查 SHA-256。已授权一部 Android 调试设备时可运行 `python3 backup.py` 从常见目录复制。
- 手机上传接口只接收带时区时间戳的 GPX，每个请求只传一个 `file` 字段，整个请求不超过 12 MiB。重复内容跳过。同名文件需保留原来的点序列，历史批次保留，地图使用最新同名文件。不同路线请使用不同文件名。
- 导出的 HTML 内含真实坐标和时间，属于私人文件。不要把它、个人轨迹、地图截图、证书密钥或配对信息放到公开仓库。

## 如何看里程

按北京时间分日，保留原始轨迹段。间隔超过设定值、时间回退，或位移超过 100 米且折算速度超过 90 米/秒时断开。默认间隔为 5 分钟。虚线只提示同一段内间隔不超过一小时且速度合理的长间隔，不代表实际道路，也不计入里程。实线为相邻点直线，里程由各段内部的球面距离累加。漂移、弯道或漏记都会影响结果。

## 制作离线底图

从 [Geofabrik](https://download.geofabrik.de/) 下载所需地区的 OSM PBF 文件，建议先选小区域。底图构建需要另装 osmium 和 shapely。生成文件应仅使用公开地图数据。

```sh
python3 -m pip install osmium shapely
python3 build_basemap.py area.osm.pbf vendor/region.js
# 可选地附加范围，依次为西、南、东、北
python3 build_basemap.py area.osm.pbf vendor/region.js 7.39 43.71 7.46 43.77
```

## 开发验证

使用 Node.js 20 以上及 Playwright Chromium。下列检查在临时目录合成测试数据，不需要真实手机或个人轨迹。

```sh
npm install --no-save --package-lock=false playwright-core@1.51.1
npx playwright-core install chromium
node verify.cjs
node test_upload.cjs
```

## 许可与署名

原创代码使用 [MIT 许可](LICENSE)。Leaflet 1.9.4 使用 [BSD 2-Clause 许可](vendor/Leaflet-LICENSE.txt)。底图和演示路径数据 © [OpenStreetMap 贡献者](https://www.openstreetmap.org/copyright)，通过 [Geofabrik 摩纳哥数据](https://download.geofabrik.de/europe/monaco.html) 提取，依 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。演示时间由程序生成。GPSLogger 是独立的 Android 项目，本仓库不包含其应用源码。
