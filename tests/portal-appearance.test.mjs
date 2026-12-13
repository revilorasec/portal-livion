import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const script = read('livion-appearance.js');
const origin = 'https://portal.livionsolutions.com.br';
function setup({app = 'portal', embedded = false, storage} = {}) {
  const events = {};
  const button = {hidden:true, setAttribute(key, value){ this[key] = value; }, addEventListener};
  const dataset = {};
  function addEventListener(name, fn) { events[name] = fn; }
  const window = {};
  const parent = embedded ? {} : window;
  const document = {
    documentElement:{dataset}, currentScript:{dataset:{app}}, addEventListener,
    querySelector:()=>null, getElementById:()=>null, querySelectorAll:()=>[button]
  };
  runInNewContext(script, {document, window, parent, location:{origin}, addEventListener, localStorage:storage});
  events.DOMContentLoaded();
  return {events, dataset, parent, button};
}

test('Alterna pelo botão, salva a escolha e funciona com armazenamento bloqueado', () => {
  const values = new Map();
  const storage = {setItem:(k,v)=>values.set(k,v),getItem:k=>values.get(k)};
  const first = setup({storage});
  assert.equal(first.button.hidden, false);
  assert.equal(first.button['aria-label'], 'Ativar modo escuro');
  first.events.click();
  const next = setup({storage});
  assert.equal(next.dataset.livionTheme, 'dark');
  assert.equal(next.button['aria-label'], 'Ativar modo claro');
  next.events.click();
  assert.equal(setup({storage}).dataset.livionTheme, 'light');
  const isolated = setup();
  isolated.events.click();
  assert.equal(isolated.dataset.livionTheme, 'dark');
});

test('O app incorporado aceita somente temas válidos do portal pai', () => {
  const {events, dataset, parent, button} = setup({embedded:true, app:'hr'});
  assert.equal(button.hidden, true);
  const data = {type:'LIVION_APPEARANCE', theme:'dark'};
  events.message({source:{}, origin, data});
  events.message({source:parent, origin:'https://example.org', data});
  events.message({source:parent, origin, data:{...data, theme:'invalid'}});
  assert.equal(dataset.livionTheme, 'light');
  events.message({source:parent, origin, data});
  assert.equal(dataset.livionTheme, 'dark');
});

test('Entradas do portal e dos módulos locais incluem tema e controle acessível', () => {
  for (const [app,file] of [["portal","index.html"],["install","install-app.html"],["expenses","despesas-reembolsos-v2.html"],["inventory","estoque.html"],["shipping","expedicao/index.html"],["purchasing","compras-cotacoes.html"],["hours","horas-producao.html"],["performance","desempenho-funcionarios/index.html"],["finance","painel-financeiro/index.html"],["fiscal","olv-fiscal/index.html"],["claro","cliente-claro.html"],["vtal","vtal.html"]]) {
    const html = read(file);
    assert.ok(html.includes('data-app="' + app + '"'), file);
    assert.ok(html.includes('livion-appearance.css?'), file);
    assert.ok(html.includes('livion-appearance.js?'), file);
    assert.ok(html.includes('data-livion-toggle hidden aria-label="Ativar modo escuro"'), file);
  }
});
