(function(){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const $=id=>document.getElementById(id);
 window.olvRTCForm=(draft,tax)=>{
  const rtc=tax.rtc||{},isReturn=['5916','6916'].includes(draft.cfop);
  const activities=[['','Selecionar'],['01','01 - Revenda / industrialização'],['02','02 - Outros bens sem ICMS'],['03','03 - Industrialização incentivada ZFM'],['04','04 - Outros bens incentivados ZFM'],['90','90 - Operação não tributável']];
  const rows=draft.itens.map((item,index)=>{
   const entry=rtc.items?.[index]||rtc,code=entry.cClassTrib||(isReturn?'410999':''),activity=entry.cAtivSN||(code==='410999'?'90':'');
   return `<tr data-rtc-item="${index}"><td>${index+1} · ${esc(item.codigo)}<br>${esc(item.descricao)}</td><td><select data-rtc="cClassTrib" required aria-label="Classificação IBS/CBS do item ${index+1}"><option value="">Selecionar enquadramento</option><option value="410999" ${code==='410999'?'selected':''}>410999 · Operação não onerosa</option><option value="000001" ${code==='000001'?'selected':''}>000001 · Tributação integral</option></select></td><td><input data-rtc="cst" value="${code.slice(0,3)}" readonly size="3" aria-label="CST IBS/CBS do item ${index+1}"></td><td><select data-rtc="cAtivSN" required aria-label="Atividade do Simples do item ${index+1}">${activities.map(([v,label])=>`<option value="${v}" ${v===activity?'selected':''}>${label}</option>`).join('')}</select></td>${[['ibsUF','IBS estadual'],['ibsMun','IBS municipal'],['cbs','CBS']].map(([key,label])=>`<td><input data-rtc="${key}" type="number" min="0" max="100" step="0.0001" value="${esc(entry[key]??'')}" aria-label="Alíquota ${label} do item ${index+1}"></td>`).join('')}</tr>`;
  }).join('');
  return `<fieldset id="rtcFields" style="margin-top:20px;padding:16px;border:1px solid #dbe1e8;border-radius:8px"><legend>IBS e CBS · conferência da emissão</legend><p>RH Comércio: Simples Nacional (CRT 1). Retorno dos bens do cliente sem venda: confira <b>CST 410 / cClassTrib 410999 / atividade 90</b>. A cobrança pelo serviço de conserto é uma operação distinta. <a href="https://dfe-portal.svrs.rs.gov.br/Cff/ClassificacaoTributaria" target="_blank" rel="noopener">Tabela oficial</a></p><div style="overflow:auto"><table><thead><tr><th>Item</th><th>cClassTrib</th><th>CST</th><th>Atividade Simples</th><th>IBS UF %</th><th>IBS município %</th><th>CBS %</th></tr></thead><tbody>${rows}</tbody></table></div><p id="rtcCalculation" role="status"></p><label style="display:block;margin:12px 0"><input type="checkbox" id="rtcNonOnerous" ${rtc.nonOnerousConfirmed?'checked':''}> Confirmo movimentação não onerosa dos próprios bens do cliente, sem venda ou cobrança por esses bens.</label><div id="rtcRegularFields"><label style="display:block;margin:12px 0"><input type="checkbox" id="rtcRegular" ${rtc.regularConfirmed?'checked':''}> A contabilidade confirmou a apuração regular de IBS/CBS desta operação da RH Comércio.</label><label>Ano das alíquotas <input id="rtcRateYear" type="number" min="2026" max="2099" value="${esc(rtc.rateYear||'')}" placeholder="AAAA"></label><p>As alíquotas de teste de 2026 não se aplicam ao Simples (LC 214/2025, art. 348, III, c). A opção de 2027 e as alíquotas não são presumidas. Outras classificações exigem implementação específica.</p></div><label style="display:block;margin:12px 0"><input type="checkbox" id="rtcReviewed" required> Conferi os códigos e o enquadramento de IBS/CBS de todos os itens.</label></fieldset>`;
 };
 window.olvRTCBind=draft=>{
  const table=$('rtcFields').querySelector('table'),labels=[...table.querySelectorAll('th')].map(th=>th.textContent);table.classList.add('fiscal-itens');
  table.querySelectorAll('tbody tr').forEach(row=>[...row.cells].forEach((cell,index)=>cell.dataset.label=labels[index]));
  const update=()=>{
   let nonOnerous=false,regular=false;
   for(const row of document.querySelectorAll('[data-rtc-item]')){
    const code=row.querySelector('[data-rtc="cClassTrib"]').value,calculated=code==='000001';
    row.querySelector('[data-rtc="cst"]').value=code.slice(0,3);regular||=calculated;nonOnerous||=code==='410999';
    const activity=row.querySelector('[data-rtc="cAtivSN"]');activity.disabled=code==='410999';if(activity.disabled)activity.value='90';else if(activity.value==='90')activity.value='';
    for(const key of ['ibsUF','ibsMun','cbs']){const input=row.querySelector(`[data-rtc="${key}"]`);input.disabled=!calculated;input.required=calculated;if(!calculated)input.value='';}
   }
   $('rtcRegularFields').hidden=!regular;$('rtcRegular').required=regular;$('rtcRateYear').required=regular;$('rtcNonOnerous').required=nonOnerous;
   $('rtcCalculation').textContent=regular?'Tributação integral: confira data, regime e alíquotas com a contabilidade. O sistema recusa alíquotas de teste no Simples em 2026.':'CST 410: sem base ou alíquota de IBS/CBS por item. A atividade 90 será informada no XML conforme a NT 2026.005. Os códigos exigem conferência antes da transmissão.';
  };
  $('rtcFields').addEventListener('change',event=>{if(event.target.id!=='rtcReviewed')$('rtcReviewed').checked=false;update();});update();
 };
 window.olvRTCRead=()=>({reviewed:$('rtcReviewed').checked,nonOnerousConfirmed:$('rtcNonOnerous').checked,regularConfirmed:$('rtcRegular').checked,rateYear:$('rtcRateYear').value,items:[...document.querySelectorAll('[data-rtc-item]')].map(row=>Object.fromEntries([...row.querySelectorAll('[data-rtc]')].map(input=>[input.dataset.rtc,input.disabled&&input.dataset.rtc!=='cAtivSN'?'':input.value])))});
})();
