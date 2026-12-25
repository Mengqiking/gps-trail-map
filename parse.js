'use strict';
const Trail=(()=>{
  const num=x=>x==null||String(x).trim()===''?null:Number(String(x).trim().replace(',','.'));
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'});
  const day=t=>t==null?'无时间':date.format(t);
  const stamp=t=>{const n=typeof t==='number'?t:Date.parse(t);return Number.isFinite(new Date(n).valueOf())?n:null};
  const point=(a,b,t,s,e,acc)=>({lat:num(a),lng:num(b),t:stamp(t),v:num(s),ele:num(e),acc:num(acc)});
  function csv(txt){
    const first=txt.split(/\r?\n/,1)[0];
    const sep=[',',';','\t','|'].sort((a,b)=>first.split(b).length-first.split(a).length)[0];
    const rows=[];let row=[],s='',q=false;
    for(let i=0;i<txt.length;i++){
      const c=txt[i];
      if(c==='"'){if(q&&txt[i+1]==='"'){s+='"';i++}else q=!q}
      else if(!q&&c===sep){row.push(s);s=''}
      else if(!q&&c==='\n'){row.push(s.trim());if(row.length>1)rows.push(row);row=[];s=''}
      else s+=c;
    }
    if(s||row.length)rows.push([...row,s.trim()]);
    const head=(rows.shift()||[]).map(x=>x.trim().toLowerCase());
    let id;const groups=[];
    for(const r of rows){
      const v=k=>r[head.indexOf(k)], key=v('starttimestamp_ms');
      if(!groups.length||key!==id)groups.push([]);
      id=key;
      groups.at(-1).push(point(v('lat')??v('latitude'),v('lon')??v('longitude')??v('lng'),num(v('timestamp_ms'))??v('time')??v('time_offset'),v('speed'),v('elevation'),v('accuracy')));
    }
    return groups;
  }
  function read(name,txt){
    txt=txt.trim();
    if(/\.csv$/i.test(name))return csv(txt);
    if(/\.geojson$/i.test(name)){
      const data=JSON.parse(txt),groups=[];let points=[];
      for(const f of data.features??[data]){
        const g=f.geometry??f, props=f.properties??{};
        const parse=([x,y,z],i)=>point(y,x,props.coordTimes?.[i]??props.time??props.timestamp,props.speed,z,props.accuracy);
        if(g.type==='LineString')groups.push(g.coordinates.map(parse));
        if(g.type==='MultiLineString')for(const line of g.coordinates)groups.push(line.map(parse));
        if(g.type==='Point')points.push(parse(g.coordinates,0));
      }
      return points.length?[...groups,points]:groups;
    }
    if(/<!DOCTYPE/i.test(txt))throw Error('不支持带 DTD 的文件');
    const doc=new DOMParser().parseFromString(txt,'application/xml');
    const find=(el,n)=>Array.from(el.getElementsByTagNameNS('*',n));
    if(find(doc,'parsererror').length)throw Error('XML 不完整');
    const val=(el,n)=>el.getElementsByTagNameNS('*',n)[0]?.textContent;
    if(/\.kml$/i.test(name)){
      const lines=find(doc,'LineString').map(l=>(val(l,'coordinates')||'').trim().split(/\s+/).map(x=>{const [a,b,c]=x.split(',');return point(b,a,undefined,null,c)}));
      return lines.concat(find(doc,'Track').map(l=>{const times=find(l,'when');return find(l,'coord').map((x,i)=>{const [a,b,c]=x.textContent.trim().split(/\s+/);return point(b,a,times[i]?.textContent,null,c)})}));
    }
    const segs=find(doc,'trkseg');
    return (segs.length?segs:[doc]).map(seg=>find(seg,'trkpt').map(p=>point(p.getAttribute('lat'),p.getAttribute('lon'),val(p,'time'),val(p,'speed'),val(p,'ele'),val(p,'accuracy'))));
  }
  function meters(a,b){
    const r=Math.PI/180, h=Math.sin((a.lat-b.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((a.lng-b.lng)*r/2)**2;
    return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
  }
  function group(files,gap=300){
    const days=new Map(), seen=new Set();let invalid=0,duplicates=0;
    const order=n=>['gpx','csv','geojson','kml'].indexOf(n.split('.').pop().toLowerCase());
    for(const f of [...files].sort((a,b)=>order(a.name)-order(b.name))){
      for(const raw of f.segs){
        let prev=null,seg=null;
        for(const p of raw){
          if(!Number.isFinite(p.lat)||!Number.isFinite(p.lng)||Math.abs(p.lat)>85.051129||Math.abs(p.lng)>180){invalid++;prev=null;continue}
          const key=[p.t,p.lat,p.lng].join('/');
          if(p.t!=null&&seen.has(key)){duplicates++;continue}
          if(p.t!=null)seen.add(key);
          const d=day(p.t);
          if(!days.has(d))days.set(d,{segs:[],jumps:0,gaps:0});
          const info=days.get(d);
          let reason='记录开始',m=0,dt=0;
          if(prev&&day(prev.t)===d){
            m=meters(prev,p);dt=p.t===null?0:(p.t-prev.t)/1000;
            if(dt>gap){reason='记录间隔较长';info.gaps++}
            else if(dt<0)reason='时间回退';
            else if(p.t!==null&&m>Math.max(100,dt*90)){reason='疑似跳点';info.jumps++}
            else reason='';
          }
          if(reason){const link=reason==='记录间隔较长'&&dt<=3600&&m<=90*dt?prev:null;seg={points:[],meters:0,seconds:0,reason,link};info.segs.push(seg);m=dt=0}
          seg.meters+=m;seg.seconds+=dt;seg.points.push({...p,m,dt});prev=p;
        }
      }
    }
    for(const info of days.values())info.segs.sort((a,b)=>a.points[0].t-b.points[0].t);
    return {days,invalid,duplicates};
  }
  return {read,group,meters};
})();
