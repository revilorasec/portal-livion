// DOM isolado. Dados e imagens só entram pelos dois adaptadores autorizados.
const norm = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const text = value => String(value ?? '').trim();
const shown = value => text(value) || '—';
function element(tag,body,cls) {
  const node=document.createElement(tag);
  if(body!=null)node.textContent=body;
  if(cls)node.className=cls;
  return node;
}
const pairTitle=item=>`ID ${shown(item.id)} · Nota Claro ${shown(item.invoice)}`;
const serialTitle=item=>`Serial ${shown(item.serial)}`;
// Só o índice de busca aceita variações de escrita. A identidade preserva
// os zeros à esquerda e as maiúsculas, independentemente do filtro ativo.
function indexItems(data){
  const counts=new Map();
  const entries=data.map((item,index)=>{
    const id=text(item.id),invoice=text(item.invoice);
    const key=id && invoice ? JSON.stringify([id,invoice]) : '';
    if(key)counts.set(key,(counts.get(key)||0)+1);
    const search=norm([id,invoice,item.serial,item.pn,item.equipment,item.description,
      item.location,item.uf,item.type].join(' '));
    return {item,index,key,search};
  });
  for(const entry of entries){
    if(!entry.key)entry.blocked='ID ou nota Claro ausente. Conferir cadastro.';
    else if(counts.get(entry.key)>1)entry.blocked='ID e nota Claro repetidos. Conferir cadastro.';
  }
  return entries;
}
const layout=`
  <header class="sample-head">
    <div><h2>Amostra Claro</h2><p id="sampleDate"></p></div>
    <span class="sample-tag">Somente leitura</span>
  </header>
  <p id="sampleMessage" role="status">Carregando a amostra…</p>
  <button id="sampleRetry" type="button" hidden>Tentar novamente</button>
  <div class="sample-grid" hidden>
    <section class="sample-browser" aria-label="Localizar peça">
      <label for="sampleSearch">Localizar atendimento</label>
      <input id="sampleSearch" type="search" autocomplete="off" spellcheck="false" autocapitalize="off"
         maxlength="180" enterkeyhint="search" placeholder="ID, nota, serial ou PN" aria-describedby="sampleHelp">
      <p id="sampleHelp">Busque por ID e nota Claro, separados por espaço. O mesmo serial pode ter várias passagens.</p>
      <button id="sampleScan" class="accent" type="button">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM14 14h3v3h4m-7 0v4m4 0h3m0-7v.2"/>
        </svg>Ler QR code
      </button>
      <p id="sampleCount" role="status"></p>
      <div id="sampleList"></div>
    </section>
    <section class="sample-piece" aria-label="Dados da peça">
      <p class="sample-empty">Confira o ID e a nota Claro antes de abrir o atendimento.</p>
      <div id="sampleSelected" hidden>
        <button type="button" id="sampleBack">Voltar à lista</button>
        <div id="sampleIdentity"></div>
        <h3 id="samplePhotoHeading">Fotos verificadas</h3>
        <div id="samplePhotos" aria-labelledby="samplePhotoHeading"></div>
      </div>
    </section>
  </div>
  <dialog id="sampleViewer" aria-labelledby="sampleCaption">
    <div class="sample-bar">
      <b id="sampleCaption"></b>
      <button type="button" id="sampleCloseViewer">Fechar</button>
    </div>
    <div class="sample-canvas"><img id="sampleLarge" alt=""></div>
    <button type="button" id="sampleZoom" aria-pressed="false">Ampliar</button>
  </dialog>
  <dialog id="sampleReader" aria-labelledby="sampleQRTitle">
    <div class="sample-bar"><h3 id="sampleQRTitle">Ler QR code</h3>
      <button type="button" id="sampleStop">Fechar</button></div>
    <video id="sampleVideo" playsinline autoplay muted></video>
    <p id="sampleHint" role="status"></p>
    <button type="button" id="sampleFileButton">Escolher imagem</button>
    <input type="file" id="sampleFile" accept="image/png,image/jpeg,image/webp" hidden>
  </dialog>
`;

