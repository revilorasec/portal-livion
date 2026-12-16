// Visual-only enhancement of the verified private snapshot. No rows, queries or handlers change.
export const presentationVersion = '2026.12.13.1';
export const financeStyles = `
@media screen {
  .pd-dashboard :is(.pd-heading,.fh-hero,.fh-home-toolbar) h2 {font-size:clamp(20px,1.8vw,23px);font-weight:600;letter-spacing:-.015em}
  .pd-dashboard :is(.fh-metric,.pd-cash-metric) {border:1px solid var(--border);border-inline-start:3px solid light-dark(#80add6,#6796c6);font-variant-numeric:tabular-nums;line-height:1.45}
  .pd-dashboard :is(.fh-metric,.pd-cash-metric) :is(strong,b) {font-weight:700;font-size:1.14em;overflow-wrap:anywhere}
  .pd-dashboard .fh-period {padding:10px 12px;margin-block:10px;border-radius:10px;background:light-dark(#edf4fb,#1f3249)}
  .pd-dashboard .fh-period :is(label,input,select),.pd-dashboard .fh-home-horizon {font-weight:600;color:var(--text);font-variant-numeric:tabular-nums}
  .pd-dashboard .fh-status--late {font-weight:700}

  html[data-palette] { color-scheme:light!important }
  html[data-palette=dark] { color-scheme:dark!important; background:#0c1220 }
  html[data-palette=dark] :is(body,.pd-dashboard,.ea-manager) { --background:#0c1220;--surface:#151f30;--card:#151f30;--border:#33465e;--text:#edf2fa;--secondary:#b4c4d8;color-scheme:dark!important;background:#0c1220!important;color:#edf2fa!important }
  html[data-palette=dark] :is(.fh-metric,.pd-cash-metric,.fh-details,.pd-alert,.fh-compact-alerts,.pd-full-table,table,th,td,fieldset,select,input,textarea) {background:#151f30!important;color:#edf2fa!important;border-color:#33465e!important}
}
.pd-dashboard,.ea-manager{--text:light-dark(#243747,#edf2f5);--secondary:light-dark(#596b78,#bdcad3);--border:light-dark(#dfe5e8,#4c5963);--accent:light-dark(#21486b,#b1d1eb);color:var(--text);font-size:14px;line-height:1.5;min-width:0}
.pd-action{min-height:44px!important;padding:10px 15px!important;border:1px solid light-dark(#e8e2ca,#615639)!important;border-radius:7px!important;background:light-dark(#fcf9ed,#393322)!important;color:light-dark(#615634,#f8e6a7)!important;font-weight:600!important;box-shadow:none!important;transform:none!important;white-space:normal!important}
.pd-action--primary,.pd-action--selected,.pd-action--report{background:light-dark(#eaf0f6,#243d59)!important;border-color:light-dark(#ccd9e5,#426182)!important;color:light-dark(#345374,#d6e9ff)!important}
.pd-action:hover:not(:disabled){filter:brightness(.96);box-shadow:none!important;transform:none!important}
.pd-action:focus-visible,.pd-full-table button:focus-visible,.pd-ledger-controls :focus-visible,.ea-manager :focus-visible{outline:3px solid #3b7099;outline-offset:3px}
.pd-dashboard :is(input,select,textarea),.ea-manager :is(input,select,textarea){min-height:44px;max-width:100%;font:inherit;color:var(--text);border-radius:7px;box-sizing:border-box}
.pd-dashboard :is(input[type=checkbox],input[type=radio]),.ea-manager :is(input[type=checkbox],input[type=radio]){min-height:22px;min-width:22px}
.pd-dashboard :is(.fh-metric,.pd-cash-metric,.fh-details,.pd-alert,.fh-compact-alerts),.ea-manager fieldset{border-radius:10px;box-shadow:none}
.pd-dashboard :is(.pd-heading h2,.fh-hero h2,.fh-home-toolbar h2){font-size:26px;letter-spacing:-.025em;line-height:1.3}
.pd-dashboard :is(.pd-compact-actions,.fh-home-toolbar,.pd-ledger-controls,.fh-filters,.pd-period-shortcuts){gap:10px;flex-wrap:wrap;align-items:center}
.pd-dashboard :is(.pd-footnote,.pd-list-count,.pd-freshness){font-size:13px;color:var(--secondary)}
.pd-full-table{max-width:100%;box-shadow:none;border-radius:10px;overscroll-behavior:contain}
.pd-full-table :is(td,th){padding:13px 12px;line-height:1.5}.pd-full-table th{color:var(--secondary);background:var(--background,#fff);font-size:12px}.pd-full-table th button{min-height:40px}
.finance-mobile-sort{display:none}.fh-direction,.fh-status,.pd-check-status{border-radius:5px;font-size:12px;font-weight:600}
.pd-dashboard .fh-status--done{background:light-dark(#e8f3eb,#143c2d);color:light-dark(#22633f,#a1ebc0)}
.pd-dashboard :is(.fh-status--review,.pd-check-status){background:light-dark(#fff2cf,#483813);color:light-dark(#805400,#ffda8b)}
.pd-dashboard :is(.fh-status--late,.fh-direction--outflow){background:light-dark(#fdecee,#491d2a);color:light-dark(#a32934,#ffb3c2)}
@media(max-width:760px){
 .pd-dashboard :is(.fh-home-toolbar,.fh-hero,.fh-filters,.fh-period,.pd-ledger-controls,.pd-cash-filters,.pd-period-shortcuts,.pd-compact-actions){align-items:stretch;gap:10px}
 .pd-dashboard :is(.fh-home-toolbar,.fh-hero){flex-direction:column}.pd-dashboard .fh-home-toolbar>.pd-action{flex:0 0 auto!important}.pd-dashboard .fh-home-horizon{flex-wrap:wrap}
 .pd-dashboard :is(.fh-home-toolbar,.pd-compact-actions,.fh-filters,.pd-period-shortcuts)>.pd-action{flex:1 1 135px}
 .pd-dashboard :is(.fh-period,.pd-cash-filters,.pd-ledger-controls) label{flex:1 1 130px;min-width:0;max-width:100%}
 .pd-dashboard :is(.fh-period input,.pd-ledger-search input,.pd-cash-filters input){min-width:0;width:100%;font-size:16px}
 .pd-dashboard :is(.pd-heading h2,.fh-home-toolbar h2){font-size:23px}
 .pd-dashboard :is(.pd-detail,.pd-check-body,.fh-scenario-grid,.pd-project-links,.pd-history-summary){grid-template-columns:minmax(0,1fr)}
 .pd-full-table.finance-cards{max-height:72dvh;overflow:auto}.finance-cards table{display:block;min-width:0!important;width:100%}.finance-cards caption{display:block;padding:12px}
 .finance-cards thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.finance-cards tbody{display:block;padding:10px}
 .finance-cards tr{display:block;margin-bottom:10px;border:1px solid var(--border);border-radius:8px;padding:6px;background:var(--background,#fff)}
 .finance-cards td,.finance-cards td:first-child{display:grid;grid-template-columns:minmax(90px,.7fr) minmax(0,1fr);gap:10px;min-width:0;max-width:none;padding:9px 4px;text-align:left!important;white-space:normal!important;overflow-wrap:anywhere}
 .finance-cards td:before{content:attr(data-finance-label);font-size:12px;color:var(--secondary);font-weight:600}.finance-cards td[colspan]{display:block}.finance-cards td[colspan]:before{display:none}
 .finance-cards .pd-row-detail{min-width:0;max-width:100%;white-space:normal;overflow-wrap:anywhere;min-height:44px}
 .finance-mobile-sort{display:grid;gap:6px;padding:12px;color:var(--secondary);font-size:12px}.finance-mobile-sort select{width:100%;min-height:44px;padding:8px;border:1px solid var(--border);border-radius:7px;background:var(--background,#fff);color:var(--text);font-size:16px}
 .ea-manager .ea-percent,.ea-manager .ea-supplier-batch{flex-wrap:wrap;max-width:100%;gap:10px}.ea-manager .ea-percent input{max-width:110px}.ea-manager :is(input,select,textarea){font-size:16px}
 .ea-manager .ea-erp-info dl{grid-template-columns:1fr}.ea-manager .ea-list>button{grid-template-columns:minmax(0,1fr)}.ea-manager .ea-actions{flex-wrap:wrap}.ea-manager .ea-actions>button{flex:1 1 130px}
}
@media print{.finance-mobile-sort{display:none!important}.finance-cards table{display:table}.finance-cards thead{position:static;clip-path:none;width:auto;height:auto}.finance-cards tbody{display:table-row-group}.finance-cards tr{display:table-row}.finance-cards td{display:table-cell}.finance-cards td:before{display:none}}
`;

