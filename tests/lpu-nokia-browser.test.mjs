import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { views } from '../cotacoes-lpu-nokia/domain.mjs';

test('cotação, prazo, preço, fotos e acesso em seis larguras', {skip:!process.env.PLAYWRIGHT_PACKAGE}, async t=>{
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_PACKAGE));
  const b=await chromium.launch({headless:true,channel:process.env.LPU_BROWSER || 'chrome'});
  t.after(()=>b.close());
  const p=await b.newPage();
  p.setDefaultTimeout(4500);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const root='https://portal.livionsolutions.com.br';
  const png=readFileSync(new URL('../assets/app-icons/cotacoes-lpu-nokia-192.png',import.meta.url));
  let saves=0, editing=true, fail=false;
  const rows=Array.from({length:55},(_,i)=>({
    id:i+1,pn:i<2?'0001-AB':'XPT-'+i,maker:i%3?'Fábrica de Telecomunicações':'Equipamentos',
    description:'Módulo óptico com interface de comunicação',css:String(3100+i),revision:1,
    due:i===2?null:'2026-02-28',tim:21579,discount:4079,price:17500,photos:i%2?[]:views,
    sent:i!==0,approved:i%3===0?null:i%3===1,notes:''
  }));
  await p.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url());
    if (u.origin===root) {
      if (u.pathname==='/') return route.fulfill({contentType:'text/html',body:'<style>*{margin:0;border:0}iframe{width:100vw;height:100vh}</style><script>window.__PORTAL_GET_TOKEN__=async()=>"test-session-only"</script><iframe src="/cotacoes-lpu-nokia/index.html"></iframe>'});
      if (!/^\/(cotacoes-lpu-nokia\/|livion-)[a-z.0-9-]+$/.test(u.pathname)) return route.abort();
      return route.fulfill({path:fileURLToPath(new URL('..'+u.pathname,import.meta.url)),contentType:u.pathname.endsWith('css')?'text/css':u.pathname.endsWith('html')?'text/html':'text/javascript'});
    }
    if (u.hostname!=='kvfjjtkwxxbvzlicwnrz.supabase.co') return route.abort();
    const headers={'Access-Control-Allow-Origin':root,'Access-Control-Allow-Headers':'authorization,content-type'};
    const json=data=>route.fulfill({json:data,headers});
    if(req.method()==='OPTIONS') return route.fulfill({headers});
    if(u.pathname.endsWith('/list')) return json({rows,rights:{edit:editing,access:editing}});
    if(u.pathname.endsWith('/photos')) return json(req.postDataJSON().ids.flatMap(id=>views.map(view=>({id,view,url:'data:image/png;base64,'+png.toString('base64')}))));
    if(u.pathname.endsWith('/access')) return json({url:'https://example.org/',password:'fake',label:'Acesso'});
    if(u.pathname.endsWith('/save')){
      const data=req.postDataBuffer().toString('latin1');
      if(fail){fail=false;return route.fulfill({status:503,json:{error:'SERVER_ERROR'},headers});}
      assert.ok(data.includes('name="TopView"'));
      const record=JSON.parse(data.split('name="record"')[1].split('\r\n\r\n')[1].split('\r\n')[0]);
      assert.equal(record.tim,21579); assert.equal(record.discount,4079);
      saves++;
      return json({...rows[0],id:77,css:record.css});
    }
    return route.abort();
  });
  await p.goto(root);
  const f=p.frameLocator('iframe');
  const click=selector=>f.locator(selector).first().click();
  await f.locator('tbody').waitFor();
  for (const width of [1366,768,430,390,360,320]) {
    await p.setViewportSize({width,height:820});
    await p.waitForTimeout(110);
    const metrics=await f.locator('body').evaluate(el=>[el.scrollWidth,el.clientWidth]);
    assert.ok(metrics[0]<=metrics[1],width+'px overflow '+metrics);
    if(process.env.LPU_SHOTS && [1366,360].includes(width)) await p.screenshot({path:process.env.LPU_SHOTS+'/list'+width+'.png'});
  }
  const theme = mode=>p.evaluate(theme=>document.querySelector('iframe').contentWindow.postMessage({type:'LIVION_APPEARANCE',theme},location.origin),mode);
  await theme('dark');
  await f.locator('html[data-livion-theme="dark"]').waitFor();
  await click('nav [data-tab="maker"]');
  assert.equal(await f.locator('.group').count(),2);
  await click('nav [data-tab="result"]');
  assert.equal(await f.locator('.group').count(),3);
  await click('nav [data-tab="all"]');
  await f.locator('tbody img[src]').first().waitFor();
  await click('tbody .thumb');
  await f.locator('#zoom').waitFor();
  await click('#closeZoom');
  await f.locator('#zoom').waitFor({state:'hidden'});
  if (process.env.LPU_SHOTS) await p.screenshot({path:process.env.LPU_SHOTS+'/dark.png'});
  await theme('light');
  await click('nav [data-tab="send"]');
  await f.getByRole('button',{name:/Não cotados 1/}).last().click();
  await click('.group');
  assert.equal(await f.locator('tr[data-id]').count(),1);
  await click('.link');
  await f.locator('#previous section').waitFor();
  await click('#showAccess');await f.locator('#password').waitFor();
  assert.equal(await f.locator('#password').getAttribute('type'),'password');
  await click('#back');await f.locator('#sheet').waitFor({state:'hidden'});
  await click('nav [data-tab="pn"]');
  await f.locator('#search').fill('0001-AB');
  await click('.group');
  assert.equal(await f.locator('tr[data-id]').count(),2);
  await click('#create');
  await f.locator('#pn').fill('0001-AB');
  p.on('dialog',d=>d.accept());
  await click('[data-use="1"]');
  await f.locator('#css').fill('12345');
  await f.locator('#discount').fill('40,79');
  assert.match(await f.locator('#price').textContent(),/175,00/);
  await f.locator('#TopView input').last().setInputFiles({name:'TopView.png',mimeType:'image/png',buffer:png});
  await f.locator('#TopView img[src^="blob:"]').waitFor();
  assert.equal(await f.locator('.gallery section').count(),4);
  assert.ok(await f.locator('#fields').evaluate(el=>el.scrollWidth<=el.clientWidth));
  if(process.env.LPU_SHOTS) await p.screenshot({path:process.env.LPU_SHOTS+'/editor.png'});
  fail=true;await click('#save');
  await f.getByText(/não conseguiu concluir/).waitFor();
  assert.equal(await f.locator('#css').inputValue(),'12345');
  await click('#save');await f.locator('#sheet').waitFor({state:'hidden'});
  assert.equal(saves,1);
  editing=false; await click('#reload');
  await f.locator('#create').waitFor({state:'hidden'});
  await click('.link');
  assert.equal(await f.locator('#showAccess').count(),0);
  assert.ok(await f.locator('#save').isHidden());
  assert.ok(await f.locator('#pn').getAttribute('readonly')!==null);
  assert.deepEqual(errors,[]);
});
