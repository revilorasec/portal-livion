// Exercise the production ZXing entry point without opening a real camera.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(__dirname+'/despesas-reembolsos-v2.js','utf8');

function harness(start=async()=>{}){
  const stopped=[],fills=[],resolved=[],constraints=[],nodes={};
  const node=id=>nodes[id]??={classList:{add(){},remove(){}},textContent:'',innerHTML:''};
  let decode;
  class Reader{
    async decodeFromConstraints(input,video,callback){
      constraints.push(input);
      assert.equal(video,node('qrZxingVideo'));
      const controls={stop(){stopped.push('stop')}};
      decode=text=>callback({getText:()=>text},null,controls);
      await start();
      return controls;
    }
  }
  const context=vm.createContext({
    $:node,window:{ZXingBrowser:{BrowserMultiFormatReader:Reader,BrowserQRCodeReader:Reader}},
    console:{error(){},warn(){}},setTimeout,clearTimeout,
    localFiscalFromQr:text=>({text}),fillFiscal:data=>fills.push(data.text),
    resolveFiscalQr:text=>resolved.push(text)
  });
  const entry=['loadZxingScanner','startQrScan','stopQrScan','finishQrScan'].map(name=>{
    const line=source.split(/\r?\n/).find(l=>l.startsWith('async function '+name+'('));
    assert.ok(line,name);
    return line;
  }).join('\n');
  vm.runInContext(`let qrSession=0,qrScanner=null,qrNativeStream=null,qrNativeTimer=null,qrNativeVideo=null,
    qrScanDone=false,qrFallbackTimer=null,qrScanEngine='',qrZxingControls=null,qrZxingReader=null;
    ${entry}`,context);
  return {stopped,fills,resolved,constraints,node,context,decode:text=>decode(text)};
}

test('o leitor solicita a câmera traseira e dispensa áudio',async()=>{
  const h=harness();
  await h.context.startQrScan();
  assert.equal(h.constraints[0].video.facingMode.ideal,'environment');
  assert.equal(h.constraints[0].audio,false);
  await h.context.stopQrScan();
  assert.equal(h.stopped.length,1);
});
test('a mesma leitura libera a câmera e processa a nota uma única vez',async()=>{
  const h=harness();
  await h.context.startQrScan();
  h.decode('https://example.test/qr');h.decode('https://example.test/qr');
  await new Promise(r=>setTimeout(r,10));
  assert.deepEqual(h.fills,['https://example.test/qr']);
  assert.deepEqual(h.resolved,h.fills);
  assert.equal(h.stopped.length,1);
});
test('cancelar durante a permissão descarta a câmera e ignora leituras tardias',async()=>{
  let release;
  const h=harness(()=>new Promise(r=>release=r));
  const opening=h.context.startQrScan();
  await new Promise(setImmediate);
  await h.context.stopQrScan();release();await opening;
  h.decode('late');
  assert.equal(h.stopped.length,1);
  assert.deepEqual(h.fills,[]);
});
test('permissão negada oferece uma alternativa sem reabrir a câmera',async()=>{
  const h=harness(async()=>{throw Object.assign(Error('Denied'),{name:'NotAllowedError'})});
  await h.context.startQrScan();
  assert.match(h.node('scanStatus').textContent,/permissão.*foto/i);
  assert.equal(h.constraints.length,1);
});
test('a biblioteca sob demanda não liga a câmera se o usuário já fechou o leitor',async()=>{
  let resolve;
  const h=harness(),lib=h.context.window.ZXingBrowser;
  h.context.window.ZXingBrowser=null;
  h.context.window.__zxingQrLoading=new Promise(r=>resolve=r);
  const pending=h.context.startQrScan();
  await new Promise(setImmediate);
  await h.context.stopQrScan();resolve(lib);await pending;
  assert.equal(h.constraints.length,0);
});
