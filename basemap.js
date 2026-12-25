'use strict';
// 底图的经纬度投影与 Leaflet 轨迹共用 EPSG:3857。
function localLayer(map,data){
  if(!data)return;
  const project=(lon,lat)=>[(lon/1e5+180)/360, .5-Math.asinh(Math.tan(lat*Math.PI/18000000))/(2*Math.PI)];
  const styles=[
    [8,'#d5e6ce'],[8,'#acd7e3'],[8,'#aed4e0',1.8],[15,'#fff',1.7],[13,'#fff',2.4],
    [12,'#fff',3],[11,'#fff',3.5],[10,'#fffdf8',3.7],[9,'#fffaf1',4],[7,'#f4dcb1',3.1],[8,'#a9b3ab',1.1]
  ];
  const paths=data.paths.map(([k,n,c])=>{
    let left=1,top=1,right=0,bottom=0;
    for(let i=0;i<c.length;i+=2){
      let [x,y]=project(c[i],c[i+1]);c[i]=x;c[i+1]=y;
      left=Math.min(x,left);top=Math.min(y,top);right=Math.max(right,x);bottom=Math.max(bottom,y);
    }
    return {k,n,c,left,top,right,bottom};
  });
  const names=data.names.map(([z,n,x,y])=>[z,n,...project(x,y)]);
  const pane=map.createPane('offline');pane.style.zIndex=180;pane.style.pointerEvents='none';
  const canvas=L.DomUtil.create('canvas','leaflet-zoom-hide',pane);
  const ctx=canvas.getContext('2d');
  const attr='© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> 贡献者 · <a href="https://download.geofabrik.de/" target="_blank" rel="noopener">Geofabrik</a>';
  map.attributionControl.addAttribution(attr);
  function render(){
    const z=map.getZoom(),scale=256*2**z;
    const [width,height]=[map.getSize().x,map.getSize().y];
    const box=map.getPixelBounds(),ox=box.min.x,oy=box.min.y;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    canvas.width=width*dpr;canvas.height=height*dpr;
    canvas.style.width=width+'px';canvas.style.height=height+'px';
    L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));
    if(z<6||!files.length)return;
    ctx.scale(dpr,dpr);ctx.fillStyle='#eef0e9';ctx.fillRect(0,0,width,height);
    ctx.lineCap='round';ctx.lineJoin='round';
    const streets=[],used=[];
    for(const {k,n,c,left,top,right,bottom} of paths){
      const [min,color,w]=styles[k];
      if(z<min||left*scale>ox+width||right*scale<ox||top*scale>oy+height||bottom*scale<oy)continue;
      const span=Math.max(right-left,bottom-top)*scale;
      if(span<1.1||(k<2&&span<5))continue;
      ctx.beginPath();
      let lx=-1e7,ly=-1e7,len=0,place=null;
      for(let i=0;i<c.length;i+=2){
        const x=c[i]*scale-ox,y=c[i+1]*scale-oy;
        if(i===0)ctx.moveTo(x,y);
        else{
          if(Math.abs(x-lx)+Math.abs(y-ly)<.75&&i+2<c.length)continue;
          ctx.lineTo(x,y);
          if(n&&z>=14&&x>0&&x<width&&y>0&&y<height){
            let d=Math.hypot(x-lx,y-ly);
            if(d>len){len=d;place=[n,(lx+x)/2,(ly+y)/2,Math.atan((y-ly)/(x-lx))]}
          }
        }
        lx=x;ly=y;
      }
      if(k<2){ctx.fillStyle=color;ctx.fill();continue}
      if(k===10)ctx.setLineDash([4,4]);
      ctx.lineWidth=w*Math.min(2.8,Math.max(.35,(z-min+2)*.19));ctx.strokeStyle=color;ctx.stroke();
      if(k===10)ctx.setLineDash([]);
      if(place&&span>55&&len>15)streets.push(place);
    }
    const written=new Set();
    function label(n,x,y,font,color,angle=0,bold=false){
      if(!n||x<8||y<10||x>width-8||y>height-10||written.has(n))return;
      let box=n.length*font*.5;
      let w=box*Math.abs(Math.cos(angle))+font,h=box*Math.abs(Math.sin(angle))+font*.8;
      if(used.some(([xx,yy,a,b])=>Math.abs(x-xx)<a+w&&Math.abs(y-yy)<b+h))return;
      used.push([x,y,w,h]);written.add(n);
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);
      ctx.font=(bold?'600 ':'400 ')+font+'px "PingFang SC",sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=3.7;
      ctx.strokeStyle='#fafbf8';ctx.strokeText(n,0,0);ctx.fillStyle=color;ctx.fillText(n,0,0);ctx.restore();
    }
    for(const [min,n,px,py] of names){
      if(z<min||z>min+7)continue;
      const x=px*scale-ox,y=py*scale-oy;
      if(min===7){
        const options=[[44,-22],[-44,-22],[44,22],[-44,22],[0,-38],[0,38]];
        let offset=options.find(([dx,dy])=>x+dx>25&&x+dx<width-25&&y+dy>12&&y+dy<height-12&&!points.some(p=>{
          const [px,py]=project(p.lng*1e5,p.lat*1e5);
          return Math.abs(px*scale-ox-x-dx)<36&&Math.abs(py*scale-oy-y-dy)<16;
        }))||options[0];
        label(n,x+offset[0],y+offset[1],16,'#344c49',0,true);
      }
      else label(n,x,y,min<12?12:11,'#75847b');
    }
    for(const [n,x,y,a] of streets.reverse())label(n,x,y,11,'#79857d',a);
  }
  map.on('moveend resize',render);
  return render;
}