export function mount(root,{load,photo}) {
  const panel=element('div',null,'sample');
  panel.innerHTML=layout;
  root.append(panel);
  const $=sel=>panel.querySelector(sel);
  const list=$('#sampleList'),search=$('#sampleSearch'),grid=$('.sample-grid');
  const record=$('#sampleSelected'),identity=$('#sampleIdentity'),gallery=$('#samplePhotos');
  const viewer=$('#sampleViewer'),image=$('#sampleLarge'),reader=$('#sampleReader'),hint=$('#sampleHint');
  const links=new Set();
  let dead=false,revision=0,camera,items=[],selected,selectionButton;
  const setZoom=zoom=>{
    viewer.classList.toggle('zoom',zoom);
    $('#sampleZoom').setAttribute('aria-pressed',String(zoom));
    $('#sampleZoom').textContent=zoom?'Ajustar à tela':'Ampliar';
    $('.sample-canvas').scrollTo(0,0);
  };
  function hideImage(){
    image.removeAttribute('src');
    image.alt='';
    if(viewer.open)viewer.close();
  }
  $('#sampleCloseViewer').onclick=hideImage;
  viewer.onclose=()=>{if(!viewer.open)image.removeAttribute('src');};
  $('#sampleZoom').onclick=image.onclick=()=>setZoom(!viewer.classList.contains('zoom'));
  function openImage(item,slot,url){
    if(dead||selected!==item||!links.has(url))return;
    setZoom(false);
    const caption=`${pairTitle(item)}\n${serialTitle(item)} · ${shown(item.type)} · Foto ${slot}`;
    $('#sampleCaption').textContent=caption;
    image.src=url;
    image.alt=caption;
    viewer.showModal();
  }
  function clear(){
    ++revision;
    hideImage();
    selected=null;
    selectionButton?.removeAttribute('aria-current');
    panel.classList.remove('has-selection');
    record.hidden=true;
    $('.sample-empty').hidden=false;
    identity.replaceChildren();
    gallery.replaceChildren();
    for(const url of links)URL.revokeObjectURL(url);
    links.clear();
  }
  $('#sampleBack').onclick=()=>{
    const button=selectionButton;
    clear();
    if(button?.isConnected)button.focus();
    else search.focus();
  };
  function draw(itemsShown,notice){
    const report=$('#sampleCount');
    report.textContent=notice||(!itemsShown.length?'Nenhum atendimento encontrado.':itemsShown.length===1?'1 atendimento':itemsShown.length+' atendimentos');
    const frag=document.createDocumentFragment();
    for(const entry of itemsShown){
      const {item,index}=entry;
      const btn=element('button');
      btn.type='button';
      btn.dataset.sampleIndex=String(index);
      btn.append(element('strong',pairTitle(item)),element('span',serialTitle(item)),
        element('small',[item.type,item.uf,item.description].filter(Boolean).join(' · ')));
      if(entry.blocked){
        btn.disabled=true;
        btn.append(element('span',entry.blocked,'sample-blocked'));
      }else btn.onclick=()=>select(entry,btn);
      frag.append(btn);
    }
    list.replaceChildren(frag);
    list.scrollTop=0;
  }
  function select(entry,btn){
    const {item,key,blocked}=entry;
    if(dead || blocked || !key || selected===item)return;
    clear();
    const seq=revision;
    selected=item;
    selectionButton=btn;
    btn.setAttribute('aria-current','true');
    panel.classList.add('has-selection');
    record.hidden=false;
    $('.sample-empty').hidden=true;
    const title=element('h3',pairTitle(item));
    title.tabIndex=-1;
    const subtitle=element('p',serialTitle(item),'sample-code');
    const pairs=element('dl');
    for(const [label,value] of [['Part number',item.pn],['Status',item.status],['Localização',item.location],
      ['Tipo de reparo',item.type],['UF',item.uf],['Equipamento',item.equipment]]){
      const box=element('div');
      box.append(element('dt',label),element('dd',shown(value)));
      pairs.append(box);
    }
    identity.append(title,subtitle,element('p',shown(item.description)),pairs);
    title.focus({preventScroll:true});
    if(getComputedStyle($('.sample-browser')).display==='none')record.scrollIntoView({block:'start'});
    const refs=Array.isArray(item.photos)?item.photos:[];
    const slots=refs.filter(ref=>ref && /^[1-6]$/.test(String(ref.slot)) && text(ref.sha256)
      && refs.filter(a=>String(a?.slot)===String(ref.slot)).length===1).sort((a,b)=>a.slot-b.slot);
    if(!text(item.serial)||!slots.length) {
      gallery.append(element('p','Nenhuma foto verificada para este atendimento.'));
      return;
    }
    const shownItem=()=>!dead && revision===seq && selected===item;
    const pending=slots.map(ref=>{
      const button=element('button','Carregando foto '+ref.slot+'…');
      button.type='button';
      button.disabled=true;
      button.dataset.slot=String(ref.slot);
      gallery.append(button);
      return {button,ref};
    });
    async function process(){
      while(shownItem() && pending.length){
        const {button,ref}=pending.shift();
        let url;
        try {
          const blob=await photo(item,ref);
          if(!shownItem())return;
          if(!blob?.size || !/^image\/(png|jpe?g|webp|avif|heic|heif|bmp|gif)$/i.test(blob.type))throw Error();
          url=URL.createObjectURL(blob);
          links.add(url);
          const thumb=element('img');
          thumb.alt=`Foto ${ref.slot} · ${pairTitle(item)} · ${serialTitle(item)}`;
          thumb.src=url;
          await thumb.decode();
          if(!shownItem())return;
          button.replaceChildren(thumb,element('span','Foto '+ref.slot+' · Ampliar'));
          button.disabled=false;
          button.onclick=()=>openImage(item,ref.slot,url);
        } catch {
          if(url && links.delete(url))URL.revokeObjectURL(url);
          if(shownItem())button.textContent='Foto '+ref.slot+' indisponível';
        }
      }
    }
    void process();
    void process();
  }
  function filter(){
    clear();
    const code=text(search.value);
    if(code.includes('|'))return resolveCode(code,false);
    const parts=code.split(/\s+/);
    if(parts.length===2){
      const key=JSON.stringify(parts);
      const pairs=items.filter(entry=>entry.key===key);
      if(pairs.length)return draw(pairs);
    }
    const words=parts.map(norm);
    draw(items.filter(entry=>words.every(w=>entry.search.includes(w))));
  }
  search.oninput=filter;
  search.onkeydown=e=>{
    if(e.key!=='Enter')return;
    e.preventDefault();
    filter();
  };
  const stop=()=>{camera?.abort();camera=null;};
  const closeReader=()=>{stop();if(reader.open)reader.close();};
  reader.onclose=()=>{if(!reader.open)stop();};
  $('#sampleStop').onclick=closeReader;
  function resolveCode(code,fromQR){
    const singles=code?items.filter(({item})=>text(item.serial)===code||text(item.id)===code):[];
    const parts=code.split('|');
    const key=parts.length===2 && parts.every(Boolean)?JSON.stringify(parts):'';
    const matches=key?items.filter(entry=>entry.key===key):[];
    // Mesmo um único serial desta amostra parcial pode ter outras passagens.
    if(singles.length){
      const all=new Set([...singles,...matches]);
      draw([...all],'Confira o ID e a nota Claro e escolha o atendimento.');
    }else if(matches.length){
      draw(matches);
      if(fromQR && matches.length===1 && !matches[0].blocked)list.firstElementChild.click();
    }else draw([],fromQR?'QR sem correspondência exata nesta amostra. Confira o ID e a nota Claro.':'Confira o ID e a nota Claro.');
  }
  function locate(value){
    if(!reader.open || dead)return;
    const code=String(value??'');
    closeReader();
    clear();
    search.value=code;
    resolveCode(code,true);
  }
  function scanError(error){
    $('#sampleVideo').hidden=true;
    hint.textContent='Não foi possível ler o QR. Escolha outra imagem ou digite o código da peça.';
  }
  const scanner=()=>import('/reparos-tecnicos-hml/scanner.mjs');
  $('#sampleScan').onclick=async()=>{
    clear();
    stop();
    const control=camera=new AbortController();
    reader.showModal();
    hint.textContent='Enquadre um único QR code.';
    $('#sampleVideo').hidden=false;
    try {
      const {startScanner}=await scanner();
      if(control.signal.aborted)return;
      await startScanner($('#sampleVideo'),locate,scanError,control.signal);
    } catch(error) {if(!control.signal.aborted)scanError(error);}
  };
  $('#sampleFileButton').onclick=()=>$('#sampleFile').click();
  $('#sampleFile').onchange=async event=>{
    const file=event.target.files?.[0];
    if(!file || !reader.open || dead)return;
    event.target.value='';
    stop();
    const control=camera=new AbortController();
    $('#sampleVideo').hidden=true;
    hint.textContent='Lendo QR code…';
    try {
      const {scanFile}=await scanner();
      if(control.signal.aborted)return;
      const result=await scanFile(file);
      if(!control.signal.aborted)locate(result);
    } catch(error){if(!control.signal.aborted)scanError(error);}
  };
  const onHide=()=>{if(document.hidden)closeReader();};
  document.addEventListener('visibilitychange',onHide);
  async function refresh(){
    const msg=$('#sampleMessage');
    msg.hidden=false;
    msg.textContent='Carregando a amostra…';
    $('#sampleRetry').hidden=true;
    try {
      const data=await load();
      if(dead)return;
      if(!Array.isArray(data?.items))throw Error();
      items=indexItems(data.items);
      const date=new Date(data.asOf);
      $('#sampleDate').textContent=Number.isFinite(+date)?'Consulta de '+date.toLocaleString('pt-BR',{
        dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'
      }):'Fotos verificadas';
      msg.hidden=true;
      grid.hidden=false;
      draw(items);
    } catch {
      if(dead)return;
      msg.textContent='Não foi possível consultar a amostra. Confira a sessão do Portal.';
      $('#sampleRetry').hidden=false;
    }
  }
  $('#sampleRetry').onclick=refresh;
  void refresh();
  return {destroy(){
    dead=true;
    closeReader();
    clear();
    items=[];
    document.removeEventListener('visibilitychange',onHide);
    panel.remove();
  }};
}
