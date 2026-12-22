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
  // Isolate the clipboard so the browser test never changes the user's clipboard.
  await p.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{
      writeText:async text=>{
        if (window.denyCopy) throw new Error('NotAllowedError');
        window.copiedText=text;
      }
    }});
  });
  const root='https://portal.livionsolutions.com.br';
  const png=readFileSync(new URL('../assets/app-icons/cotacoes-lpu-nokia-192.png',import.meta.url));
  let saves=0, editing=true, access=true, fail=false, failAccess=false, accessReads=0;
  const rows=Array.from({length:55},(_,i)=>({
    id:i+1,pn:i<2?'0001-AB':i>51?'Z-03':'XPT-'+i,maker:i%3?'Fábrica de Telecomunicações':'Equipamentos',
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
    if(u.pathname.endsWith('/list')) return json({rows,rights:{edit:editing,access}});
    if(u.pathname.endsWith('/photos')) return json(req.postDataJSON().ids.flatMap(id=>views.map(view=>({id,view,url:'data:image/png;base64,'+png.toString('base64')}))));
    if(u.pathname.endsWith('/access')){
      accessReads++;
      if (failAccess) return route.fulfill({status:503,json:{error:'SERVER_ERROR'},headers});
      return json({url:'https://example.org/',password:'00aB12',label:'Acesso'});
    }
    if(u.pathname.endsWith('/save')){
      const data=req.postDataBuffer().toString('latin1');
      if(fail){fail=false;return route.fulfill({status:503,json:{error:'SERVER_ERROR'},headers});}
      assert.ok(data.includes('name="TopView"'));
      const record=JSON.parse(data.split('name="record"')[1].split('\r\n\r\n')[1].split('\r\n')[0]);
      assert.equal(record.tim,21579); assert.equal(record.discount,4079);
      assert.equal('access_data' in record,false);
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
    await click('#toggleFilters');
    await click('#query-maker');
    assert.ok(await f.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth),'filtros '+width);
    await f.locator('#query-maker').press('Escape');
    if(process.env.LPU_SHOTS && [1366,360].includes(width)) await p.screenshot({path:process.env.LPU_SHOTS+'/filters'+width+'.png'});
    await click('#advanced summary');
    assert.ok(await f.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth),'mais filtros '+width);
    await click('#advanced summary');
    await click('#toggleFilters');
  }
  const theme = mode=>p.evaluate(theme=>document.querySelector('iframe').contentWindow.postMessage({type:'LIVION_APPEARANCE',theme},location.origin),mode);
  await click('nav [data-tab="result"]');
  await click('#sentOnly');
  assert.equal(await f.locator('#stats b').first().textContent(),'54');
  assert.equal(await f.locator('.group').count(),3);
  await click('#sentOnly');
  assert.equal(await f.locator('#stats b').first().textContent(),'55');
  for (const mode of ['light','dark']) {
    await theme(mode);
    await f.locator('html[data-livion-theme="'+mode+'"]').waitFor();
    const colors=await f.locator('.group .pill').evaluateAll(tags=>tags.map(el=>getComputedStyle(el).backgroundColor));
    assert.equal(new Set(colors).size,4);
    if(process.env.LPU_SHOTS) await p.screenshot({path:process.env.LPU_SHOTS+'/results-'+mode+'.png'});
  }
  await click('#toggleFilters');
  await click('#outcomes [value="Ganho"]');
  assert.equal(await f.locator('.group').count(),1);
  await click('#outcomes [value="Sem envio"]');
  assert.equal(await f.locator('.group').count(),2);
  await f.locator('#query-maker').fill('fabrica');
  assert.equal(await f.locator('.group').count(),1);
  await click('#options-maker label:not([hidden])');
  assert.equal(await f.locator('#query-maker').inputValue(),'');
  await click('#advanced summary');
  await f.locator('[name=priceMin]').fill('175,01');
  assert.equal(await f.locator('#stats b').first().textContent(),'0');
  await f.locator('[name=priceMin]').fill('175,00');
  assert.equal(await f.locator('#stats b').first().textContent(),'18');
  await click('#advanced summary');
  await click('#showMatches');
  await click('nav [data-tab="all"]');
  assert.equal(await f.locator('tr[data-id]').count(),18);
  await f.locator('#search').fill('3101');
  assert.equal(await f.locator('tr[data-id]').count(),1);
  await click('.link');
  await f.locator('#sheet').waitFor();
  await click('#back');
  await f.locator('#sheet').waitFor({state:'hidden'});
  assert.equal(await f.locator('tr[data-id]').count(),1);
  await f.locator('#search').fill('nenhum');
  await click('.empty [data-clear]');
  assert.equal(await f.locator('tr[data-id]').count(),40);
  await click('nav [data-tab="pn"]');
  assert.equal(await f.locator('.group strong').first().textContent(),'Z-03');
  await click('#repeated');
  assert.equal(await f.locator('.group').count(),2);
  assert.equal(await f.locator('#stats b').first().textContent(),'5');
  await click('nav [data-tab="result"]');
  assert.equal(await f.locator('#stats b').first().textContent(),'5');
  await click('nav [data-tab="pn"]');
  if(process.env.LPU_SHOTS) await p.screenshot({path:process.env.LPU_SHOTS+'/pn.png'});
  await f.locator('#pnOrder').selectOption('alpha');
  assert.equal(await f.locator('.group strong').first().textContent(),'0001-AB');
  await click('.group');
  assert.equal(await f.locator('tr[data-id]').count(),2);
  await click('[data-up]');
  await f.locator('#repeated:checked').waitFor();
  await click('#repeated');
  await click('nav [data-tab="maker"]');
  assert.equal(await f.locator('.group').count(),2);
  await click('#toggleFilters');
  await f.locator('#query-css').fill('3100');
  assert.equal(await f.locator('.group').count(),1);
  await click('nav [data-tab="send"]');
  assert.equal(await f.locator('.group').count(),1);
  await click('#filterActions [data-clear]');
  assert.equal(await f.locator('.group').count(),2);
  await click('#toggleFilters');
  await click('nav [data-tab="result"]');
  assert.equal(await f.locator('.group').count(),4);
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
  await f.locator('#password').waitFor();
  assert.equal(await f.locator('#title').textContent(),'CSS 3100');
  assert.equal(await f.locator('#again,#unmask,#showAccess').count(),0);
  assert.equal(await f.locator('#password').getAttribute('type'),'text');
  assert.equal(await f.locator('#password').inputValue(),'00aB12');
  assert.equal(await f.locator('#visit').getAttribute('href'),'https://example.org/');
  assert.equal(await f.locator('#visit').getAttribute('target'),'_blank');
  for (const width of [320,360,390,430,768,1366]) {
    await p.setViewportSize({width,height:820});
    assert.ok(await f.locator('#fields').evaluate(el=>el.scrollWidth<=el.clientWidth));
    if (process.env.LPU_SHOTS && [320,1366].includes(width)) await p.screenshot({path:process.env.LPU_SHOTS+'/access'+width+'.png'});
  }
  await click('#copyPassword');
  await f.getByText('Copiada ✓').waitFor();
  assert.equal(await f.locator('body').evaluate(()=>window.copiedText),'00aB12');
  await click('#back');await f.locator('#sheet').waitFor({state:'hidden'});
  await p.setViewportSize({width:320,height:820});
  failAccess=true;
  await click('.link');
  await f.locator('#credentials button').waitFor();
  assert.equal(await f.locator('#password').count(),0);
  failAccess=false;
  await click('#credentials button');
  await f.locator('#password').waitFor();
  await f.locator('body').evaluate(()=>{window.denyCopy=true;});
  await click('#copyPassword');
  await f.getByText(/Senha selecionada/).waitFor();
  assert.ok(await f.locator('#password').evaluate(el=>el.selectionStart===0&&el.selectionEnd===el.value.length));
  await click('#back');await f.locator('#sheet').waitFor({state:'hidden'});
  await click('nav [data-tab="pn"]');
  await f.locator('#search').fill('0001-AB');
  await click('.group');
  assert.equal(await f.locator('tr[data-id]').count(),2);
  await click('#create');
  assert.ok(await f.locator('#copyPassword').isDisabled());
  assert.ok(await f.locator('#visit').isHidden());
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
  await f.locator('#password').waitFor();
  assert.ok(await f.locator('#password').evaluate(el=>el.readOnly));
  assert.ok(await f.locator('#visit').isVisible());
  await click('#back');await f.locator('#sheet').waitFor({state:'hidden'});
  access=false;
  const before=accessReads;
  await click('#reload');
  await f.locator('#reload:enabled').waitFor();
  await click('.link');
  assert.equal(await f.locator('#credentials,#copyPassword,#visit,#password').count(),0);
  assert.equal(accessReads,before);
  assert.ok(await f.locator('#save').isHidden());
  assert.ok(await f.locator('#pn').getAttribute('readonly')!==null);
  assert.deepEqual(errors,[]);
});
