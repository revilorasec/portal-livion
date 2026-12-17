/* Presentation only: existing save handlers, API checks and exports remain authoritative. */
(() => {
  'use strict';
  const side = document.querySelector('.side'), nav = document.querySelector('.nav');
  nav.id = 'inventoryNavigation';
  nav.setAttribute('aria-label', 'Seções do Controle de Estoque');
  const menu = document.createElement('button');
  menu.type = 'button'; menu.className = 'btn mobile-menu'; menu.textContent = 'Menu';
  menu.setAttribute('aria-controls', nav.id); menu.setAttribute('aria-expanded', 'false');
  document.querySelector('.brand').append(menu);
  const closeMenu = () => {side.classList.remove('menu-open');menu.setAttribute('aria-expanded', 'false');};
  menu.onclick = () => {const open = side.classList.toggle('menu-open');menu.setAttribute('aria-expanded', String(open));};
  nav.addEventListener('click', event => {if(event.target.closest('button[data-v]')){closeMenu();requestAnimationFrame(() => {document.querySelector('.view.active h2')?.focus();});}});
  const dialog = document.querySelector('#modal .modal');
  dialog.setAttribute('role', 'dialog');dialog.setAttribute('aria-modal', 'true');dialog.setAttribute('aria-labelledby', 'modalTitle');dialog.tabIndex = -1;
  document.getElementById('flash').setAttribute('role', 'status');
  let previousFocus, wasOpen = false;
  const previewURLs = new Map();
  function clearPreview(input) {const url = previewURLs.get(input);if(url)URL.revokeObjectURL(url);previewURLs.delete(input);}
  function enhanceFile(input) {
    // The product editor already provides its own camera, gallery and compression.
    if(input.dataset.inventoryPicker || input.classList.contains('product-photo-native-input') || !/image/i.test(input.accept))return;
    input.dataset.inventoryPicker = '1';input.removeAttribute('capture');
    const box = document.createElement('div');box.className = 'file-picker';
    const camera = document.createElement('button'), remove = document.createElement('button'), status = document.createElement('small'), preview = document.createElement('img');
    camera.type = remove.type = 'button';camera.className = remove.className = 'btn';camera.textContent = 'Tirar foto';remove.textContent = 'Remover seleção';preview.alt = 'Prévia do arquivo selecionado';preview.hidden = remove.hidden = true;
    const capture = document.createElement('input');capture.type='file';capture.accept='image/*';capture.setAttribute('capture','environment');capture.hidden=true;
    // The modal observer also sees this internal input. Never give it a second picker.
    capture.dataset.inventoryPicker = '1';
    camera.onclick = () => {capture.setAttribute('capture','environment');capture.click();};
    capture.onchange = () => {if(!capture.files.length)return;const transfer = new DataTransfer();for(const file of capture.files)transfer.items.add(file);input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));};
    const update = () => {clearPreview(input);const file=input.files[0];status.textContent=file?file.name+' · pronto para salvar':'Galeria ou arquivo: selecione acima';remove.hidden=!file;preview.hidden=true;if(file?.type.startsWith('image/')){const url=URL.createObjectURL(file);previewURLs.set(input,url);preview.src=url;preview.hidden=false;}};
    remove.onclick=()=>{input.value='';capture.value='';input.dispatchEvent(new Event('change',{bubbles:true}));};
    input.addEventListener('change',update);box.append(camera,remove,status,preview,capture);input.after(box);update();
  }
  const mobile = matchMedia('(max-width:760px)');
  mobile.addEventListener('change', () => refresh());
  function refresh() {
    document.querySelectorAll('.view h2').forEach(title=>title.tabIndex=-1);
    nav.querySelectorAll('[data-v]').forEach(button=>{if(button.classList.contains('active'))button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
    document.querySelectorAll('.table-wrap').forEach(wrap=>{wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','Lista de '+(wrap.closest('.view')?.querySelector('h2')?.textContent || 'itens'));});
    document.querySelectorAll('table.table').forEach(table=>{
      if(!table.tHead || !table.tBodies[0])return;
      table.classList.add('mobile-cards');
      if (!mobile.matches) return;
      const headers=[...table.tHead.rows[0].cells].map(th=>th.textContent.replace(/[▲▼]/g,'').trim());
      for(const row of table.tBodies[0].rows)if(!row.dataset.mobileLabels){[...row.cells].forEach((cell,index)=>cell.dataset.label=headers[index]||'Detalhes');row.dataset.mobileLabels='1';}
    });
    document.querySelectorAll('.field').forEach(field=>{const label=field.querySelector('label'), control=field.querySelector('input:not([type=hidden]),select,textarea');if(label&&control?.id&&!label.htmlFor)label.htmlFor=control.id;});
    document.querySelectorAll('input.search,select.select').forEach(control=>{if(!control.labels?.length&&!control.hasAttribute('aria-label'))control.setAttribute('aria-label',control.getAttribute('placeholder')||control.options?.[0]?.textContent||'Filtrar lista');});
    document.querySelectorAll('#modalBody input[type=file]').forEach(enhanceFile);
    const open=!document.getElementById('modal').classList.contains('hidden');
    if(open&&!wasOpen){previousFocus=document.activeElement;dialog.focus();}
    if(!open&&wasOpen){for(const input of previewURLs.keys())clearPreview(input);if(previousFocus?.isConnected)previousFocus.focus();}
    wasOpen=open;
  }
  // Modal changes and table changes can happen in the same frame.
  let scheduled=false;
  function scheduleRefresh(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;refresh();});}
  new MutationObserver(scheduleRefresh).observe(document.getElementById('app'),{childList:true,subtree:true});
  new MutationObserver(refresh).observe(document.getElementById('modal'),{attributes:true,attributeFilter:['class']});
  new MutationObserver(scheduleRefresh).observe(document.getElementById('modalBody'),{childList:true,subtree:true});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'){closeMenu();if(wasOpen&&!document.getElementById('modalSave').disabled){event.preventDefault();document.getElementById('modalCancel').click();}}
    if(event.key==='Tab'&&wasOpen){const items=[...dialog.querySelectorAll('button,input,select,textarea,a[href],[tabindex="0"]')].filter(el=>!el.disabled&&el.getClientRects().length);const first=items[0],last=items.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===dialog)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===dialog)){event.preventDefault();first?.focus();}}
  });
  refresh();
})();
