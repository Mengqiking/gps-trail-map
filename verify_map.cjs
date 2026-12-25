const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const url=pathToFileURL(process.env.HOME+'/Library/Application Support/GPSLogger/行迹-离线轨迹地图.html').href;
(async()=>{
  const browser=await chromium.launch({headless:true});
  try {
    const ctx=await browser.newContext({viewport:{width:1440,height:960},offline:true});
    const page=ctx.pages()[0]||await ctx.newPage(), errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.log(e.message.slice(0,120))});
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('外部请求')});
    page.setDefaultTimeout(5500);
    await page.goto(url);await page.waitForSelector('.dayRow');
    const read=async()=>page.evaluate(()=>({date:$('date').value,points:points.length,km:$('km').textContent,segments:$('segments').textContent,area:map.getZoom(),visible:points.every(p=>map.getBounds().contains(p)),local:!!document.querySelector('.leaflet-offline-pane canvas')}));
    const shot=async name=>{await page.waitForTimeout(350);if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+name+'.png'})};
    const total=await read();console.log(total);
    await shot('all');
    let counts=0;
    for(const date of await page.evaluate(()=>dates)){
      await page.selectOption('#date',date);
      const r=await read();console.log(r);
      assert(r.visible&&r.local);counts+=r.points;
      if(date.endsWith('25'))await shot('detail');
      if(date.endsWith('23'))await shot('journey');
    }
    assert.equal(counts,total.points);
    await page.click('#all');await page.click('#links');assert.equal((await read()).km,total.km);
    await page.click('#links');await page.click('#play');await page.waitForTimeout(450);await page.click('#play');
    assert(+(await page.inputValue('#scrub'))>0);
    await page.setViewportSize({width:390,height:844});await page.waitForTimeout(350);await page.click('#fit');await shot('phone');
    assert.deepEqual(errors,[]);
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
