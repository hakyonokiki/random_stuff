const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
(async () => {
const dir = path.resolve(process.argv[2]);
const original = process.argv[3] ? await fs.readFile(process.argv[3]) : null;
const second = process.argv[4] ? await fs.readFile(process.argv[4]) : null;
const mime = { '.js':'application/javascript','.css':'text/css','.html':'text/html','.forma':'text/plain' };
const server = http.createServer(async (req,res) => {
  try {
    const file = path.basename(new URL(req.url,'http://127.0.0.1').pathname) || 'index.html';
    const data = await fs.readFile(path.join(dir,file));
    res.writeHead(200,{'Content-Type':mime[path.extname(file)] || 'application/octet-stream'});
    res.end(data);
  } catch { res.statusCode=404; res.end(); }
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try {
  browser=await chromium.launch({
    executablePath:process.env.CHROME_BIN,
    args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader']
  });
  const page = await browser.newPage({viewport:{width:390,height:780}, isMobile:true, hasTouch:true});
  const unexpected=[];
  page.on('pageerror', e=>unexpected.push(String(e)));
  const origin='http://127.0.0.1:'+server.address().port;
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(origin)) return route.continue();
    unexpected.push('Unexpected request: '+url);
    return route.abort();
  });
  await page.goto(origin+'/index.html');
  await page.locator('#status[data-kind=success]').waitFor();
  await page.locator('canvas').waitFor();
  if (original) {
    await page.evaluate(source=>window.openForma(source,'preview-only.forma'),original.toString('base64'));
    await page.locator('#status[data-kind=warning]').waitFor();
    assert.equal(await page.locator('#filename').textContent(),'preview-only.forma');
  }
  const before=await page.locator('canvas').screenshot();
  const box=await page.locator('canvas').boundingBox();
  await page.mouse.move(box.width*0.52,box.height*0.48);
  await page.mouse.down();
  await page.mouse.move(box.width*0.77,box.height*0.58,{steps:10});
  await page.mouse.up();
  const rotated=await page.locator('canvas').screenshot();
  assert(!before.equals(rotated),'orbit must change rendered image');
  await page.mouse.wheel(0,-450);
  await page.waitForTimeout(140);
  const zoomed=await page.locator('canvas').screenshot();
  assert(!rotated.equals(zoomed),'zoom must change rendered image');
  await page.locator('#reset').click();
  const restored=await page.locator('canvas').screenshot();
  assert(before.equals(restored),'reset must restore initial image');
  if (process.env.SMOKE_SCREENSHOT) await page.screenshot({path:process.env.SMOKE_SCREENSHOT});
  if (second) {
    await page.evaluate(source=>window.openForma(source,'another-preview-only.forma'),second.toString('base64'));
    await page.locator('#status[data-kind=warning]').waitFor();
    assert.equal(await page.locator('#filename').textContent(),'another-preview-only.forma');
  }
  await page.evaluate(source=>window.openForma(source,'cube.forma'),Buffer.from('cube = box(1,1,1)').toString('base64'));
  await page.locator('#status[data-kind=success]').waitFor();
  await page.evaluate(source=>window.openForma(source,'broken.forma'),Buffer.from('this is not valid Forma').toString('base64'));
  await page.locator('#status[data-kind=error]').waitFor();
  await page.evaluate(()=>window.openForma('/w==','bad encoding.forma'));
  await page.getByText('Это не текстовый файл Forma в UTF-8.').waitFor();
  assert.deepEqual(unexpected,[]);
  console.log('PASS: packaged demo; optional preview-only files; orbit; zoom; reset; valid model; malformed Forma; malformed UTF-8; no external requests');
} finally { await browser?.close(); server.close(); }
})().catch(err=>{console.error(err);process.exit(1)});
