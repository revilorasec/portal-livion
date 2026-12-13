(() => {
  'use strict';
  const app = document.getElementById('appPrincipal');
  const sidebar = app.querySelector('.sidebar');
  const panel = document.getElementById('painelMenuFiscal');
  const trigger = document.getElementById('abrirMenuFiscal');
  const close = document.getElementById('fecharMenuFiscal');
  const compact = matchMedia('(max-width:1000px), (pointer:coarse) and (hover:none)');

  // Keep one set of links, including the permissions and listeners applied at login.
  const section = app.querySelector('.barra-menu-fiscal strong');
  function updateSection() {
    const active = sidebar.querySelector('a.ativo[data-pagina] .txt');
    section.textContent = active?.textContent.trim() || 'OLV Fiscal';
  }
  new MutationObserver(updateSection).observe(sidebar.querySelector('.menu'), {subtree:true, attributes:true, attributeFilter:['class']});
  updateSection();
  function layout() {
    if (panel.open) panel.close();
    app.classList.toggle('menu-compacto', compact.matches);
    if (compact.matches) panel.append(sidebar);
    else panel.after(sidebar);
  }

  trigger.addEventListener('click', () => {
    panel.showModal();
    const active=sidebar.querySelector('a.ativo[data-pagina]');
    if(active?.getClientRects().length)active.scrollIntoView({block:'nearest'});
    trigger.setAttribute('aria-expanded', 'true');
  });
  close.addEventListener('click', () => panel.close());
  panel.addEventListener('close', () => {
    trigger.setAttribute('aria-expanded', 'false');
    fecharMenuUsuario();
  });
  panel.addEventListener('click', event => {
    if (event.target === panel && event.clientX >= panel.getBoundingClientRect().right) panel.close();
    if (event.target.closest('a[data-pagina], .usuario-menu-opcoes button, #btnEncerrarSic')) panel.close();
  });
  // Desktop links have onclick handlers but no href. Make them keyboard-operable as well.
  sidebar.querySelectorAll('a[data-pagina]').forEach(link => {
    link.tabIndex = 0;
    link.setAttribute('role', 'button');
  });
  sidebar.addEventListener('keydown', event => {
    if (event.target.matches('a[data-pagina]') && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      event.target.click();
    }
  });
  compact.addEventListener('change', layout);
  layout();
  // Do not leave an invisible modal blocking login after a session expires.
  new MutationObserver(() => {
    if (app.style.display === 'none' && panel.open) panel.close();
  }).observe(app, { attributes: true, attributeFilter: ['style'] });
})();