// Annotate only authored ledgers; existing React data/sort/detail/export handlers stay intact.
export function enhanceFinanceTables() {
  let scheduled = false;
  const enhance = () => {
    scheduled = false;
    document.querySelectorAll('.pd-full-table').forEach(wrap => {
      const table = wrap.querySelector('table'), headers = [...(table?.tHead?.rows[0]?.cells || [])];
      if (!headers.length) return;
      wrap.classList.add('finance-cards');wrap.tabIndex = 0;wrap.setAttribute('role', 'region');wrap.setAttribute('aria-label', table.getAttribute('aria-label') || 'Registros financeiros');
      for (const body of table.tBodies) for (const row of body.rows) [...row.cells].forEach((cell, index) => {
        const label = headers[index]?.textContent.replace(/[↑↓]/g, '').trim() || 'Detalhes';
        if (cell.dataset.financeLabel !== label) cell.dataset.financeLabel = label;
      });
      if (!wrap.querySelector(':scope > .finance-mobile-sort') && headers.some(th => th.querySelector('button'))) {
        const label = document.createElement('label'), select = document.createElement('select');
        label.className = 'finance-mobile-sort';label.textContent = 'Ordenar lista';select.setAttribute('aria-label', 'Ordenar lista financeira');
        const placeholder = document.createElement('option');placeholder.value = '';placeholder.textContent = 'Escolha uma coluna';select.append(placeholder);
        headers.forEach((header, index) => {if (!header.querySelector('button')) return;const option = document.createElement('option');option.value = String(index);option.textContent = header.textContent.replace(/[↑↓]/g, '').trim();select.append(option);});
        select.onchange = () => {if (select.value !== '') table.tHead.rows[0].cells[Number(select.value)].querySelector('button')?.click();select.value = '';};
        label.append(select);wrap.prepend(label);
      }
    });
  };
  new MutationObserver(() => {if (!scheduled) {scheduled = true;requestAnimationFrame(enhance);}}).observe(document.body, {childList:true, subtree:true, characterData:true});
  enhance();
}

function followAppearance(initial) {
  const set = value => {
    if (value === 'dark' || value === 'light') document.documentElement.dataset.palette = value;
  };
  set(initial);
  window.addEventListener('message', event => {
    if (event.source === parent && event.data?.type === 'LIVION_APPEARANCE') set(event.data.theme);
  });
}

export function presentSnapshot(html) {
  const initial = globalThis.document?.documentElement?.dataset.livionTheme === 'dark' ? 'dark' : 'light';
  // Only after SHA-256 verification by app.mjs; the original stays in private storage.
  const addition = '<style data-finance-presentation="' + presentationVersion + '">' + financeStyles + '</style><script>(' + followAppearance.toString() + ')(' + JSON.stringify(initial) + ');(' + enhanceFinanceTables.toString() + ')();</script>';
  const end = html.toLowerCase().lastIndexOf('</body>');
  return end < 0 ? html + addition : html.slice(0, end) + addition + html.slice(end);
}
