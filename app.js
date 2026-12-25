'use strict';
const $=id=>document.getElementById(id);
let files=[], result,dates=[],chosen=-1,points=[],timer,rate=8,notice,base=null,marker,bounds;
const fmt=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const time=t=>t==null?'—':fmt.format(t);
const elapsed=t=>[Math.floor(t/3600),Math.floor(t/60)%60,Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':');
const km=m=>(m/1000).toFixed(2);
const map=L.map('map',{zoomControl:false,zoomSnap:.25,minZoom:2,maxZoom:20,preferCanvas:true,worldCopyJump:true}).setView([0,0],4);
map.attributionControl.setPrefix(false);
L.control.zoom({position:'topright',zoomInTitle:'放大',zoomOutTitle:'缩小'}).addTo(map);
L.control.scale({imperial:false}).addTo(map);
const grid=new (L.GridLayer.extend({createTile(c){
  const el=document.createElement('canvas');el.width=el.height=512;
  if(window.regionData&&files.length&&c.z>=6)return el;
  const ctx=el.getContext('2d');ctx.scale(2,2);
  for(let a=0;a<256;a+=32){
    ctx.strokeStyle=a?'#dfe8e1':'#cfdfd5';ctx.lineWidth=a?0.65:1.2;
    ctx.beginPath();ctx.moveTo(a+.5,0);ctx.lineTo(a+.5,256);ctx.moveTo(0,a+.5);ctx.lineTo(256,a+.5);ctx.stroke();
  }
  if(files.length&&!window.regionData){
    const p=map.unproject([c.x*256,c.y*256],c.z);
    ctx.fillStyle='#79988a';ctx.font='11px monospace';
    ctx.fillText(p.lat.toFixed(4)+'°  '+p.lng.toFixed(4)+'°',9,18);
  }
  return el;
}}))().addTo(map);
const renderLocal=localLayer(map,window.regionData);
const palette=['#007b66','#b96f10','#376fc1','#ce5439','#8961bd','#0b92a2'];
const colorFor=d=>palette[(dates.length-1-dates.indexOf(d))%palette.length];
const overview=()=>$('date').value==='all';
const stampDay=new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',timeZone:'Asia/Shanghai'});
const stamped=t=>t==null?'—':(overview()?stampDay.format(t)+' ':'')+time(t);
const layer=L.layerGroup().addTo(map);
function msg(t){clearTimeout(notice);$('toast').textContent=t;$('toast').hidden=false;notice=setTimeout(()=>$('toast').hidden=true,6500)}
function blank(b){document.body.classList.toggle('blank',b);$('empty').hidden=!b;map.invalidateSize({pan:false});grid.redraw();renderLocal?.()}
blank(true);
new ResizeObserver(()=>map.invalidateSize({pan:false})).observe($('map'));
function stop(){clearInterval(timer);timer=null;$('play').textContent='▶';$('play').setAttribute('aria-label','播放')}
function online(enabled){
  if(base){map.removeLayer(base);base=null}
  if(enabled){
    base=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxNativeZoom:19,maxZoom:20,updateWhenIdle:true,keepBuffer:1,attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> 贡献者'});
    base.once('tileerror',()=>msg('部分街道图块未加载，仍可离线查看轨迹。'));
    base.addTo(map);
  }
  $('tiles').setAttribute('aria-pressed',String(enabled));$('tiles').textContent=enabled?'使用离线图':'在线底图';
  $('status').textContent=enabled?'在线底图':'离线地图';
}
$('tiles').onclick=()=>{
  if(base)return online(false);
  if(location.protocol==='file:')return msg('请双击“打开轨迹地图.command”启动本机服务后再使用街道底图。');
  $('consent').returnValue='';$('consent').showModal()
};
$('consent').onclose=()=>{if($('consent').returnValue==='yes')online(true)};
function fit(){
  if(!bounds?.isValid())return;
  const h=map.getSize().y<560;
  map.fitBounds(bounds,{paddingTopLeft:[42,h?64:85],paddingBottomRight:[68,h?133:173],maxZoom:18,animate:false});
}
$('fit').onclick=fit;
function tick(auto=false){
  const i=+$('scrub').value,p=points[i];if(!p)return;
  $('current').textContent=stamped(p.t);
  $('progress').textContent=(i+1)+' / '+points.length;
  const details=[];
  if(Number.isFinite(p.v)&&p.v>=0)details.push((p.v*3.6).toFixed(1)+' km/h');
  if(Number.isFinite(p.acc))details.push('精度 '+Math.round(p.acc)+' m');
  else if(Number.isFinite(p.ele))details.push('海拔 '+Math.round(p.ele)+' m');
  $('detail').textContent=details.join(' · ');
  if(!marker){
    marker=L.circleMarker(p,{radius:7,color:'white',weight:3,fillColor:'#395fd6',fillOpacity:1,interactive:false}).addTo(layer)
  }else marker.setLatLng(p);
  if(auto){
    const pos=map.latLngToContainerPoint(p),sz=map.getSize();
    if(pos.x<20||pos.y<55||pos.x>sz.x-48||pos.y>sz.y-123)map.panTo(p,{animate:false});
  }
}
$('scrub').oninput=()=>{stop();tick(true)};
function play(){
  if(timer)return stop();
  if(+$('scrub').value===points.length-1)$('scrub').value=0;
  $('play').textContent='Ⅱ';$('play').setAttribute('aria-label','暂停');
  tick(true);timer=setInterval(()=>{
    $('scrub').value=+$('scrub').value+1;tick(true);
    if(+$('scrub').value>=points.length-1)stop();
  },1000/rate)
}
$('play').onclick=play;
$('rate').onclick=()=>{rate=({8:24,24:60,60:1,1:4,4:8})[rate];$('rate').textContent=rate+' 点/秒';if(timer){stop();play()}};
function draw(index=-1){
  stop();chosen=index;layer.clearLayers();marker=null;bounds=L.latLngBounds();
  const multi=overview();
  const segs=multi?[...dates].reverse().flatMap(d=>result.days.get(d).segs):result.days.get($('date').value).segs;
  const included=index<0?segs:[segs[index]];
  points=included.flatMap(s=>s.points);
  $('sumTitle').textContent=multi?'各段里程合计':index<0?'当天分段里程':'第 '+(index+1)+' 段轨迹里程';
  $('km').textContent=km(included.reduce((sum,s)=>sum+s.meters,0));
  $('duration').textContent=points[0].t==null?'—':elapsed(included.reduce((sum,s)=>sum+s.seconds,0));
  $('count').textContent=points.length.toLocaleString('zh-CN');
  $('segments').textContent=multi?dates.length+' 天':segs.length;
  $('all').disabled=multi||(index<0&&dates.length===1);
  $('all').textContent=multi?'':index<0?'全部日期':'查看全天';
  $('all').hidden=multi;
  $('listTitle').textContent=multi?'按日期查看':'轨迹分段';
  $('dash').hidden=!$('links').checked;
  const mark=(p,color,label,r=6)=>L.circleMarker(p,{radius:r,weight:multi?1.25:2,color:'#fff',fillColor:color,fillOpacity:1}).bindTooltip(label+'  '+time(p.t)).addTo(layer);
  let off=0;
  for(const s of included){
    const ps=s.points;
    const color=multi?colorFor(s.day):'#086c5b';
    if(s.link&&index<0&&$('links').checked)
      L.polyline([s.link,ps[0]],{color,weight:2,opacity:.65,dashArray:'5 6',interactive:false}).addTo(layer);
    for(const p of ps)bounds.extend(p);
    const start=off;off+=ps.length;
    if(ps.length===1){mark(ps[0],multi?color:'#798e89',(multi?s.day.slice(5)+' ':'')+'独立点',multi?3.5:4).on('click',()=>{stop();$('scrub').value=start;tick()});continue}
    const line=L.polyline(ps,{weight:multi?3.5:4,color,opacity:.9,smoothFactor:.4});
    L.polyline(ps,{weight:7,color:'#fff',opacity:.9,interactive:false,smoothFactor:.4}).addTo(layer);
    line.on('click',e=>{
      let best=Infinity,idx=0;ps.forEach((p,i)=>{const d=e.latlng.distanceTo(p);if(d<best){best=d;idx=i}});
      stop();$('scrub').value=start+idx;tick();
    }).addTo(layer);
    if(multi){
      line.bindTooltip(s.day+' · '+ps.length+' 点');
      for(const p of [ps[0],ps.at(-1)])mark(p,color,s.day.slice(5),3.5);
    }else{
      mark(ps[0],'#167d62','起点',6);mark(ps.at(-1),'#f47646','终点',5);
    }
  }
  $('start').textContent=stamped(points[0].t);$('end').textContent=stamped(points.at(-1).t);
  $('scrub').max=points.length-1;$('scrub').value=0;
  $('play').disabled=$('scrub').disabled=points.length<2;
  Array.from($('list').children).forEach((el,i)=>el.classList.toggle('active',i===chosen));
  fit();tick();
  if(points.length>1){layer.removeLayer(marker);marker=null}
  renderLocal?.();
}
function selectDay(){
  const i=dates.indexOf($('date').value);
  if(overview()){
    $('prev').disabled=false;$('next').disabled=true;
    const frag=document.createDocumentFragment();
    for(const d of dates){
      const el=document.createElement('button');el.className='seg dayRow';
      const segs=result.days.get(d).segs,ps=segs.flatMap(s=>s.points);
      const dd=d==='无时间'?d:d.slice(5,7)+' 月 '+d.slice(8)+' 日';
      el.innerHTML='<i style="background:'+colorFor(d)+'"></i><div><b>'+dd+'</b><small>'+time(ps[0].t).slice(0,5)+' – '+time(ps.at(-1).t).slice(0,5)+' · '+ps.length+' 点</small></div><em>'+km(segs.reduce((a,s)=>a+s.meters,0))+' km</em>';
      el.onclick=()=>{$('date').value=d;selectDay()};frag.append(el);
    }
    $('list').replaceChildren(frag);$('list').scrollTop=0;
    $('note').textContent='虚线仅提示同一原始段内的较长间隔，未计入里程。点击日期查看当天路线。';
    draw();return;
  }
  $('prev').disabled=i>=dates.length-1;$('next').disabled=i<=0;
  const info=result.days.get($('date').value);
  const frag=document.createDocumentFragment();
  info.segs.forEach((s,i)=>{
    const ps=s.points;
    const el=document.createElement('button');el.className='seg';
    const desc=s.reason==='疑似跳点'?'疑似跳点':ps.length===1?'独立点':s.reason;
    el.innerHTML='<span class="seq">'+String(i+1).padStart(2,'0')+'</span><div><b>'+(ps[0].t==null?'无时间记录':time(ps[0].t).slice(0,5)+(ps.length>1?' – '+time(ps.at(-1).t).slice(0,5):''))+'</b><small>'+desc+' · '+ps.length+' 点</small></div><em>'+(ps.length===1?'—':km(s.meters)+' km')+'</em>';
    el.onclick=()=>draw(i);frag.append(el);
  });
  $('list').replaceChildren(frag);$('list').scrollTop=0;
  $('note').textContent='断点 '+info.gaps+' 处 · 疑似跳点 '+info.jumps+' 处。里程不跨段累加，保留段内定位漂移。';
  draw();
}
$('prev').onclick=()=>{if(overview())$('date').value=dates[0];else $('date').selectedIndex++;selectDay()};
$('next').onclick=()=>{$('date').selectedIndex--;selectDay()};
$('all').onclick=()=>{if(chosen<0&&dates.length>1){$('date').value='all';selectDay()}else draw()};
$('links').onchange=()=>draw(chosen);$('date').onchange=selectDay;$('gap').onchange=()=>build(files,true);
function build(input,keep=false){
  const data=Trail.group(input,+$('gap').value);
  if(!data.days.size){msg('没有可读取的轨迹点，请检查文件格式。');return false}
  if(!keep)online(false);
  if(input[0].demo)$('status').textContent='模拟路线';
  const old=$('date').value;
  files=input;result=data;dates=Array.from(data.days.keys()).sort().reverse();
  if(dates[0]==='无时间')dates.push(dates.shift());
  $('date').replaceChildren(...dates.map(d=>new Option(d==='无时间'?d:d.replace('-',' 年 ').replace('-',' 月 ')+' 日',d)));
  for(const [date,info] of data.days)for(const s of info.segs)s.day=date;
  if(dates.length>1){
    $('date').add(new Option('全部日期 · '+dates.length+' 天','all'),0);
    $('date').value=dates.length>=3?'all':dates[0];
  }
  if(keep&&(dates.includes(old)||(old==='all'&&dates.length>1)))$('date').value=old;
  blank(false);selectDay();return true
}
async function load(input){
  if(!input.length)return;
  const parsed=[];let errors=0;
  for(const file of input){
    try{
      const segs=Trail.read(file.name,await file.text());
      if(!segs.some(s=>s.length))throw Error('空轨迹');
      parsed.push({name:file.name,segs});
    }catch{errors++}
  }
  if(build(parsed)){
    const extra=[];
    if(errors)extra.push(errors+' 个文件未解析');
    if(result.invalid)extra.push('忽略 '+result.invalid+' 个无效点');
    if(result.duplicates)extra.push('合并 '+result.duplicates+' 个重复点');
    if(extra.length)msg(extra.join('，'));
  }
}
$('demo').onclick=()=>{
  // 示例路网 © OpenStreetMap 贡献者，ODbL 1.0。时间为合成数据。
  const routes=[[[43.72824,7.41494],[43.72844,7.41524],[43.72858,7.41556],[43.72872,7.41535],[43.72874,7.41534],[43.72876,7.41531],[43.7289,7.41538],[43.72948,7.41618],[43.72952,7.41627],[43.72958,7.41637],[43.72964,7.41646],[43.7298,7.41668],[43.72982,7.41681],[43.72983,7.4169],[43.72994,7.41706],[43.72999,7.41706],[43.73011,7.41712],[43.73034,7.41743],[43.73103,7.41838],[43.73113,7.41857],[43.73171,7.42077],[43.73209,7.4219],[43.73224,7.42218],[43.73243,7.42231],[43.7326,7.42229],[43.73299,7.42196],[43.73321,7.42187],[43.73443,7.42138],[43.73562,7.42121],[43.736,7.42123],[43.73635,7.42133],[43.73646,7.42137],[43.73656,7.42142],[43.73676,7.42161],[43.73682,7.42166],[43.73682,7.42168],[43.73683,7.42169],[43.73685,7.42172],[43.73688,7.42173],[43.73702,7.42212],[43.73712,7.42291],[43.73735,7.42401],[43.73745,7.42494],[43.73775,7.42584],[43.73788,7.42643],[43.73804,7.42685],[43.73819,7.42695],[43.73835,7.42693],[43.73848,7.42679],[43.73892,7.42599],[43.73916,7.4257],[43.7395,7.42569],[43.73972,7.42515],[43.74044,7.4256],[43.74057,7.42567],[43.73971,7.4273],[43.73993,7.42751],[43.74006,7.42765],[43.74017,7.42775],[43.74037,7.42758]],[[43.73679,7.42229],[43.73686,7.42303],[43.73699,7.42312],[43.73687,7.422],[43.73693,7.42172],[43.73688,7.42173],[43.73702,7.42212],[43.73712,7.42291],[43.73735,7.42401],[43.73745,7.42494],[43.73775,7.42584],[43.73788,7.42643],[43.73804,7.42685],[43.73819,7.42695],[43.73835,7.42693],[43.73848,7.42679],[43.73892,7.42599],[43.73916,7.4257],[43.7395,7.42569],[43.73972,7.42515],[43.74044,7.4256],[43.74057,7.42567],[43.74098,7.42599],[43.74157,7.42674],[43.7416,7.42687],[43.74165,7.42687],[43.74237,7.42788],[43.74355,7.42852],[43.74403,7.42881],[43.74496,7.42924],[43.74559,7.42958],[43.74593,7.43011],[43.7463,7.43039],[43.7468,7.4312],[43.74693,7.43138],[43.74703,7.43151],[43.74724,7.43173],[43.74755,7.43174],[43.74769,7.4318],[43.74785,7.43214],[43.74786,7.43231],[43.74785,7.43251],[43.74796,7.43281],[43.74844,7.4335],[43.74893,7.43433],[43.74904,7.43465],[43.74907,7.4357],[43.74919,7.43623],[43.74967,7.43676],[43.74995,7.43708],[43.74999,7.43712],[43.75029,7.43741],[43.75032,7.43741],[43.75036,7.43742],[43.75086,7.43787],[43.75108,7.43798],[43.75122,7.43799],[43.75127,7.43797],[43.75137,7.43791],[43.75141,7.43786],[43.75148,7.43782],[43.75153,7.43779],[43.75165,7.43775],[43.75158,7.43788],[43.75166,7.43813],[43.75161,7.43886],[43.75163,7.43927],[43.75152,7.43993]],[[43.72824,7.41494],[43.72789,7.41442],[43.72806,7.41447],[43.72841,7.41487],[43.72859,7.41489],[43.72871,7.4148],[43.72899,7.41439],[43.72947,7.41377],[43.72958,7.41377],[43.73079,7.41582],[43.73142,7.41707],[43.73144,7.41712],[43.73148,7.41719],[43.73149,7.41717],[43.7315,7.41715],[43.73155,7.41712],[43.73161,7.41712],[43.73166,7.41717],[43.73167,7.41719],[43.73168,7.41722],[43.73168,7.41731],[43.73173,7.41736],[43.73186,7.41746],[43.73193,7.41751],[43.73199,7.41755],[43.73262,7.41801],[43.73273,7.41792],[43.73276,7.41784],[43.73283,7.4177],[43.73291,7.41747],[43.73301,7.41739],[43.73351,7.41762],[43.73366,7.41761],[43.7342,7.41739],[43.73426,7.41723],[43.7344,7.4171],[43.73496,7.41708],[43.73514,7.41714],[43.7355,7.41743],[43.73594,7.41793],[43.73621,7.41877],[43.73718,7.42],[43.73732,7.42011],[43.73743,7.42012],[43.73755,7.42003],[43.73776,7.4196],[43.73788,7.41951],[43.73813,7.41947],[43.73836,7.41925],[43.73846,7.41922],[43.73876,7.41953],[43.73879,7.41959],[43.73883,7.41967],[43.73882,7.41979],[43.7388,7.41988],[43.73876,7.42],[43.7388,7.42052],[43.73994,7.42393],[43.74019,7.42429],[43.74027,7.42438],[43.74038,7.42449],[43.74049,7.42458],[43.74083,7.42489],[43.74108,7.42511],[43.74112,7.42514],[43.74119,7.42521],[43.74126,7.42527],[43.74128,7.42522],[43.74129,7.42521],[43.74138,7.42521],[43.74195,7.42592],[43.74227,7.42614],[43.74267,7.42668],[43.74297,7.42679],[43.7432,7.42697],[43.7437,7.4278],[43.74395,7.42805],[43.74461,7.42814],[43.7446,7.42804],[43.74418,7.42799],[43.74415,7.42739]]];
  const segs=routes.map((route,d)=>route.map(([lat,lng],i)=>({
    lat,lng,t:Date.UTC(2024,4,18+d,2+d,0,i*25),v:null,ele:null,acc:null
  })));
  build([{name:'demo.gpx',segs,demo:true}]);
};
$('import').onclick=$('choose').onclick=()=>$('file').click();
$('file').onchange=e=>{load([...e.target.files]);e.target.value=''};
window.ondragover=e=>e.preventDefault();window.ondrop=e=>{e.preventDefault();load([...e.dataTransfer.files])};
(async()=>{
  if(window.localFiles){
    await load(window.localFiles.map(f=>new File([Uint8Array.from(atob(f.data),x=>x.charCodeAt(0))],f.name)));
    $('tiles').hidden=true;return;
  }
  if(location.protocol!=='http:'||!location.hash)return;
  const key=location.hash.slice(1);
  const controls=[$('import'),$('choose'),$('demo')].filter(Boolean);
  controls.forEach(c=>c.disabled=true);
  let revision=null, busy=false, failed=false;
  async function read(path){
    const response=await fetch(path,{headers:{'X-Trail-Key':key},cache:'no-store'});
    if(!response.ok)throw Error();
    return response.json();
  }
  async function refresh(){
    if(busy)return;
    busy=true;
    try{
      const next=await read('/revision');
      if(next!==revision){
        const raw=await read('/tracks');
        if(raw.length){
          await load(raw.map(f=>new File([Uint8Array.from(atob(f.data),x=>x.charCodeAt(0))],f.name)));
          if(revision!==null)msg('已收到新轨迹，地图已更新。');
        }
        revision=next;
      }
      failed=false;
    }catch{
      if(!failed)msg('无法连接本机地图服务或备份校验失败，请检查终端。');
      failed=true;
    }finally{busy=false}
  }
  await refresh();
  controls.forEach(c=>c.disabled=false);
  setInterval(refresh,3000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
})();
