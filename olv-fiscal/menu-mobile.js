(() => {
  'use strict';
  const app=document.getElementById('appPrincipal'),sidebar=app?.querySelector('.sidebar'),panel=document.getElementById('painelMenuFiscal'),trigger=document.getElementById('abrirMenuFiscal'),close=document.getElementById('fecharMenuFiscal');
  if(!app||!sidebar||!panel||!trigger||!close)return;
  const compact=matchMedia('(max-width:1000px), (pointer:coarse) and (hover:none)'),section=app.querySelector('.barra-menu-fiscal strong');
  const isOpen=()=>panel.hasAttribute('open');
  const closePanel=()=>{if(!isOpen())return;if(typeof panel.close==='function')panel.close();else{panel.removeAttribute('open');panel.dispatchEvent(new Event('close'));}};
  function updateSection(){const active=sidebar.querySelector('a.ativo[data-pagina] .txt');section.textContent=active?.textContent.trim()||'OLV Fiscal';}
  new MutationObserver(updateSection).observe(sidebar.querySelector('.menu'),{subtree:true,attributes:true,attributeFilter:['class']});updateSection();
  function layout(){closePanel();app.classList.toggle('menu-compacto',compact.matches);if(compact.matches)panel.append(sidebar);else panel.after(sidebar);}
  trigger.addEventListener('click',()=>{if(isOpen())return;if(typeof panel.showModal==='function')panel.showModal();else panel.setAttribute('open','');trigger.setAttribute('aria-expanded','true');const active=sidebar.querySelector('a.ativo[data-pagina]');if(active?.getClientRects().length)active.scrollIntoView({block:'nearest'});});
  close.addEventListener('click',closePanel);
  panel.addEventListener('close',()=>{trigger.setAttribute('aria-expanded','false');if(typeof fecharMenuUsuario==='function')fecharMenuUsuario();});
  panel.addEventListener('click',event=>{if(event.target===panel&&event.clientX>=panel.getBoundingClientRect().right)closePanel();if(event.target.closest('a[data-pagina], .usuario-menu-opcoes button, #btnEncerrarSic'))closePanel();});
  sidebar.querySelectorAll('a[data-pagina]').forEach(link=>{link.tabIndex=0;link.setAttribute('role','button');});
  sidebar.addEventListener('keydown',event=>{if(event.target.matches('a[data-pagina]')&&['Enter',' '].includes(event.key)){event.preventDefault();event.target.click();}});
  if(compact.addEventListener)compact.addEventListener('change',layout);else compact.addListener(layout);
  layout();
  new MutationObserver(()=>{if(app.style.display==='none')closePanel();}).observe(app,{attributes:true,attributeFilter:['style']});
})();
