import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {createRequire,stripTypeScriptTypes} from 'node:module';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';

const root=resolve(process.env.INVENTORY_TEST_ROOT||resolve(import.meta.dirname,'..'));
test('cadastro aceita finalidade e preserva autorização e auditoria',async()=>{
  const saved=[],audits=[];
  const db={from(table){const q={upsert(row){saved.push(row);return q},select(){return q},single:async()=>({data:{option_id:'purpose-1',...saved.at(-1)}}),insert:async row=>{audits.push({table,...row});return {error:null}}};return q}};
  const context=vm.createContext({createClient:()=>db,Deno:{env:{get:()=>''},serve(){}},crypto,console});
  const source=readFileSync(resolve(root,'supabase/functions/inventory-api/index.ts'),'utf8');
  vm.runInContext(stripTypeScriptTypes(source.replace(/^import .*;\r?\n/,'')),context);
  const call=async(actor,body)=>{context.args=[actor,body];return vm.runInContext('catalogOption(...args)',context)};
  const editor={email:'test@example.invalid',admin:false,actions:['estoque.editar_produto']};
  await assert.rejects(call({...editor,actions:[]},{option_type:'PURPOSE',value:'Expedição'}),/FORBIDDEN/);
  assert.equal(saved.length,0);
  const created=await call(editor,{option_type:'PURPOSE',value:' Expedição '});
  assert.equal(created.option.value,'Expedição');
  await call(editor,{option_type:'PURPOSE',value:'Expedição',option_id:'purpose-1',active:false});
  assert.equal(saved.at(-1).active,false);
  assert.equal(audits.length,2);
  await assert.rejects(call(editor,{option_type:'PURPOSE',value:' '}),/INVALID_CATALOG_OPTION/);
});

test('finalidades cadastradas aparecem nas saídas comuns e por subparte e mantêm o histórico',async()=>{
  const runtimeRequire=createRequire(resolve(process.env.CODEX_MCP_NODE_PATH||root,'package.json'));
  const imported=await import(pathToFileURL(runtimeRequire.resolve('playwright')).href);
  const {chromium}=imported.default||imported;
  const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try{
    const page=await browser.newPage(),errors=[],writes=[];
    page.on('pageerror',error=>errors.push(error.message));
    const fixture={stock:[{product_id:'P1',pn:'CAIXA',description:'Caixa teste',balance:20,unit:'UNIDADE',status:'ATIVO',stock_status:'OK'}, {product_id:'P2',pn:'SOLDA',description:'Solda teste',balance:10,unit:'QUILOGRAMA',status:'ATIVO',stock_status:'OK'}],recent:[],requesters:[{requester_id:'R1',name:'Solicitante teste',status:'ATIVO'}],suppliers:[],parts:[],monthly:[],consumption:[],dashboard:{},catalog:[{option_id:'C1',option_type:'PURPOSE',value:'Expedição',active:true},{option_id:'C2',option_type:'PURPOSE',value:'Manutenção',active:true}],permissions:{product:true,exit:true},user:{administrator:true,name:'Teste',email:'test@example.invalid'}};
    await page.addInitScript(()=>{
      sessionStorage.setItem('portal_inventory_token','test-only');
      window.BroadcastChannel=class{postMessage(data){queueMicrotask(()=>this.onmessage?.({data:{type:'PORTAL_TOKEN_RESPONSE',requestId:data.requestId,token:'test-only'}}))}close(){}};
    });
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.hostname==='kvfjjtkwxxbvzlicwnrz.supabase.co'){
        const path=url.pathname;
        if(route.request().method()==='POST'){
          const body=route.request().postDataJSON();writes.push({path,body});
          if(path.endsWith('/catalog-option')){
            let item=fixture.catalog.find(item=>item.option_id===body.option_id||item.value===body.value);
            if(item)Object.assign(item,body);else fixture.catalog.push({option_id:'C3',active:true,...body});
          }
          return route.fulfill({json:{ok:true,movement_id:'MOCK'}});
        }
        const json=path.includes('inventory-packaging-api')?{configurations:[{product_id:'P2',dispatch_unit:'ROLINHO',base_quantity_per_dispatch_unit:0.5,available_dispatch_quantity:20}]}:path.endsWith('/bootstrap')?{...fixture,catalog:fixture.catalog.filter(item=>item.active)}:{requests:[],files:[]};
        return route.fulfill({json});
      }
      if(url.hostname==='cdn.jsdelivr.net')return route.fulfill({contentType:'text/javascript',body:''});
      if(url.hostname!=='inventory.test')return route.abort();
      const path=resolve(root,'.'+url.pathname);
      if(!path.startsWith(root))return route.abort();
      try{return route.fulfill({body:readFileSync(path),contentType:({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'})[extname(path)]||'application/octet-stream'})}catch{return route.fulfill({status:404,body:''})}
    });
    await page.goto('https://inventory.test/estoque.html');
    await page.waitForFunction(()=>document.querySelector('#purposesCard'));
    await page.evaluate(()=>{document.querySelector('.nav button[data-v="cadastros"]').click()});
    await page.locator('#newPurpose').fill('Embalagem especial');
    await page.locator('#purposeAddForm button').click();
    await page.waitForFunction(()=>document.querySelector('#purposesCard').textContent.includes('Embalagem especial'));
    for(const [product,purpose,endpoint] of [['P1','EXPEDICAO','/movement'],['P2','Embalagem especial','/exit']]){
      await page.evaluate(()=>manualExit());
      assert.equal(await page.locator('#fPurpose').inputValue(),'');
      assert.match(await page.locator('#fPurpose').textContent(),/Expedição/);
      await page.selectOption('#fProduct',product);
      await page.fill('#fQty','1');
      await page.selectOption('#fParty','R1');
      await page.selectOption('#fPurpose',purpose);
      await page.evaluate(()=>saveFn());
      const write=writes.find(item=>item.path.endsWith(endpoint));
      assert.equal(write.body.purpose,purpose);
    }
    await page.locator('[data-disable-purpose="C3"]').click();
    await page.waitForFunction(()=>!document.querySelector('[data-disable-purpose="C3"]'));
    const labels=await page.evaluate(()=>[
      movementContext({purpose:'EXPEDICAO',source:'PORTAL'}),
      movementContext({purpose:'Embalagem especial',source:'PORTAL'}),
      movementContext({purpose:'MANUTENCAO',source:'PORTAL'})
    ]);
    assert.deepEqual(labels,['Expedição','Embalagem especial','Manutenção']);
    await page.evaluate(()=>manualExit());
    assert.doesNotMatch(await page.locator('#fPurpose').textContent(),/Embalagem especial/);
    await page.evaluate(()=>{closeModal();D.permissions.product=false;renderLists()});
    assert.equal(await page.locator('#purposeAddForm').count(),0);
    assert.equal(await page.locator('[data-disable-purpose]').count(),0);
    assert.match(await page.locator('#purposesCard').textContent(),/Expedição/);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
});
