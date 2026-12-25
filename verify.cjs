const { chromium }=require("playwright-core");
const os=require('node:os'),fs=require('node:fs'),path=require('node:path');
const assert=require("node:assert/strict"),{spawn}=require("node:child_process");

const fake=Array.from({length:71},(_,i)=>'<trkpt lat="'+(30+0.003*Math.sin(i/13)+i*.00004)+'" lon="'+(120+0.005*Math.cos(i/10)+i*.00008)+'"><time>'+new Date(Date.UTC(2024,3,12,2,0,10*i)).toISOString()+'</time><ele>25</ele><extensions><x:speed>1.5</x:speed></extensions></trkpt>').join("");
const gpx='<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:x="urn:ex"><trk><trkseg>'+fake+'<trkpt lat="30.001" lon="120.011"><time>2024-04-12T02:23:31Z</time></trkpt></trkseg><trkseg><trkpt lat="31" lon="120"><time>2024-04-10T16:01:00Z</time></trkpt></trkseg></trk></gpx>';
(async()=>{
  const sandbox=fs.mkdtempSync(path.join(os.tmpdir(),'trail-view-'));
  const env=process.env.REAL==='1'?process.env:{...process.env,HOME:sandbox};
  const server=spawn(process.env.PYTHON||'python3',['app.py','--no-browser'],{env,stdio:['ignore','pipe','inherit']});
  let browser;
  try {
    const rl=require('node:readline').createInterface({input:server.stdout});
    let url;for await (const line of rl)if(line.startsWith('http')){url=line;break}
    const origin=new URL(url).origin;
    assert.equal((await fetch(origin+'/tracks')).status,403);
    assert.equal((await fetch(origin+'/backup.py')).status,404);
    browser=await chromium.launch({headless:true});
    const ctx=await browser.newContext({viewport:{width:1280,height:800}});
    const p=ctx.pages()[0]||await ctx.newPage();
    const failures=[];p.on('pageerror',e=>{console.error(e.message);failures.push(e.message)});
    p.setDefaultTimeout(4000);
    await p.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();failures.push('意外联网');return r.abort()});
    await p.goto(url);
    if(process.env.REAL==='1'){
      await p.waitForSelector('.seg');await p.waitForTimeout(500);
      console.log('实测统计',await p.evaluate(()=>({files:files.length,days:dates.length,invalid:result.invalid,duplicates:result.duplicates,points:[...result.days.values()].reduce((n,d)=>n+d.segs.reduce((t,s)=>t+s.points.length,0),0),segments:[...result.days.values()].reduce((n,d)=>n+d.segs.length,0),gaps:[...result.days.values()].reduce((n,d)=>n+d.gaps,0),jumps:[...result.days.values()].reduce((n,d)=>n+d.jumps,0),notice:document.getElementById('toast').textContent})));
    }
    await p.setInputFiles('#file',{name:'demo.gpx',mimeType:'application/gpx+xml',buffer:Buffer.from(gpx)});
    await p.locator('#count').filter({hasText:/^72$/}).waitFor();
    assert.equal(await p.locator('.seg').count(),2);
    assert.equal(await p.locator('#date').inputValue(),'2024-04-12');
    await p.waitForTimeout(350);
    if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/desktop.png'});
    await p.click('#prev');assert.equal(await p.locator('#date').inputValue(),'2024-04-11');
    assert(await p.isDisabled('#play'));await p.click('#next');
    await p.locator('.seg').first().click();assert.equal(await p.locator('#count').innerText(),'71');
    await p.click('#all');await p.click('#play');await p.waitForTimeout(450);await p.click('#play');
    assert(+(await p.inputValue('#scrub'))>0);
    await p.click('#tiles');await p.locator('dialog button').first().click();
    await p.selectOption('#gap','1800');assert.equal(await p.locator('.seg').count(),1);
    await p.setViewportSize({width:390,height:844});await p.waitForTimeout(300);await p.click('#fit');
    if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/mobile.png',fullPage:true});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.setInputFiles('#file',{name:'demo.csv',mimeType:'text/csv',buffer:Buffer.from('time;lat;lon;accuracy;annotation\n2024-04-11T03:04:00Z;30,1;120,1;4;"a;b"\n2024-04-11T03:04:10Z;30,1001;120,1001;5;"x"\n')});
    await p.locator('#count').filter({hasText:/^2$/}).waitFor();
    assert.deepEqual(failures,[]);console.log('导入、日期、分段、回放、移动端布局、默认离线、访问权限均通过');
  } finally {if(browser)await browser.close();server.kill();fs.rmSync(sandbox,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
