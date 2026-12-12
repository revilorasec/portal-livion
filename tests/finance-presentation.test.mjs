import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {presentSnapshot, presentationVersion} from '../painel-financeiro/presentation.mjs';

test('presentation preserves the complete original snapshot, data, scripts and source metadata', () => {
  const original='<!doctype html><html lang="pt-BR"><head><meta name="source" content="fixture"></head><body><script type="application/json">{"rows":[{"amount":null,"document":"TEST-01"}]}</script><script>window.fixture=42;</script><div class="pd-dashboard">Dados fictícios</div></body></html>';
  const shown=presentSnapshot(original), start=shown.indexOf('<style data-finance-presentation='), end=shown.lastIndexOf('</body>');
  assert.equal(shown.slice(0,start)+shown.slice(end),original);
  assert.ok(shown.includes('data-finance-presentation="'+presentationVersion+'"'));
});

test('hash verification and stale-load guard precede visual adaptation; sandbox and credential bridge stay isolated', () => {
  const app=readFileSync(new URL('../painel-financeiro/app.mjs',import.meta.url),'utf8');
  const verify=app.indexOf("if (hash !== response.headers.get('x-snapshot-sha256'))"), render=app.indexOf('srcdoc = presentSnapshot(html)');
  assert.ok(verify>0 && render>verify);
  assert.match(app.slice(verify,render),/if \(current !== generation\) return/);
  const shell=readFileSync(new URL('../painel-financeiro/index.html',import.meta.url),'utf8');
  assert.match(shell,/sandbox="allow-scripts allow-downloads allow-modals"/);
  assert.doesNotMatch(shell,/allow-same-origin/);
});
