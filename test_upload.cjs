// 仅用临时目录和合成坐标模拟 GPSLogger 的 OkHttp form-data 请求。
const assert=require('node:assert/strict');
const { chromium }=require('playwright-core');
const { spawn }=require('node:child_process');
const { createInterface }=require('node:readline');
const https=require('node:https');
const fs=require('node:fs');
const path=require('node:path');

const os=require('node:os');

async function start(){
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'trail-e2e-'));
  const root=path.join(home,'Library/Application Support/GPSLogger');
  const host='127.0.0.1';
  const cfg=path.join(root,'手机接收',host);
  const server=spawn(process.env.PYTHON||'python3',['mobile.py','--host',host,'--port','0','--no-browser'],{
    env:{...process.env,HOME:home},stdio:['ignore','pipe','inherit']
  });
  let browser;
  try {
    const lines=createInterface({input:server.stdout});
    let url,port;
    for await(const line of lines){
      if(line.includes('/upload'))port=Number(line.match(/:(\d+)\/upload/)[1]);
      if(line.startsWith('http://')){url=line;break}
    }
    assert(url&&port);
    const ca=fs.readFileSync(path.join(cfg,'GPSLogger.crt'));
    const pass=fs.readFileSync(path.join(cfg,'password'),'utf8');
    const send=(name,data,auth=pass,method='POST')=>new Promise((resolve,reject)=>{
      const payload=Buffer.from('--trail\r\nContent-Disposition: form-data; name="file"; filename="'+name+'"\r\nContent-Type: application/octet-stream\r\nContent-Length: '+Buffer.byteLength(data)+'\r\n\r\n'+data+'\r\n--trail--\r\n');
      const request=https.request({hostname:host,port,path:'/upload',method,ca,auth:'trail:'+auth,headers:{
        'Content-Type':'multipart/form-data; boundary=trail','Content-Length':payload.length
      }},res=>{
        let text='';res.on('data',x=>text+=x);res.on('end',()=>resolve([res.statusCode,text]));
      });
      request.on('error',reject);request.end(payload);
    });
    const fixture=n=>'<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>'+
      Array.from({length:n},(_,i)=>'<trkpt lat="43.73'+i+'" lon="7.42"><time>2024-05-17T03:0'+i+':00Z</time></trkpt>').join('')+
      '</trkseg></trk></gpx>\n';
    assert.equal((await send('track.gpx',fixture(1),'wrong'))[0],401);
    assert.equal((await send('track.gpx',fixture(1),pass,'GET'))[0],501);
    assert.equal((await send('../track.gpx',fixture(1)))[0],400);
    assert.equal((await send('track.gpx','<gpx/>'))[0],400);
    assert.equal((await send('track.gpx',fixture(1).replace('43.730','99')))[0],400);
    assert.equal((await send('track.gpx','<!DOCTYPE gpx>'+fixture(1)))[0],400);
    assert.deepEqual(await send('gpslogger_test.xml','<x>This is a test file</x>'),[200,'test']);
    assert(!fs.existsSync(path.join(root,'备份')));
    browser=await chromium.launch({headless:true});
    const ctx=await browser.newContext();
    const p=ctx.pages()[0]||await ctx.newPage();
    const errors=[];p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(!r.url().startsWith(new URL(url).origin+'/')&&!r.url().startsWith('file:'))errors.push('unexpected network')});
    p.setDefaultTimeout(10000);
    await p.goto(url);await p.locator('#empty').waitFor({state:'visible'});
    assert.deepEqual(await send('track.gpx',fixture(2)),[200,'saved']);
    await p.locator('#count').filter({hasText:/^2$/}).waitFor();
    assert.deepEqual(await send('track.gpx',fixture(2)),[200,'duplicate']);
    assert.equal((await send('track.gpx',fixture(1)))[0],409);
    assert.deepEqual(await send('track.gpx',fixture(3)),[200,'saved']);
    await p.locator('#count').filter({hasText:/^3$/}).waitFor();
    assert.equal(fs.readdirSync(path.join(root,'备份')).length,2);
    const latest=fs.readdirSync(path.join(root,'备份')).sort().at(-1);
    assert.equal(fs.readFileSync(path.join(root,'备份',latest,'导出文件','track.gpx'),'utf8'),fixture(3));
    await p.goto(require('node:url').pathToFileURL(path.join(root,'行迹-离线轨迹地图.html')).href);
    await p.locator('#count').filter({hasText:/^3$/}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('HTTPS 信任校验、鉴权、拒绝非 GPX、内置测试、去重、防回退、历史备份、浏览器自动重绘、离线快照通过');
  } finally {
    if(browser)await browser.close();
    server.kill();
    fs.rmSync(home,{recursive:true,force:true});
  }
}
start().catch(e=>{console.error(e);process.exitCode=1});
