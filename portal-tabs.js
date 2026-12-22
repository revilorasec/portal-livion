// Keep each authorized app mounted once. The Portal never copies form contents or tokens into tab storage.
const portalTabs=(()=>{
  'use strict';
  const byId=id=>document.getElementById(id);
  const workspace=byId('workspace'), pages=byId('workspacePages'), nav=byId('workspaceApps');
  const toggle=byId('appsToggle'), menus=byId('appMenus'), strip=byId('workspaceTabs');
  const compact=matchMedia('(max-width:1120px)');
  const tabs=new Map();
  let group=null, timer, generation=0, pending=false;
  function button(parent,label,fn,cls){
    const b=document.createElement('button');
    b.type='button';b.className=cls;b.textContent=label;b.onclick=fn;
    parent.append(b);
    return b;
  }
  function collapse(){
    clearTimeout(timer);
    if(group)group.setAttribute('aria-expanded','false');
    group=null;
    toggle.setAttribute('aria-expanded','false');
  }
  function expand(trigger){
    collapse();
    group=trigger;
    trigger.setAttribute('aria-expanded','true');
  }
  toggle.onclick=()=>{
    if(toggle.getAttribute('aria-expanded')==='true')collapse();
    else expand(toggle);
  };
  compact.addEventListener('change',collapse);
  document.addEventListener('pointerdown',e=>{if(!nav.contains(e.target))collapse()});
  nav.addEventListener('focusout',e=>{if(!nav.contains(e.relatedTarget))collapse()});
  window.addEventListener('blur',collapse);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&group){const trigger=group;collapse();trigger.focus()}
  });
  function choose(app){
    collapse();
    if(currentApp?.key===app.key)strip.querySelector('[aria-current]')?.focus();
    else openApp(app);
  }
  function renderMenus(){
    collapse();
    const apps=allowedRegistry();
    menus.replaceChildren();
    for(const {key,label} of [...APP_GROUPS,{key:'outros',label:'Outros'}]){
      const members=apps.filter(a=>appGroup(a.key)===key);
      if(!members.length)continue;
      const section=document.createElement('div');
      section.className='app-category';
      section.dataset.category=key;
      const trigger=button(section,label,e=>group===trigger&&e.pointerType!=='mouse'?collapse():expand(trigger),'category-name');
      const list=document.createElement('div');
      list.className='category-list';list.id='ws-'+key;
      trigger.setAttribute('aria-controls',list.id);
      trigger.setAttribute('aria-expanded','false');
      if(currentApp&&appGroup(currentApp.key)===key)trigger.classList.add('chosen');
      const title=document.createElement('strong');
      title.textContent=label;title.className='category-heading';
      list.append(title);
      for(const app of members){
        const b=button(list,'',()=>choose(app),'app-choice');
        b.dataset.wsApp=app.key;
        b.innerHTML='<span class="workspace-app-icon">'+appIcon(app.key)+'</span><span>'+esc(app.title)+'</span>';
        if(tabs.has(app.key)){
          const mark=document.createElement('small');
          mark.textContent=currentApp?.key===app.key?'Atual':'Aberto';
          b.append(mark);
        }
      }
      trigger.onkeydown=e=>{
        if(e.key==='ArrowDown'){e.preventDefault();expand(trigger);list.querySelector('button').focus()}
      };
      section.onpointerenter=e=>{
        if(!compact.matches&&e.pointerType==='mouse'){
          clearTimeout(timer);
          if(group!==trigger)timer=setTimeout(()=>expand(trigger),90);
        }
      };
      section.onpointerleave=e=>{
        if(!compact.matches&&e.pointerType==='mouse'){
          clearTimeout(timer);
          timer=setTimeout(collapse,210);
        }
      };
      section.onfocusout=e=>{if(group===trigger&&!section.contains(e.relatedTarget))collapse()};
      section.append(list);menus.append(section);
    }
  }
  const shortNames={
    expedicao:'Expedição',estoque:'Estoque',rh:'RH',fretes:'Fretes','olv-fiscal':'OLV Fiscal',
    'desempenho-funcionarios':'Desempenho','horas-producao':'Hora Extra','painel-financeiro':'Financeiro',
    'compras-cotacoes':'Compras','cotacoes-lpu-nokia':'LPU Nokia','reparos-claro':'Claro',
    'despesas-reembolsos':'Despesas',vtal:'V.tal'
  };
  function drawStrip(container){
    const previous=container.scrollLeft;
    container.replaceChildren();
    container.hidden=!tabs.size;
    for(const [key,{app}] of tabs){
      const tab=document.createElement('div');
      tab.className='open-tab';
      const select=button(tab,'',()=>choose(app),'tab-name');
      select.title=app.title;
      select.setAttribute('aria-label',app.title);
      select.dataset.tabKey=key;
      select.innerHTML='<span class="tab-icon">'+appIcon(key)+'</span><span class="tab-full">'+esc(app.title)+'</span><span class="tab-short">'+esc(shortNames[key]||app.title)+'</span>';
      if(currentApp?.key===key){
        tab.classList.add('selected');
        select.setAttribute('aria-current','page');
      }
      const close=button(tab,'×',()=>closeTab(key),'tab-close');
      close.title='Fechar '+app.title;
      close.setAttribute('aria-label',close.title);
      container.append(tab);
    }
    container.scrollLeft=previous;
  }
  function render(){
    renderMenus();
    drawStrip(strip);
    drawStrip(byId('homeTabs'));
    reveal();
  }
  new ResizeObserver(reveal).observe(strip);
  function reveal(){
    const selected=strip.querySelector('.selected');
    if(selected){
      const x=selected.getBoundingClientRect(), box=strip.getBoundingClientRect();
      if(x.right>box.right)strip.scrollLeft+=x.right-box.right+6;
      else if(x.left<box.left)strip.scrollLeft+=x.left-box.left-6;
    }
  }
  function address(app){
    const url=new URL(location.href);
    if(app)url.searchParams.set('app',app.key);
    else url.searchParams.delete('app');
    history.replaceState(history.state,'',url);
  }
  function drop(key){
    const tab=tabs.get(key);
    if(!tab)return;
    tab.disconnect?.();
    tab.frame.onload=null;
    tab.frame.remove();
    tabs.delete(key);
  }
  function deactivate(){
    const old=tabs.get(currentApp?.key);
    if(old){
      old.frame.removeAttribute('id');
      old.frame.inert=true;
    }
    currentApp=null;
  }
  function home(){
    if(pending)return;
    deactivate();collapse();address(null);
    workspace.classList.add('hidden');
    byId('app').inert=false;
    byId('settingsView').classList.add('hidden');
    byId('home').classList.remove('hidden');
    renderCards();render();
  }
  function reset(){
    generation++;
    pending=false;
    collapse();deactivate();
    for(const key of tabs.keys())drop(key);
    workspace.classList.add('hidden');
    workspace.removeAttribute('aria-busy');
    byId('app').inert=false;
    for(const box of [menus,strip,byId('homeTabs')])box.replaceChildren();
    byId('homeTabs').hidden=true;
  }
  function closeTab(key){
    if(pending||!tabs.has(key))return;
    const tab=tabs.get(key);
    if(!confirm('Fechar a aba “'+tab.app.title+'”? Alterações não salvas podem ser perdidas.'))return;
    const active=currentApp?.key===key;
    drop(key);
    if(active){
      const next=Array.from(tabs.values()).sort((a,b)=>b.last-a.last)[0];
      home();
      if(next)openApp(next.app);
    }else render();
  }
  function ready(tab){
    const {frame,app}=tab;
    if(!tab.loaded||currentApp?.key!==app.key||!frame.isConnected)return;
    stampFrameVersion(frame,app);
    const url=new URL(frame.src);
    if([location.origin,'https://portal.livionsolutions.com.br','https://revilorasec.github.io'].includes(url.origin)){
      frame.contentWindow.postMessage({type:'LIVION_APPEARANCE',theme:document.documentElement.dataset.livionTheme},url.origin);
    }
    if(app.key==='rh'&&!tab.disconnect){
      try{tab.disconnect=startRhSession(frame)}catch{console.warn('RH session bridge')}
    }
  }
  function mount(app){
    const url=new URL(app.href,location.href);
    url.searchParams.set('_portal',PORTAL_VERSION);
    if(app.key==='rh'&&url.origin==='https://revilorasec.github.io'&&url.pathname==='/rh-livion/')url.searchParams.set('rh_print','03');
    const frame=document.createElement('iframe');
    frame.title=app.title;
    frame.allow='camera; geolocation';
    frame.inert=true;
    const tab={app,frame,loaded:false};
    tabs.set(app.key,tab);
    frame.onload=()=>{
      tab.disconnect?.();
      tab.disconnect=null;
      tab.loaded=true;
      ready(tab);
    };
    frame.src=url.href;
    pages.append(frame);
    return tab;
  }
  function activate(app){
    deactivate();
    const tab=tabs.get(app.key)||mount(app);
    currentApp=tab.app;
    tab.last=performance.now();
    tab.frame.id='workspaceFrame';
    tab.frame.inert=false;
    address(currentApp);
    byId('workspaceInstall').title='Instalar '+app.title;
    byId('workspaceVersion').textContent=appVersion(currentApp);
    byId('workspaceInstall').classList.toggle('hidden',!INSTALLABLE_APP_KEYS.has(app.key));
    byId('openExternal').classList.toggle('hidden',['reparos-claro','desempenho-funcionarios','expedicao'].includes(app.key));
    workspace.classList.remove('hidden');
    byId('app').inert=true;
    render();
    ready(tab);
    strip.querySelector('[aria-current]')?.focus({preventScroll:true});
  }
  const identity=c=>c?.user?.email?.trim().toLowerCase();
  const scope=c=>JSON.stringify([c.authMethod,c.userType,c.administrator,c.profile,c.organizationKey,c.clientKey,
    [...(c.companies||[])].sort(),[...(c.actions||[])].sort()]);
  async function open(app){
    if(pending)return;
    collapse();
    const epoch=generation;
    const button=Array.from(byId('appCards').querySelectorAll('[data-open]')).find(b=>b.dataset.open===app.key);
    if(button){button.disabled=true;button.textContent='Abrindo…'}
    pending=true;
    workspace.setAttribute('aria-busy','true');
    try{
      const fresh=await api('/context');
      if(epoch!==generation)return;
      if(!identity(ctx)||identity(fresh)!==identity(ctx)||!Array.isArray(fresh.apps))throw Error('UNAUTHENTICATED');
      const changed=scope(ctx)!==scope(fresh);
      ctx=fresh;
      const allowed=allowedRegistry();
      for(const [key,tab] of tabs){
        const match=allowed.find(a=>a.key===key);
        if(changed||!match||match.href!==tab.app.href)drop(key);
      }
      const next=allowed.find(a=>a.key===app.key);
      if(!next){
        pending=false;
        if(!tabs.has(currentApp?.key))home();
        else render();
        alert('O aplicativo não está mais disponível para esta conta.');
        return;
      }
      activate(next);
    }catch(error){
      if(epoch!==generation)return;
      if(['UNAUTHENTICATED','FORBIDDEN','PIN_EXPIRED'].includes(error.message)){
        reset();location.reload();return;
      }
      alert('Não foi possível confirmar o acesso. Verifique sua conexão e tente novamente.');
    }finally{
      if(button){button.disabled=false;button.textContent='Abrir'}
      if(epoch===generation){pending=false;workspace.removeAttribute('aria-busy')}
    }
  }
  window.addEventListener('beforeunload',e=>{
    if(tabs.size>1){e.preventDefault();e.returnValue=true}
  });
  return Object.freeze({open,home,reset});
})();
