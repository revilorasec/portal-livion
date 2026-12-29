
const $ = s => document.querySelector(s);
const fmtMoeda = v => (v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const esc = s => String(s??'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const badge = st => `<span class="badge b-${st}">${{autorizada:'Autorizada',cancelada:'Cancelada',rejeitada:'Rejeitada',denegada:'Denegada',manual:'Lançamento manual',rascunho:'Rascunho',pendente:'Sem retorno',outra:'Outra'}[st]||st}</span>`;

let empresaAtual = localStorage.getItem('olv-rhcs.empresa') || 'rhcs';

/* ---------- ordenação por coluna (todas as tabelas) ---------- */
function valorCelula(td){
  const t = (td.textContent||'').trim();
  const data = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if(data) return parseInt(data[3]+data[2]+data[1]);
  const num = t.replace(/[R$\s.]/g,'').replace(',','.');
  if(num !== '' && !isNaN(num)) return parseFloat(num);
  return t.toLowerCase();
}
document.addEventListener('click', e=>{
  const th = e.target.closest('th');
  if(!th || th.querySelector('input')) return;
  const tabela = th.closest('table');
  if(!tabela || !tabela.tBodies.length) return;
  const idx = [...th.parentNode.children].indexOf(th);
  const asc = th.dataset.ordem !== 'asc';
  tabela.querySelectorAll('th').forEach(x=>{ x.dataset.ordem=''; x.textContent = x.textContent.replace(/ [▲▼]$/,''); });
  th.dataset.ordem = asc ? 'asc' : 'desc';
  th.textContent = th.textContent.replace(/ [▲▼]$/,'') + (asc ? ' ▲' : ' ▼');
  const tb = tabela.tBodies[0];
  [...tb.rows].sort((a,b)=>{
    const va = valorCelula(a.cells[idx]), vb = valorCelula(b.cells[idx]);
    return (va<vb?-1:va>vb?1:0) * (asc?1:-1);
  }).forEach(r=>tb.appendChild(r));
});

async function api(url){
  const sep = url.includes('?') ? '&' : '?';
  try{
    const r = await requisicaoComPrazo(url + sep + 'empresa=' + empresaAtual,{},45000);
    return await respostaApi(r);
  }catch(e){
    document.querySelectorAll('#pagina .vazio').forEach(el=>{
      if(/carregando/i.test(el.textContent||'')){
        el.textContent='Não foi possível carregar: '+e.message;
        el.setAttribute('role','alert');
      }
    });
    throw e;
  }
}
async function respostaApi(r){
  const texto=await r.text();
  let j=null;
  if(texto){try{j=JSON.parse(texto);}catch(_e){}}
  if(r.status===401){
    mostrarLogin();
    throw new Error('Sua sessao expirou. Entre novamente para continuar.');
  }
  if(!j) throw new Error('O servidor retornou uma resposta inesperada. Atualize a pagina e tente novamente.');
  if(!r.ok) throw Object.assign(new Error(j.erro||'Nao foi possivel concluir a operacao.'),{status:r.status,code:j.code});
  return j;
}
async function requisicaoComPrazo(url, opcoes={}, prazo=30000){
  const controle=new AbortController();
  const timer=setTimeout(()=>controle.abort(),prazo);
  try{
    const resposta=await fetch(url,{...opcoes,signal:controle.signal});
    // Inclui a leitura do corpo no prazo; receber cabeçalhos não conclui a operação.
    const texto=await resposta.text();
    return {ok:resposta.ok,status:resposta.status,text:async()=>texto,json:async()=>JSON.parse(texto)};
  }catch(e){
    if(e.name==='AbortError') throw new Error('O OLV Fiscal demorou para responder. Os dados desta tela foram mantidos. Verifique a conexão com a pasta de dados antes de continuar.');
    throw e;
  }finally{clearTimeout(timer);}
}
async function apiPost(url, corpo){
  let r;
  try{
    const opcoes={method:'POST',headers:{'Content-Type':'application/json','X-SIC-CSRF':(window.SESSAO&&window.SESSAO.csrf_token)||''},body:JSON.stringify(corpo)};
    const caminho=url.split('?')[0];
    const prazo={'/api/fiscal/onedrive/enviar':125000,'/api/devolucao/preparar':90000,'/api/romaneio/cancelar':20000,'/api/admin/encerrar-sic':20000}[caminho];
    r=prazo?await requisicaoComPrazo(url,opcoes,prazo):await fetch(url,opcoes);
  }catch(_e){
    if(_e.message&&_e.message.includes('demorou para responder')) throw _e;
    throw new Error('Nao foi possivel conectar ao OLV Fiscal. Verifique se o sistema esta iniciado.');
  }
  return respostaApi(r);
}

async function apiMutacao(url, metodo, corpo){
  let r;
  try{
    r=await fetch(url,{method:metodo,headers:{'Content-Type':'application/json','X-SIC-CSRF':(window.SESSAO&&window.SESSAO.csrf_token)||''},body:JSON.stringify(corpo||{})});
  }catch(_e){
    throw new Error('Nao foi possivel conectar ao OLV Fiscal. Verifique se o sistema esta iniciado.');
  }
  return respostaApi(r);
}

/* ---------- sessão / login ---------- */
function mostrarLogin(){
  $('#telaLogin').style.display = 'flex';
  $('#appPrincipal').style.display = 'none';
  setTimeout(()=>$('#loginUsuario').focus(), 50);
}
async function fazerLogin(){
  $('#loginErro').style.display = 'none';
  try {
    await apiPost('/api/login', {usuario: $('#loginUsuario').value, senha: $('#loginSenha').value});
    await iniciarApp();
  } catch(e) {
    $('#loginErro').textContent = e.message.includes('401') ? 'Usuário ou senha incorretos.' : e.message;
    $('#loginErro').style.display = 'block';
  }
}
document.addEventListener('keydown', e=>{
  if(e.key==='Enter' && $('#telaLogin').style.display==='flex') fazerLogin();
});
function aplicarSessaoNaInterface(s){
  window.SESSAO = s;
  $('#usuarioNome').textContent = s.nome + (s.admin ? ' · MASTER' : '');
  $('#appVersao').textContent = 'Versão ' + (s.versao || 'não informada');
  $('#appVersaoSidebar').textContent = 'Versão ' + (s.versao || 'não informada');
  const podeEmitir = s.admin || (s.permissoes && s.permissoes.emitir);
  const coord=s.coordenacao||{}, clienteMobile=coord.tipo_cliente==='mobile', podeEditar=!clienteMobile;
  document.querySelectorAll('[data-pagina=importar],[data-pagina=devolucao]')
    .forEach(el=>el.style.display = (podeEmitir&&podeEditar) ? '' : 'none');
  document.querySelectorAll('[data-pagina=rascunhos]')
    .forEach(el=>el.style.display = podeEmitir ? '' : 'none');
  document.querySelectorAll('[data-pagina=empresa],[data-pagina=armazenamento],[data-pagina=usuarios],[data-pagina=certificado],[data-pagina=naturezas],[data-pagina=regras]')
    .forEach(el=>el.style.display = s.admin ? '' : 'none');
  $('#btnEncerrarSic').style.display = s.admin ? '' : 'none';
  const aviso=$('#avisoSessao');
  aviso.className='sessao-aviso';
  aviso.innerHTML='';
  if(clienteMobile){
    aviso.classList.add('visivel','erro');
    aviso.innerHTML='<b>Somente leitura.</b> O acesso por celular é exclusivo para consulta.';
  }
  const sel = $('#selEmpresa');
  const ids = (s.empresas||[]).map(e=>e.id);
  empresaAtual = s.empresa_atual;
  if(!ids.includes(empresaAtual)) empresaAtual = ids[0];
  sel.innerHTML = (s.empresas||[]).map(e=>`<option value="${e.id}" ${e.id===empresaAtual?'selected':''}>${esc(e.nome)}</option>`).join('');
  sel.disabled = s.empresas.length <= 1;
  localStorage.setItem('olv-rhcs.empresa', empresaAtual);
}
async function sincronizarSessao(){
  if($('#appPrincipal').style.display!=='flex') return;
  try{
    const r=await fetch('/api/sessao');
    if(r.status===401){ mostrarLogin(); return; }
    if(!r.ok) return;
    aplicarSessaoNaInterface(await r.json());
  }catch(_e){}
}
async function heartbeatSessao(){
  if($('#appPrincipal').style.display!=='flex') return;
  try{
    const coord=await apiPost('/api/sessao/heartbeat',{});
    if(window.SESSAO){window.SESSAO.coordenacao=coord;aplicarSessaoNaInterface(window.SESSAO);}
  }catch(_e){
    if(window.SESSAO){window.SESSAO.coordenacao={pode_editar:false,coordenador_disponivel:false,motivo:'Coordenador de sessões indisponível.'};aplicarSessaoNaInterface(window.SESSAO);}
  }
}
async function atualizarEstadoEmissao(){
  const empresa=empresaAtual;
  const el=$('#estadoEmissao');
  if(!el) return;
  try{
    const r=await api('/api/emissao/estado');
    if(empresa!==empresaAtual) return;
    el.className='estado-emissao '+(r.nivel==='ok'?'ok':r.nivel==='erro'?'erro':'');
    el.textContent=r.texto;
  }catch(e){
    if(empresa===empresaAtual){el.className='estado-emissao erro';el.textContent='Não foi possível verificar a emissão: '+e.message;}
  }
}
async function iniciarApp(){
  let s;
  try {
    const r = await fetch('/api/sessao');
    const texto = await r.text();
    s = texto ? JSON.parse(texto) : {logado:false};
    if(r.status===401 && !s.logado){ mostrarLogin(); return; }
    if(!r.ok) throw new Error(s.erro || 'Não foi possível validar sua sessão.');
  } catch(e) {
    mostrarLogin();
    $('#loginErro').textContent = e.message;
    $('#loginErro').style.display = 'block';
    return;
  }
  if(!s.logado){ mostrarLogin(); return; }
  $('#telaLogin').style.display = 'none';
  $('#appPrincipal').style.display = 'flex';
  aplicarSessaoNaInterface(s);
  atualizarEstadoEmissao();
  pgDashboard();
}
async function trocarEmpresa(){
  const anterior = empresaAtual;
  const nova = $('#selEmpresa').value;
  try {
    await cancelarReservaTemporaria();
    await apiPost('/api/sessao/empresa', {empresa:nova});
  } catch(e) {
    $('#selEmpresa').value = anterior;
    alert('Não foi possível trocar de empresa: '+e.message);
    return;
  }
  empresaAtual = nova;
  localStorage.setItem('olv-rhcs.empresa', empresaAtual);
  atualizarEstadoEmissao();
  const ativa = document.querySelector('.menu a.ativo');
  paginas[ativa ? ativa.dataset.pagina : 'dashboard']();
}
async function confirmarEncerrarSic(){
  if(!confirm('Encerrar o OLV Fiscal e o ACBr deste computador?\n\nIsso não transmite nem cancela nenhuma NF-e.')) return;
  await encerrarSic();
}
async function encerrarSic(){
  const botao = $('#btnEncerrarSic');
  if(botao&&botao.disabled)return;
  if(botao){botao.disabled=true;botao.textContent='LIBERANDO RESERVA...';}
  try {
    await cancelarReservaTemporaria();
  } catch(e) {
    if(botao){botao.disabled=false;botao.textContent='ENCERRAR';}
    alert('Não foi possível liberar a reserva temporária: '+e.message);
    return;
  }
  if(botao){ botao.disabled=true; botao.textContent='ENCERRANDO...'; }
  try{
    await apiPost('/api/admin/encerrar-sic', {encerrar_acbr:true});
    document.body.innerHTML = '<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:Arial,sans-serif;font-size:18px"><div id="encerramentoStatus" role="status" aria-live="polite">Encerramento solicitado. Aguardando o servidor finalizar...</div></div>';
    await acompanharEncerramento();
  }catch(e){
    if(botao){ botao.disabled=false; botao.textContent='ENCERRAR'; }
    alert('Não foi possível encerrar o OLV Fiscal: '+e.message);
  }
}
async function acompanharEncerramento(){
  const limite=Date.now()+60000;
  let desconexoes=0;
  while(Date.now()<limite){
    await new Promise(resolve=>setTimeout(resolve,1000));
    try{
      const r=await requisicaoComPrazo('/api/health?_='+Date.now(),{cache:'no-store'},2500);
      desconexoes=0;
      if(!r.ok)continue;
    }catch(_e){
      // Só concluir após recusas de conexão consecutivas. Um timeout isolado
      // pode significar que o servidor ainda está ocupado, não que encerrou.
      if(_e.name!=='TypeError'){desconexoes=0;continue;}
      if(++desconexoes<3)continue;
      const el=$('#encerramentoStatus');
      if(el)el.textContent='OLV Fiscal encerrado. Se esta janela não fechar automaticamente, feche pelo X no canto superior.';
      try{window.close();}catch(_erroFechar){}
      return;
    }
  }
  const el=$('#encerramentoStatus');
  if(el)el.textContent='O servidor continua ativo após 60 segundos. O encerramento não foi confirmado. Não reinicie uma emissão; consulte o suporte.';
}
async function sair(){
  fecharMenuUsuario();
  try {
    await cancelarReservaTemporaria();
  } catch(e) {
    alert('Não foi possível liberar a reserva temporária: '+e.message);
    return;
  }
  await apiPost('/api/logout', {});
  location.reload();
}

function alternarMenuUsuario(){
  const botao = $('#usuarioMenuBotao');
  const opcoes = $('#usuarioMenuOpcoes');
  const abrir = opcoes.hidden;
  opcoes.hidden = !abrir;
  botao.setAttribute('aria-expanded', abrir ? 'true' : 'false');
}

function fecharMenuUsuario(){
  const botao = $('#usuarioMenuBotao');
  const opcoes = $('#usuarioMenuOpcoes');
  if(opcoes) opcoes.hidden = true;
  if(botao) botao.setAttribute('aria-expanded','false');
}

document.addEventListener('click',e=>{
  const caixa = $('#usuarioMenuCaixa');
  if(caixa && !caixa.contains(e.target)) fecharMenuUsuario();
});
async function trocarSenha(){
  const atual = prompt('Senha atual:'); if(atual===null) return;
  const nova = prompt('Nova senha (mínimo 6 caracteres):'); if(nova===null) return;
  try { await apiPost('/api/trocar-senha', {senha_atual: atual, senha_nova: nova}); alert('Senha alterada com sucesso.'); }
  catch(e){ alert('Erro: ' + e.message); }
}
/* ---------- Usuários e permissões (só master) ---------- */
let usuariosDados = [];
async function pgUsuarios(){
  $('#pagina').innerHTML = `
    <div class="topo"><div><h1>Usuários e permissões</h1><p>Defina as ações permitidas e as empresas que cada usuário pode acessar</p></div>
      <button class="btn" onclick="abrirUsuario(null)">+ Novo usuário</button></div>
    <div class="painel"><div id="tabelaUsu" class="vazio">Carregando…</div></div>`;
  usuariosDados = await api('/api/usuarios');
  const nomesEmpresas={rhcs:'RH Comércio e Serviços',livion:'Livion'};
  $('#tabelaUsu').innerHTML = `<table><thead><tr><th>Usuário</th><th>Nome</th><th>Perfil</th><th>Empresas</th><th>Permissões</th></tr></thead>
    <tbody>${usuariosDados.map((u,ix)=>{
      const perms = u.admin ? 'todas (master)' :
        [u.permissoes.emitir?'emitir/importar notas':null, u.permissoes.cadastros?'cadastros':null, u.permissoes.cancelar_nfe?'cancelar NF-e':null].filter(Boolean).join(' · ') || 'somente consulta';
      const empresas=(u.empresas||[]).map(id=>nomesEmpresas[id]||id).join(' · ') || 'nenhuma';
      return `<tr onclick="abrirUsuario(${ix})"><td><b>${esc(u.usuario)}</b></td><td>${esc(u.nome)}</td>
        <td>${u.admin?'<span class="badge b-autorizada">MASTER</span>':'<span class="badge b-manual">Operador</span>'}</td>
        <td>${esc(empresas)}</td><td>${esc(perms)}</td></tr>`;
    }).join('')}</tbody></table>`;
}
function atualizarEscopoEmpresasUsuario(){
  const master=$('#u_admin'),rhcs=$('#u_empresa_rhcs'),livion=$('#u_empresa_livion');
  if(!master||!rhcs||!livion)return;
  if(master.checked){
    rhcs.checked=true;livion.checked=true;
    $('#u_emitir').checked=true;$('#u_cadastros').checked=true;$('#u_cancelar_nfe').checked=true;
  }
  rhcs.disabled=master.checked;
  livion.disabled=master.checked;
}
function abrirUsuario(ix){
  const u = ix===null ? {permissoes:{},empresas:[]} : usuariosDados[ix];
  const novo = !u.usuario;
  const empresas=u.empresas||[];
  $('#modalTitulo').textContent = novo ? 'Novo usuário' : 'Editar usuário — ' + u.usuario;
  $('#modalCorpo').innerHTML = `
    <div class="secao"><h4>Identificação</h4>
      <div class="info-grid" style="gap:12px">
        <div class="campo"><label>Usuário (login) *</label><input id="u_login" value="${esc(u.usuario||'')}" ${novo?'':'disabled'}></div>
        <div class="campo"><label>Nome completo</label><input id="u_nome" value="${esc(u.nome||'')}"></div>
        <div class="campo"><label>${novo?'Senha inicial *':'Nova senha (deixe vazio p/ manter)'}</label><input type="password" id="u_senha"></div>
      </div></div>
    <div class="secao"><h4>Empresas autorizadas</h4>
      <div style="display:flex;flex-direction:column;gap:10px">
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="u_empresa_rhcs" ${u.admin||empresas.includes('rhcs')?'checked':''}> RH Comércio e Serviços</label>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="u_empresa_livion" ${u.admin||empresas.includes('livion')?'checked':''}> Livion</label>
        <p style="color:var(--cinza-400);font-size:12px">Selecione ao menos uma empresa. Usuários master sempre acessam as duas.</p>
      </div></div>
    <div class="secao"><h4>Permissões</h4>
      <div style="display:flex;flex-direction:column;gap:10px">
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="u_admin" ${u.admin?'checked':''} onchange="atualizarEscopoEmpresasUsuario()">
          <b>MASTER</b> — acesso total: emitir, cancelar NF-e, cadastrar, excluir, configurar certificado e usuários</label>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="u_emitir" ${u.admin||u.permissoes.emitir?'checked':''}>
          Emitir notas de devolução e dar entrada em notas (importar XML)</label>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="u_cadastros" ${u.admin||u.permissoes.cadastros?'checked':''}>
          Adicionar/editar clientes e transportadoras</label>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="u_cancelar_nfe" ${u.admin||u.permissoes.cancelar_nfe?'checked':''}>
          Cancelar NF-e autorizada (evento fiscal real)</label>
        <p style="color:var(--cinza-400);font-size:12px">Todo usuário consegue consultar notas e cadastros das empresas autorizadas. Excluir qualquer coisa é sempre exclusivo do MASTER.</p>
      </div></div>
    <div class="login-erro" id="usuErro" style="display:none"></div>`;
  $('#modalAcoes').innerHTML = `
    ${!novo && u.usuario!==SESSAO.usuario ? `<button class="btn" style="background:var(--vermelho);margin-right:auto" onclick="excluirUsuario('${esc(u.usuario)}')">Excluir usuário</button>`:''}
    <button class="btn btn-claro" onclick="fecharModal()">Cancelar</button>
    <button class="btn" onclick="salvarUsuario(${novo})">Salvar</button>`;
  atualizarEscopoEmpresasUsuario();
  $('#modalFundo').classList.add('aberto');
}
async function salvarUsuario(novo){
  try {
    const admin=$('#u_admin').checked;
    const empresas=[['rhcs','#u_empresa_rhcs'],['livion','#u_empresa_livion']].filter(([,seletor])=>$(seletor).checked).map(([id])=>id);
    if(!admin&&!empresas.length)throw new Error('Selecione ao menos uma empresa para o usuário.');
    await apiPost('/api/usuarios', {
      usuario: $('#u_login').value, nome: $('#u_nome').value,
      senha: $('#u_senha').value || undefined,
      admin,
      empresas,
      permissoes: { emitir: $('#u_emitir').checked, cadastros: $('#u_cadastros').checked, cancelar_nfe: $('#u_cancelar_nfe').checked },
    });
    fecharModal(); pgUsuarios();
  } catch(e){ $('#usuErro').textContent = e.message; $('#usuErro').style.display='block'; }
}
async function excluirUsuario(usuario){
  if(!confirm(`Excluir o usuário "${usuario}"? Ele perde o acesso imediatamente.`)) return;
  try { await apiPost('/api/usuarios/excluir', {usuario}); fecharModal(); pgUsuarios(); }
  catch(e){ alert('Erro: '+e.message); }
}

/* ---------- navegação ---------- */
const MENU_SECAO_KEY = 'olvFiscalMenuSecao';

function abrirSecaoMenu(id, persistir=true){
  document.querySelectorAll('.menu-secao-titulo').forEach(btn=>{
    const aberta = btn.dataset.secao === id;
    btn.setAttribute('aria-expanded', aberta ? 'true' : 'false');
    const painel = document.querySelector('[data-secao-conteudo="'+btn.dataset.secao+'"]');
    if(painel) painel.hidden = !aberta;
  });

  if(persistir){
    if(id) localStorage.setItem(MENU_SECAO_KEY,id);
    else localStorage.removeItem(MENU_SECAO_KEY);
  }
}

document.querySelectorAll('.menu-secao-titulo').forEach(btn=>{
  btn.onclick=()=>{
    const aberta = btn.getAttribute('aria-expanded') === 'true';
    abrirSecaoMenu(aberta ? '' : btn.dataset.secao);
  };
});

document.querySelectorAll('.menu a').forEach(a=>a.onclick=async()=>{
  try {
    await cancelarReservaTemporaria();
  } catch(e) {
    alert('Não foi possível liberar a reserva temporária: '+e.message);
    return;
  }
  document.querySelectorAll('.menu a').forEach(x=>x.classList.remove('ativo'));
  a.classList.add('ativo');

  const grupo = a.closest('.menu-secao-conteudo');
  if(grupo) abrirSecaoMenu(grupo.dataset.secaoConteudo);

  paginas[a.dataset.pagina]();
});

const menuAtivoInicial = document.querySelector('.menu a.ativo');
const grupoAtivoInicial = menuAtivoInicial ? menuAtivoInicial.closest('.menu-secao-conteudo') : null;
abrirSecaoMenu(
  grupoAtivoInicial ? grupoAtivoInicial.dataset.secaoConteudo : (localStorage.getItem(MENU_SECAO_KEY) || ''),
  false
);

/* ---------- Dashboard ---------- */
function ativarCartaoDashboard(event,destino){
  if(event.key==='Enter' || event.key===' '){
    event.preventDefault();
    abrirDestinoDashboard(destino);
  }
}
function cardDashboard(valor,descricao,destino,classes=''){
  const aria=`${descricao}: ${valor}`;
  return `<div class="card card-interativo ${classes}" role="button" tabindex="0" aria-label="${esc(aria)}"
    onclick="abrirDestinoDashboard('${destino}')" onkeydown="ativarCartaoDashboard(event,'${destino}')">
    <div class="num">${esc(valor)}</div><div class="desc">${esc(descricao)}</div></div>`;
}
function abrirDestinoDashboard(destino){
  if(destino==='sem-retorno'){ pgDiagnosticoSemRetorno(); return; }
  if(destino.startsWith('cadastros:')){ cadAbrirListaComFiltro(destino.split(':')[1]); return; }
  irPara(destino);
}
async function pgDashboard(){
  $('#pagina').innerHTML = `<div class="topo"><div><h1>Dashboard</h1><p>OLV Fiscal · Gestão e Emissão de NF-e</p></div>
    <div class="topo-acoes"><img class="topo-marca" src="./assets/logo-horizontal.png" alt="OLV Fiscal"><span id="sefazResultado" style="font-size:13px"></span>
    <button class="btn btn-claro" id="btnSefaz" onclick="testarSefaz()">📡 Testar SEFAZ</button></div></div>
    <div id="dash" class="vazio">Carregando…</div>`;
  const [d, proxNfe, cadResumoResp] = await Promise.all([
    api('/api/dashboard'),
    api('/api/devolucao/proxima?empresa='+empresaAtual),
    api('/api/cadastros/resumo?empresa='+empresaAtual)
  ]);
  const cr = cadResumoResp.resumo || {};
  const podeEmitir=SESSAO.admin || (SESSAO.permissoes && SESSAO.permissoes.emitir);
  let certCard = '';
  if(d.certificado && SESSAO.admin){
    const dias = d.certificado.dias_restantes;
    const cls = dias > 90 ? 'alerta-ok' : dias > 30 ? 'alerta-atencao' : 'alerta-erro';
    certCard = cardDashboard(dias+'d','Certificado vence em '+d.certificado.vencimento,'certificado',cls);
  }
  const linha = n => `<tr onclick="abrirNota('${n.tipo}',${n.id})"><td><b>${esc(n.numero)}</b></td><td>${esc((n.cliente||'').slice(0,34))}</td><td>${esc(n.data)}</td><td class="dir">${fmtMoeda(n.valor)}</td><td>${badge(n.status)}</td></tr>`;
  d.ultimas_entradas.forEach(n=>n.tipo='entrada');
  d.ultimas_emitidas.forEach(n=>n.tipo='saida');
  const textoRascunho=d.rascunhos_emitidos===1?'rascunho salvo':'rascunhos salvos';
  const textoPendente=d.notas_pendentes===1?'nota emitida sem retorno da SEFAZ — verificar':'notas emitidas sem retorno da SEFAZ — verificar';
  $('#dash').className='';
  $('#dash').innerHTML = `
    <div class="cards">
      ${cardDashboard(d.notas_entrada.toLocaleString('pt-BR'),'Notas de entrada · '+d.entradas_30d+' nos últimos 30 dias','entradas')}
      ${cardDashboard(d.notas_emitidas.toLocaleString('pt-BR'),'Notas emitidas · '+d.emitidas_30d+' nos últimos 30 dias','emitidas')}
      ${cardDashboard(cr.total||0,'Cadastros únicos','cadastros:total')}
      ${cardDashboard(cr.clientes??d.clientes,'Clientes','cad-clientes')}
      ${cardDashboard(cr.fornecedores||0,'Fornecedores','cad-fornecedores')}
      ${cardDashboard(cr.transportadoras??d.transportadoras,'Transportadoras','cad-transportadoras')}
      ${cardDashboard(cr.multiplos_tipos||0,'Cadastros com múltiplos tipos','cadastros:multiplos')}
      ${cardDashboard(cr.sem_categoria||0,'Cadastros sem categoria','cadastros:sem_categoria')}
      ${cardDashboard(cr.sem_grupo||0,'Cadastros sem grupo empresarial','cadastros:sem_grupo')}
      ${cardDashboard(cr.categorias_ativas||0,'Categorias ativas','cad-categorias')}
      ${cardDashboard(cr.grupos_ativos||0,'Grupos empresariais ativos','cad-grupos')}
      ${proxNfe?cardDashboard(proxNfe.proxima_nfe+' / série '+proxNfe.serie,'Próxima NF-e'+(proxNfe.alerta?' — revisar numeração':''),podeEmitir?'devolucao':'emitidas',proxNfe.alerta?'alerta-atencao':''):''}
      ${cardDashboard(d.rascunhos_emitidos,textoRascunho,'rascunhos')}
      ${cardDashboard(d.notas_pendentes,textoPendente,'sem-retorno',d.notas_pendentes?'alerta-atencao':'')}
      ${certCard}
    </div>
    <div class="grid2">
      <div class="painel"><h2>Últimas notas de entrada <a onclick="irPara('entradas')">ver todas →</a></h2>
        <table><thead><tr><th>Nº</th><th>Remetente</th><th>Data</th><th class="dir">Valor</th><th>Status</th></tr></thead>
        <tbody>${d.ultimas_entradas.map(linha).join('')}</tbody></table></div>
      <div class="painel"><h2>Últimas notas emitidas <a onclick="irPara('emitidas')">ver todas →</a></h2>
        <table><thead><tr><th>Nº</th><th>Destinatário</th><th>Data</th><th class="dir">Valor</th><th>Status</th></tr></thead>
        <tbody>${d.ultimas_emitidas.map(linha).join('')}</tbody></table></div>
    </div>`;
}
function irPara(p){
  const alvo=document.querySelector(`.menu a[data-pagina="${p}"]`);
  if(alvo){ alvo.click(); return; }
  if(paginas[p]) paginas[p]();
}
async function testarSefaz(){
  const btn = $('#btnSefaz'), out = $('#sefazResultado');
  btn.disabled = true; btn.textContent = 'Consultando…'; out.textContent = '';
  try {
    const r = await api('/api/sefaz-status');
    out.innerHTML = r.ok
      ? `<span class="badge b-autorizada">SEFAZ em operação (${esc(r.ambiente)})</span>`
      : `<span class="badge b-cancelada">${esc(r.motivo || r.erro || 'SEFAZ indisponível')}</span>${r.configuracao_certificado_pendente&&SESSAO.admin?' <button class="btn-link" onclick="irPara(\'certificado\')">Configurar certificado</button>':''}`;
  } catch(e){
    out.innerHTML = `<span class="badge b-cancelada">${esc(e.message)}</span>`;
  }
  btn.disabled = false; btn.textContent = '📡 Testar SEFAZ';
}
/* ---------- Notas ---------- */
function pgNotas(tipo){
  const titulo = tipo==='entrada' ? 'Notas de entrada' : 'Notas emitidas';
  const sub = tipo==='entrada'
    ? 'Notas recebidas / importadas (mercadoria para conserto)'
    : 'NF-e emitidas (devoluções de reparo e vendas)';

  const opcoesStatus = tipo === 'saida'
    ? '<option value="">Todos</option><option value="rascunho">Rascunho</option><option value="autorizada">Autorizada</option><option value="cancelada">Cancelada</option><option value="rejeitada">Rejeitada</option><option value="pendente">Sem retorno</option>'
    : '<option value="">Todos</option><option value="manual">Lançamento manual</option><option value="autorizada">Autorizada</option><option value="cancelada">Cancelada</option><option value="rejeitada">Rejeitada</option>';

  const filtroExtra = tipo==='entrada'
    ? `<div class="campo"><label>Devolução</label><select id="fdev">
         <option value="">Todas</option>
         <option value="pendente">Pendente</option>
         <option value="parcial">Parcialmente devolvida</option>
         <option value="devolvida">100% devolvida</option>
       </select></div>`
    : `<div class="campo"><label>Natureza</label><select id="fnatureza">
         <option value="">Todas</option>
       </select></div>`;

  $('#pagina').innerHTML = `
    <div class="topo"><div><h1>${titulo}</h1><p>${sub}</p></div></div>
    <div class="filtros">
      <div class="campo"><label>Buscar</label><input type="search" id="fq" placeholder="Nº da nota, cliente, CNPJ ou chave…"></div>
      <div class="campo"><label>De</label><input type="date" id="fde"></div>
      <div class="campo"><label>Até</label><input type="date" id="fate"></div>
      <div class="campo"><label>Status</label><select id="fst">${opcoesStatus}</select></div>
      ${filtroExtra}
      <button class="btn" onclick="carregarNotas('${tipo}')">Filtrar</button>
      <button class="btn btn-claro" onclick="pgNotas('${tipo}')">Limpar</button>
    </div>
    <div class="painel"><div id="tabelaNotas" class="vazio">Carregando…</div></div>`;

  $('#fq').addEventListener('keydown',e=>{
    if(e.key==='Enter') carregarNotas(tipo);
  });

  if(tipo==='saida') carregarNaturezasFiltro();
  carregarNotas(tipo);
}

async function carregarNaturezasFiltro(){
  const sel=$('#fnatureza');
  if(!sel) return;

  try{
    const d=await api('/api/notas/naturezas');
    const atual=sel.value;
    sel.innerHTML='<option value="">Todas</option>'+
      (d.itens||[]).map(n=>
        `<option value="${esc(n.valor)}">${esc(n.rotulo)}</option>`
      ).join('');
    sel.value=atual;
  }catch(e){
    console.warn('Falha ao carregar naturezas do filtro',e);
  }
}

async function carregarNotas(tipo){
  const p = new URLSearchParams({tipo});

  if($('#fq').value) p.set('q',$('#fq').value);
  if($('#fde').value) p.set('de',$('#fde').value);
  if($('#fate').value) p.set('ate',$('#fate').value);
  if($('#fst').value) p.set('status',$('#fst').value);

  const fdev=$('#fdev');
  if(tipo==='entrada' && fdev && fdev.value)
    p.set('devolucao',fdev.value);

  const fnatureza=$('#fnatureza');
  if(tipo==='saida' && fnatureza && fnatureza.value)
    p.set('natureza',fnatureza.value);

  $('#tabelaNotas').innerHTML='<div class="vazio">Carregando…</div>';

  const dados = await api('/api/notas?'+p);

  if(!dados.length){
    $('#tabelaNotas').innerHTML='<div class="vazio">Nenhuma nota encontrada com esses filtros.</div>';
    return;
  }

  const badgeDevCol = n => {
    if(tipo!=='entrada') return '';

    if(!n.devolucao || n.devolucao.tipo==='pendente'){
      const txt=n.devolucao && n.devolucao.situacao==='indeterminado'
        ? 'Pendente / conferir'
        : 'Pendente';
      return `<td><span class="badge b-outra">${txt}</span></td>`;
    }

    if(n.devolucao.tipo==='total')
      return '<td><span class="badge b-autorizada">100% devolvida</span></td>';

    return `<td><span class="badge b-manual">Parcial — saldo ${Number(n.devolucao.saldo||0).toLocaleString('pt-BR',{maximumFractionDigits:4})}</span></td>`;
  };

  $('#tabelaNotas').innerHTML =
    `<table><thead><tr>
      <th>Nº</th>
      <th>${tipo==='entrada'?'Remetente':'Destinatário'}</th>
      <th>CNPJ</th><th>Data</th><th>CFOP</th><th>Natureza</th>
      <th class="dir">Valor</th><th>Status</th>
      ${tipo==='entrada'?'<th>Devolução</th>':''}
    </tr></thead>
    <tbody>${dados.map(n=>`<tr onclick="abrirNota('${tipo}',${n.id})">
      <td><b>${esc(n.numero)}</b></td>
      <td>${esc((n.cliente||'').slice(0,38))}</td>
      <td class="mono">${esc(n.cnpj)}</td>
      <td>${esc(n.data)}</td>
      <td>${esc(n.cfop)}</td>
      <td>${esc((n.natureza||'').slice(0,28))}</td>
      <td class="dir">${fmtMoeda(n.valor)}</td>
      <td>${badge(n.status)}</td>
      ${badgeDevCol(n)}
    </tr>`).join('')}</tbody></table>
    <div style="padding:10px 14px;color:var(--cinza-400);font-size:12px">${dados.length} nota(s)</div>`;
}

/* ---------- Rascunhos ---------- */
function pgRascunhos(){
  $('#pagina').innerHTML = `
    <div class="topo"><div><h1>Rascunhos válidos</h1><p id="filtroRascunhosAtivo">Filtro ativo: somente notas que podem continuar a emissão</p></div>
      <button class="btn btn-claro" onclick="irPara('dashboard')">Voltar ao dashboard</button></div>
    <div class="filtros">
      <div class="campo"><label>Buscar</label><input type="search" id="frq" placeholder="Nº da nota, cliente ou CNPJ..."></div>
      <button class="btn" onclick="carregarRascunhos()">Filtrar</button>
      <button class="btn btn-claro" onclick="limparFiltroRascunhos()">Limpar filtro</button>
    </div>
    <div class="painel"><div id="tabelaRascunhos" class="vazio">Carregando...</div></div>`;
  $('#frq').addEventListener('keydown',e=>{if(e.key==='Enter')carregarRascunhos()});
  carregarRascunhos();
}
function limparFiltroRascunhos(){
  $('#frq').value='';
  carregarRascunhos();
}
async function carregarRascunhos(){
  const p = new URLSearchParams({limite:10000});
  const busca=$('#frq').value.trim();
  if(busca) p.set('q',busca);
  $('#filtroRascunhosAtivo').textContent=busca
    ? 'Filtro ativo: rascunhos válidos contendo "'+busca+'"'
    : 'Filtro ativo: somente notas que podem continuar a emissão';
  $('#tabelaRascunhos').innerHTML='<div class="vazio">Carregando...</div>';
  const resposta = await api('/api/dashboard/detalhes/rascunhos?'+p);
  const dados=resposta.itens||[];
  if(!dados.length){
    $('#tabelaRascunhos').innerHTML='<div class="vazio">Nenhum rascunho válido disponível para edição.</div>';
    return;
  }
  const podeEmitir=SESSAO.admin || (SESSAO.permissoes && SESSAO.permissoes.emitir);
  $('#tabelaRascunhos').innerHTML = `<div class="tabela-rolagem"><table class="fiscal-itens"><thead><tr><th>Nº</th><th>Destinatário</th><th>CNPJ</th><th>Data</th><th class="dir">Valor</th><th>Classificação</th><th>Ações</th></tr></thead>
    <tbody>${dados.map(n=>`<tr onclick="abrirNota('saida',${n.id})">
      <td data-label="Nº"><b>${esc(n.numero)}</b></td><td data-label="Destinatário">${esc(n.destinatario)}</td><td data-label="CNPJ" class="mono">${esc(n.cnpj)}</td>
      <td data-label="Data">${esc(n.data)}</td><td data-label="Valor" class="dir">${fmtMoeda(n.valor)}</td>
      <td data-label="Classificação">${esc(n.motivo)}${avisoReservaRascunho(n)}</td>
      <td data-label="Ações"><div class="rascunho-acoes">${podeEmitir?`<button class="btn" onclick="event.stopPropagation();continuarRascunho(${n.id})">Continuar emissão</button>`:'Somente consulta'}${botaoExcluirRascunho(n)}</div></td></tr>`).join('')}</tbody></table></div>
    <div style="padding:10px 14px;color:var(--cinza-400);font-size:12px">${resposta.total} rascunho(s) válido(s)</div>`;
}

/* ---------- Diagnóstico sem retorno ---------- */
function pgDiagnosticoSemRetorno(){
  document.querySelectorAll('.menu a').forEach(x=>x.classList.remove('ativo'));
  $('#pagina').innerHTML = `
    <div class="topo"><div><h1>Notas emitidas sem retorno da SEFAZ</h1><p id="filtroSemRetornoAtivo">Filtro ativo: pendências fiscais sem desfecho local</p></div>
      <div><button class="btn btn-claro" onclick="irPara('emitidas')">Voltar para notas emitidas</button>
      <button class="btn btn-claro" onclick="irPara('dashboard')">Dashboard</button></div></div>
    <div class="aviso-leitura"><b>Esta tela é apenas para diagnóstico.</b> Nenhuma consulta ou transmissão é executada automaticamente.</div>
    <div class="filtros">
      <div class="campo"><label>Buscar</label><input type="search" id="fsrq" placeholder="Nº da nota, destinatário, CNPJ ou chave..."></div>
      <button class="btn" onclick="carregarDiagnosticoSemRetorno()">Filtrar</button>
      <button class="btn btn-claro" onclick="limparDiagnosticoSemRetorno()">Limpar filtro</button>
    </div>
    <div class="painel"><div id="tabelaSemRetorno" class="vazio">Carregando...</div></div>`;
  $('#fsrq').addEventListener('keydown',e=>{if(e.key==='Enter')carregarDiagnosticoSemRetorno()});
  carregarDiagnosticoSemRetorno();
}
function limparDiagnosticoSemRetorno(){
  $('#fsrq').value='';
  carregarDiagnosticoSemRetorno();
}
async function copiarDiagnostico(valor){
  if(!valor) return;
  try{ await navigator.clipboard.writeText(valor); }
  catch(_e){ prompt('Copie o valor:',valor); }
}
async function carregarDiagnosticoSemRetorno(){
  const p=new URLSearchParams({limite:10000});
  const busca=$('#fsrq').value.trim();
  if(busca) p.set('q',busca);
  $('#filtroSemRetornoAtivo').textContent=busca
    ? 'Filtro ativo: pendências contendo "'+busca+'"'
    : 'Filtro ativo: pendências fiscais sem desfecho local';
  $('#tabelaSemRetorno').innerHTML='<div class="vazio">Carregando...</div>';
  const resposta=await api('/api/dashboard/detalhes/sem-retorno?'+p);
  const dados=resposta.itens||[];
  if(!dados.length){
    $('#tabelaSemRetorno').innerHTML='<div class="vazio">Nenhuma nota requer diagnóstico por falta de retorno local.</div>';
    return;
  }
  $('#tabelaSemRetorno').innerHTML=`<div class="tabela-rolagem"><table><thead><tr>
    <th>Empresa</th><th>Nº / série</th><th>Data</th><th>Destinatário</th><th>CNPJ</th><th class="dir">Valor</th>
    <th>Situação local</th><th>Chave</th><th>Protocolo</th><th>Código</th><th>Último motivo</th>
    <th>XML</th><th>Origem</th><th>Razão do diagnóstico</th><th>Última ocorrência</th><th>Ações</th></tr></thead>
    <tbody>${dados.map(n=>`<tr style="cursor:default">
      <td>${esc(n.empresa)}</td><td><b>${esc(n.numero)}</b> / ${esc(n.serie)}</td><td>${esc(n.data)}</td>
      <td>${esc(n.destinatario)}</td><td class="mono">${esc(n.cnpj)}</td><td class="dir">${fmtMoeda(n.valor)}</td>
      <td>${esc(n.situacao_local||'Não informada')}</td><td class="mono">${esc(n.chave||'—')}</td><td class="mono">${esc(n.protocolo||'—')}</td>
      <td>${esc(n.ultimo_codigo_status||'—')}</td><td>${esc(n.ultimo_motivo||'—')}</td>
      <td>${n.xml_encontrado?'<span class="badge b-autorizada">Encontrado</span>':'<span class="badge b-outra">Não encontrado</span>'}</td>
      <td>${esc(n.origem_classificacao)}<br><span style="color:var(--cinza-400);font-size:11.5px">${esc(n.classe_diagnostico)} · ${esc(n.origem_registro)}</span></td><td class="diagnostico-motivo"><b>${esc(n.motivo_tecnico)}</b><br>${esc(n.motivo)}</td>
      <td>${esc(n.ultima_ocorrencia||'—')}</td><td><button class="btn btn-claro" onclick="abrirNota('saida',${n.id})">Abrir detalhes</button>
      <button class="btn btn-claro" onclick="copiarDiagnostico('${esc(n.chave||n.numero).replace(/'/g,'')}')">Copiar número/chave</button></td>
    </tr>`).join('')}</tbody></table></div>
    <div style="padding:10px 14px;color:var(--cinza-400);font-size:12px">${resposta.total} nota(s) para diagnóstico</div>`;
}
/* ---------- Detalhe da nota ---------- */
async function abrirNota(tipo,id){
  $('#modalCorpo').innerHTML='<div class="vazio">Carregando…</div>';
  $('#modalAcoes').innerHTML='';
  $('#modalFundo').classList.add('aberto');
  const n = await api(`/api/nota/${tipo}/${id}`);
  $('#modalTitulo').innerHTML = `Nota ${esc(n.numero)} ${badge(n.status)}`;
  const item = i => `<tr><td class="mono">${esc(i.codigo)}</td><td>${esc(i.descricao)}</td><td>${esc(i.ncm)}</td><td>${esc(i.cfop)}</td><td class="dir">${i.quantidade.toLocaleString('pt-BR')} ${esc(i.unidade||'')}</td><td class="dir">${fmtMoeda(i.vlr_unit)}</td><td class="dir">${fmtMoeda(i.vlr_total)}</td></tr>`;
  const kv = (k,v) => v ? `<div class="info-item"><div class="k">${k}</div><div class="v">${esc(v)}</div></div>` : '';
  const cancelamento = n.cancelamento ? `<div class="secao"><h4>Cancelamento</h4><div class="info-grid">
      ${kv('Data/hora',n.cancelamento.data)}${kv('Protocolo',n.cancelamento.protocolo)}${kv('cStat',n.cancelamento.cstat)}${kv('Usuário',n.cancelamento.usuario)}
      ${kv('Justificativa',n.cancelamento.justificativa)}${kv('Solicitação SIARE',n.cancelamento.protocolo_siare)}
    </div>${n.cancelamento.xmotivo?`<div class="aviso-leitura" style="margin-top:10px">${esc(n.cancelamento.xmotivo)}</div>`:''}</div>` : '';  const cartas = (n.cartas_correcao||[]).length ? `<div class="secao"><h4>Cartas de correção</h4>
      <table><thead><tr><th>Seq.</th><th>Data</th><th>Protocolo</th><th class="dir">Arquivos</th></tr></thead>
      <tbody>${n.cartas_correcao.map(c=>`<tr style="cursor:default"><td class="mono">${esc(c.seq)}</td><td>${esc(c.data||'')}</td><td class="mono">${esc(c.protocolo||'')}</td><td class="dir">
        <a class="btn btn-claro" style="text-decoration:none" href="/api/arquivo-evento/xml/${n.chave}/${c.seq}?empresa=${empresaAtual}&download=1" download>XML</a>
        ${c.tem_pdf?`<a class="btn btn-claro" style="text-decoration:none" href="/api/arquivo-evento/pdf/${n.chave}/${c.seq}?empresa=${empresaAtual}&download=1" download>PDF</a>`:''}
      </td></tr>`).join('')}</tbody></table>
    </div>` : '';
  $('#modalCorpo').innerHTML = `
    <div class="secao"><h4>Dados gerais</h4><div class="info-grid">
      ${kv('Emissão',n.data_emissao)}${kv('Saída',n.data_saida)}${kv('CFOP',n.cfop)}${kv('Natureza da operação',n.natureza)}
      ${kv('Finalidade',n.finalidade)}${kv('Valor total',fmtMoeda(n.valor_total))}${kv('Situação',n.situacao)}
      ${kv('Protocolo',n.protocolo)}${kv('Nota referenciada',n.nota_referenciada)}
    </div>${n.chave?`<div style="margin-top:8px" class="info-item"><div class="k">Chave de acesso</div><div class="v mono">${esc(n.chave)}</div></div>`:''}</div>
    <div class="secao"><h4>${tipo==='entrada'?'Remetente':'Destinatário'}</h4><div class="info-grid">
      ${kv('Nome',n.cliente.nome)}${kv('CNPJ',n.cliente.cnpj)}${kv('IE',n.cliente.ie)}
      ${kv('Endereço',n.cliente.endereco)}${kv('Cidade',(n.cliente.cidade||'')+(n.cliente.uf?' / '+n.cliente.uf:''))}${kv('CEP',n.cliente.cep)}
    </div></div>
    ${n.transportadora.nome?`<div class="secao"><h4>Transportadora</h4><div class="info-grid">
      ${kv('Nome',n.transportadora.nome)}${kv('Endereço',n.transportadora.endereco)}${kv('Cidade',n.transportadora.cidade)}${kv('Frete',n.transportadora.frete)}
    </div></div>`:''}
    ${tipo==='entrada' && n.devolucao_saldo ? `
    <div class="secao">
      <h4>Devolução</h4>
      <div class="info-grid">
        <div class="info-item"><div class="k">Situação</div><div class="v">${
          esc(({
            devolvida:'100% DEVOLVIDA',
            parcial:'PARCIALMENTE DEVOLVIDA',
            aguardando:'PENDENTE',
            indeterminado:'PENDENTE / CONFERIR'
          })[n.devolucao_saldo.situacao] || n.devolucao_saldo.situacao)
        }</div></div>
        <div class="info-item"><div class="k">Quantidade original</div><div class="v">${Number(n.devolucao_saldo.original||0).toLocaleString('pt-BR',{maximumFractionDigits:4})}</div></div>
        <div class="info-item"><div class="k">Já devolvida</div><div class="v">${Number(n.devolucao_saldo.devolvida||0).toLocaleString('pt-BR',{maximumFractionDigits:4})}</div></div>
        <div class="info-item"><div class="k">Saldo calculado</div><div class="v">${Number(n.devolucao_saldo.calculado||0).toLocaleString('pt-BR',{maximumFractionDigits:4})}</div></div>
        <div class="info-item"><div class="k">Saldo efetivo</div><div class="v">${Number(n.devolucao_saldo.efetivo||0).toLocaleString('pt-BR',{maximumFractionDigits:4})}</div></div>
      </div>

      <div style="margin-top:12px;overflow:auto">
      <table>
        <thead><tr>
          <th>Código</th><th>Descrição</th>
          <th class="dir">Original</th>
          <th class="dir">Devolvida</th>
          <th class="dir">Calculado</th>
          <th class="dir">Ajuste manual</th>
          <th class="dir">Disponível</th>
          <th></th>
        </tr></thead>
        <tbody>${n.devolucao_saldo.itens.map(i=>`
          <tr>
            <td>${esc(i.codigo)}</td>
            <td>${esc(i.descricao)}</td>
            <td class="dir">${Number(i.original||0).toLocaleString('pt-BR',{maximumFractionDigits:4})}</td>
            <td class="dir">${Number(i.devolvida||0).toLocaleString('pt-BR',{maximumFractionDigits:4})}</td>
            <td class="dir">${Number(i.saldo_calculado||0).toLocaleString('pt-BR',{maximumFractionDigits:4})}</td>
            <td class="dir">${i.ajuste_manual===null?'—':Number(i.ajuste_manual).toLocaleString('pt-BR',{maximumFractionDigits:4})}</td>
            <td class="dir"><b>${Number(i.saldo_efetivo||0).toLocaleString('pt-BR',{maximumFractionDigits:4})}</b></td>
            <td>
              ${n.pode_ajustar_saldo_devolucao
                ? `<button class="btn btn-claro" onclick="event.stopPropagation();ajustarSaldoNota(${n.id},${i.id},${Number(i.saldo_efetivo||0)},${Number(i.saldo_calculado||0)})">Corrigir saldo</button>
                   ${i.ajuste_manual!==null
                     ? `<button class="btn btn-claro" onclick="event.stopPropagation();removerAjusteSaldoNota(${n.id},${i.id})">Remover ajuste</button>`
                     : ''}`
                : ''}
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
      </div>
      ${n.devolucao_saldo.marcada_total
        ? '<div class="aviso-leitura" style="margin-top:10px">Esta nota foi marcada manualmente como 100% devolvida.</div>'
        : ''}
    </div>` : ''}
    <div class="secao"><h4>Itens (${n.itens.length})</h4>
      ${n.itens.length?`<table><thead><tr><th>Código</th><th>Descrição</th><th>NCM</th><th>CFOP</th><th class="dir">Qtde</th><th class="dir">V. unit</th><th class="dir">V. total</th></tr></thead><tbody>${n.itens.map(item).join('')}</tbody></table>`:'<div class="vazio">Sem itens vinculados.</div>'}
    </div>
    ${n.obs?`<div class="secao"><h4>Observações</h4><div style="white-space:pre-wrap;color:var(--cinza-600)">${esc(n.obs)}</div></div>`:''}
    ${cancelamento}${cartas}`;
  let acoes = '<button class="btn btn-claro" onclick="fecharModal()">Fechar</button>';
  if(n.tem_xml) acoes = `<a class="btn btn-claro" style="text-decoration:none" href="/api/arquivo/xml/${n.chave}?empresa=${empresaAtual}&download=1" download>Baixar XML</a>` + acoes;
  if(n.cancelamento) acoes = `<a class="btn btn-claro" style="text-decoration:none" href="/api/nota/saida/${n.id}/cancelamento/xml?empresa=${empresaAtual}&download=1" download>Baixar XML do cancelamento</a>` + acoes;
  if(n.tem_pdf) acoes = `<a class="btn" style="text-decoration:none" href="/api/arquivo/pdf/${n.chave}?empresa=${empresaAtual}&download=1" download>Baixar DANFE (PDF)</a>` + acoes;
  const cancelada = n.status==='cancelada' || !!n.cancelamento;
  if(tipo==='saida' && n.status==='autorizada' && !cancelada && n.chave && (SESSAO.admin || (SESSAO.permissoes && SESSAO.permissoes.emitir))) acoes = `<button class="btn btn-claro" onclick="regenerarDanfe('${n.chave}')">Regenerar DANFE</button>` + acoes;
  if(tipo==='saida' && n.status==='autorizada' && !cancelada && n.chave && (SESSAO.admin || (SESSAO.permissoes && SESSAO.permissoes.emitir))) acoes = `<button class="btn btn-claro" onclick="abrirCartaCorrecao(${n.id})">Carta de correção</button>` + acoes;
  if(tipo==='saida' && n.status==='autorizada' && !cancelada && n.chave && n.pode_cancelar_nfe) acoes = `<button class="btn" style="background:var(--vermelho);margin-right:auto" onclick="abrirCancelamentoNFe(${n.id})">Cancelar NF-e</button>` + acoes;
  if(tipo==='saida' && n.status==='rascunho' && (SESSAO.admin || (SESSAO.permissoes && SESSAO.permissoes.emitir)))
    acoes = `<button class="btn" onclick="continuarRascunho(${n.id})">Continuar emissão</button>` + acoes;

  if(tipo==='saida'&&window.olvDrive){
    const canSend=SESSAO.admin||SESSAO.permissoes?.onedrive_nfe;
    if(n.status==='autorizada'&&!cancelada&&canSend&&/^\d{44}$/.test(n.chave))
      acoes+='<button class="btn btn-claro" type="button" onclick="olvDrive.send({chave:\''+n.chave+'\'})">Enviar para o OneDrive</button>';
    if(n.status==='rascunho'&&(SESSAO.admin||SESSAO.permissoes?.emitir)&&Number.isSafeInteger(Number(n.id)))
      acoes+='<button class="btn btn-claro" type="button" onclick="olvDrive.send({rascunho:'+Number(n.id)+'})">Enviar para o OneDrive</button>';
  }
  if(tipo==='saida' && n.status==='rascunho' && n.pode_excluir_rascunho)
    acoes = botaoExcluirRascunho(n) + acoes;

  if(tipo==='entrada' && n.pode_ajustar_saldo_devolucao && n.devolucao_saldo){
    if(n.devolucao_saldo.marcada_total)
      acoes = `<button class="btn btn-claro" onclick="reabrirDevolucaoDetalhe('${esc(n.numero)}',${n.id})">Reabrir saldo de devolução</button>` + acoes;
    else
      acoes = `<button class="btn btn-claro" onclick="marcarDevolvidaDetalhe(${n.id},'${esc(n.numero)}')">Marcar como 100% devolvida</button>` + acoes;
  }

  if(tipo==='entrada' && SESSAO.admin)
    acoes = `<button class="btn" style="background:var(--vermelho);margin-right:auto" onclick="excluirNotaEntrada(${n.id},'${esc(n.numero)}')">Excluir nota</button>` + acoes;

  $('#modalAcoes').innerHTML = acoes;
}

async function regenerarDanfe(chave){
  if(!confirm('Regenerar o DANFE usando o XML já autorizado?\n\nA NF-e não será reenviada à SEFAZ.')) return;
  try{
    const r=await apiPost(`/api/nfe/${encodeURIComponent(chave)}/regenerar-danfe?empresa=${empresaAtual}`,{});
    alert(r.mensagem || 'DANFE regenerado com sucesso.');
    window.location.href=r.url+'&t='+Date.now();
  }catch(e){
    alert('Não foi possível regenerar o DANFE: '+e.message);
  }
}

async function ajustarSaldoNota(idNota,idItem,atual,maximo){
  const valorTxt=prompt(
    `Novo saldo disponível para devolução:\nAtual: ${atual}\nMáximo calculado: ${maximo}`,
    atual
  );
  if(valorTxt===null) return;

  const saldo=Number(String(valorTxt).replace(',','.'));
  if(!Number.isFinite(saldo) || saldo<0 || saldo>maximo){
    alert(`Informe um valor entre 0 e ${maximo}.`);
    return;
  }

  const motivo=prompt('Motivo do ajuste manual:','');
  if(motivo===null) return;
  if(motivo.trim().length<3){
    alert('Informe o motivo do ajuste.');
    return;
  }

  try{
    await apiPost(
      `/api/nota/entrada/${idNota}/devolucao/ajuste?empresa=${empresaAtual}`,
      {id_item:idItem,saldo,motivo:motivo.trim()}
    );
    await abrirNota('entrada',idNota);
    const ativa=document.querySelector('.menu a.ativo');
    if(ativa && ativa.dataset.pagina==='entradas') carregarNotas('entrada');
  }catch(e){
    alert('Erro ao corrigir saldo: '+e.message);
  }
}

async function removerAjusteSaldoNota(idNota,idItem){
  const motivo=prompt('Motivo para remover o ajuste manual:','');
  if(motivo===null) return;
  if(motivo.trim().length<3){
    alert('Informe o motivo.');
    return;
  }

  try{
    await apiPost(
      `/api/nota/entrada/${idNota}/devolucao/remover-ajuste?empresa=${empresaAtual}`,
      {id_item:idItem,motivo:motivo.trim()}
    );
    await abrirNota('entrada',idNota);
  }catch(e){
    alert('Erro ao remover ajuste: '+e.message);
  }
}

async function marcarDevolvidaDetalhe(id,numero){
  if(!confirm(`Marcar a nota ${numero} como 100% devolvida?`)) return;

  const motivo=prompt(
    'Motivo / observação para marcar como 100% devolvida:',
    'Saldo conferido manualmente'
  );
  if(motivo===null) return;

  try{
    await apiPost(
      `/api/devolucao/marcar-devolvida?empresa=${empresaAtual}`,
      {id,observacao:motivo.trim()}
    );
    await abrirNota('entrada',id);
  }catch(e){
    alert('Erro: '+e.message);
  }
}

async function reabrirDevolucaoDetalhe(numero,id){
  if(!confirm(`Reabrir o saldo de devolução da nota ${numero}?`)) return;

  const motivo=prompt(
    'Motivo da reabertura:',
    'Reabertura manual para nova conferência'
  );
  if(motivo===null) return;

  try{
    await apiPost(
      `/api/devolucao/desfazer-ajuste?empresa=${empresaAtual}`,
      {numero,observacao:motivo.trim()}
    );
    await abrirNota('entrada',id);
  }catch(e){
    alert('Erro: '+e.message);
  }
}

function avisoReservaRascunho(n){
  const r=n.reserva_fiscal;
  if(!r)return '';
  const estado=r.status==='ASSINADO'?'Assinada, sem envio confirmado':esc(r.status);
  return `<small class="reserva-fiscal">NF-e ${esc(r.number)}/${esc(String(r.series).padStart(3,'0'))} · ${estado}. Exclusão bloqueada pela reserva fiscal.</small>`;
}
function botaoExcluirRascunho(n){
  if(!n.pode_excluir_rascunho)return '';
  return `<button class="btn btn-claro excluir-rascunho" type="button" data-numero="${esc(n.numero)}" data-versao="${esc(n.updatedAt)}" onclick="event.stopPropagation();excluirRascunhoNFe(${n.id},this)">Excluir rascunho</button>`;
}
async function excluirRascunhoNFe(id,button){
  if(button.disabled)return;
  const {numero,versao}=button.dataset;
  if(!confirm(`Excluir o rascunho ${numero}?\n\nEle sairá da lista e os itens ficarão disponíveis novamente. A numeração fiscal será preservada.`))return;
  const motivo=prompt('Informe o motivo da exclusão','Rascunho abandonado');
  if(motivo===null)return;
  if(motivo.trim().length<3){alert('Informe o motivo da exclusão com pelo menos três caracteres.');return;}
  button.disabled=true;
  try{
    await apiPost(`/api/nota/saida/${id}/excluir-rascunho?empresa=${empresaAtual}`,
      {confirmar:true,motivo:motivo.trim(),updatedAt:versao||null});
  }catch(error){
    alert('Exclusão bloqueada. '+error.message);
    return;
  }finally{button.disabled=false;}
  fecharModal();
  try{
    if($('#tabelaRascunhos'))await carregarRascunhos();
    else if($('#tabelaNotas'))await carregarNotas('saida');
    else await pgDashboard();
  }catch{alert('Rascunho excluído. Atualize a página para recarregar a lista.');}
}

let rascunhoAtual = null;
function numInput(v){ return Number(v||0).toString(); }
function calcularRascunho(){
  let total = 0;
  document.querySelectorAll('#rascItens tbody tr').forEach(tr=>{
    const qtd = Number(tr.querySelector('.rasc-qtd').value || 0);
    const unit = Number(tr.querySelector('.rasc-unit').value || 0);
    const linha = qtd * unit;
    total += linha;
    tr.querySelector('.rasc-total').textContent = fmtMoeda(linha);
  });
  const el = $('#rascTotal');
  if(el) el.textContent = fmtMoeda(total);
}
async function abrirEditarRascunho(id){
  $('#modalTitulo').textContent = 'Editar rascunho';
  $('#modalCorpo').innerHTML = '<div class="vazio">Carregando rascunho…</div>';
  $('#modalAcoes').innerHTML = '';
  $('#modalFundo').classList.add('aberto');
  let r;
  try { r = await api(`/api/rascunho/${id}`); }
  catch(e){ $('#modalCorpo').innerHTML = `<div class="aviso-leitura">${esc(e.message)}</div>`; return; }
  rascunhoAtual = r;
  const item = i => `<tr data-id="${i.id}" style="cursor:default">
    <td class="mono">${esc(i.codigo)}</td>
    <td><input class="rasc-desc" value="${esc(i.descricao)}" style="width:100%;min-width:240px"></td>
    <td>${esc(i.ncm||'')}</td>
    <td class="dir"><input class="rasc-qtd" type="number" min="0.0001" step="0.0001" value="${numInput(i.quantidade)}" onchange="calcularRascunho()" style="min-width:90px;text-align:right"></td>
    <td class="dir"><input class="rasc-unit" type="number" min="0" step="0.01" value="${numInput(i.vlr_unit)}" onchange="calcularRascunho()" style="min-width:110px;text-align:right"></td>
    <td class="dir rasc-total">${fmtMoeda(i.vlr_total)}</td>
  </tr>`;
  $('#modalCorpo').innerHTML = `
    <div class="secao"><h4>Dados do rascunho</h4><div class="info-grid">
      <div class="info-item"><div class="k">NF-e</div><div class="v mono">${esc(r.numero)}</div></div>
      <div class="info-item"><div class="k">Cliente</div><div class="v">${esc(r.cliente)}</div></div>
      <div class="info-item"><div class="k">Natureza</div><div class="v">${esc(r.natureza)}</div></div>
      <div class="info-item"><div class="k">CFOP</div><div class="v mono">${esc(r.cfop)}</div></div>
      <div class="info-item"><div class="k">Total</div><div class="v" id="rascTotal">${fmtMoeda(r.valor_total)}</div></div>
    </div></div>
    <div class="secao"><h4>Observações</h4>
      <textarea id="rascObs" style="width:100%;min-height:92px;padding:8px 12px;border:var(--borda);border-radius:8px;font-family:inherit;font-size:13.5px">${esc(r.obs||'')}</textarea>
    </div>
    <div class="secao"><h4>Itens (${r.itens.length})</h4>
      <table id="rascItens"><thead><tr><th>Código</th><th>Descrição</th><th>NCM</th><th class="dir">Qtde</th><th class="dir">V. unit</th><th class="dir">Total</th></tr></thead>
      <tbody>${r.itens.map(item).join('')}</tbody></table>
    </div>
    <div class="aviso-leitura">Só rascunhos sem chave, protocolo e autorização podem ser salvos. Natureza, CFOP e exclusão de itens ficam travados nesta primeira versão.</div>
    <div class="login-erro" id="rascErro" style="display:none"></div>`;
  $('#modalAcoes').innerHTML = `
    <button class="btn btn-claro" onclick="abrirNota('saida',${id})">Cancelar</button>
    <button class="btn" onclick="salvarRascunho(${id})">Salvar rascunho</button>`;
  calcularRascunho();
}
async function salvarRascunho(id){
  const itens = [...document.querySelectorAll('#rascItens tbody tr')].map(tr=>({
    id: Number(tr.dataset.id),
    descricao: tr.querySelector('.rasc-desc').value,
    quantidade: Number(tr.querySelector('.rasc-qtd').value || 0),
    vlr_unit: Number(tr.querySelector('.rasc-unit').value || 0),
  }));
  try {
    await apiPost(`/api/rascunho/${id}?empresa=${empresaAtual}`, {obs: $('#rascObs').value, itens});
    await abrirNota('saida', id);
    const ativa = document.querySelector('.menu a.ativo');
    if(ativa && ativa.dataset.pagina === 'emitidas') carregarNotas('saida');
  } catch(e){
    $('#rascErro').textContent = e.message;
    $('#rascErro').style.display = 'block';
  }
}


let cancelamentoPreparado = null;
async function abrirCancelamentoNFe(id){
  $('#modalTitulo').textContent = 'Cancelar NF-e';
  $('#modalCorpo').innerHTML = '<div class="vazio">Validando autorização, prazo e empresa…</div>';
  $('#modalAcoes').innerHTML = '';
  $('#modalFundo').classList.add('aberto');
  try {
    const d = await api(`/api/nota/saida/${id}/cancelamento/preparar?empresa=${empresaAtual}`);
    cancelamentoPreparado = d;
    if(!d.pode_cancelar){
      $('#modalCorpo').innerHTML = `<div class="aviso-leitura"><b>Cancelamento bloqueado.</b><br>${esc(d.motivo_bloqueio||'A NF-e não pode ser cancelada.')}</div>`;
      $('#modalAcoes').innerHTML = `<button class="btn" onclick="abrirNota('saida',${id})">Voltar para a nota</button>`;
      return;
    }
    const extemporaneo=d.tipo!=='normal', penalidade=d.tipo==='extemporaneo_penalidade';
    $('#modalCorpo').innerHTML = `
      <div class="secao"><h4>NF-e que será cancelada</h4><div class="info-grid">
        <div class="info-item"><div class="k">NF-e</div><div class="v mono">${esc(d.numero)}/${String(d.serie||'1').padStart(3,'0')}</div></div>
        <div class="info-item"><div class="k">Destinatário</div><div class="v">${esc(d.destinatario)}</div></div>
        <div class="info-item"><div class="k">Valor</div><div class="v">${fmtMoeda(d.valor)}</div></div>
        <div class="info-item"><div class="k">Autorização</div><div class="v">${esc(d.data_autorizacao)}</div></div>
        <div class="info-item"><div class="k">Tempo desde a autorização</div><div class="v">${Number(d.horas_desde_autorizacao).toLocaleString('pt-BR',{maximumFractionDigits:2})} horas</div></div>
      </div><div class="info-item" style="margin-top:10px"><div class="k">Chave</div><div class="v mono">${esc(d.chave)}</div></div></div>
      ${extemporaneo?`<div class="aviso-leitura"><b>Prazo normal de 24 horas encerrado.</b><br>Em Minas Gerais, o cancelamento desta NF-e exige procedimento extemporâneo junto ao SIARE.${penalidade?'<br><b>Acima de 168 horas: o pedido pode estar sujeito a penalidade conforme a legislação de Minas Gerais.</b>':''}</div>`:''}
      <div class="secao"><h4>Motivo do cancelamento</h4>
        <textarea id="cancelJustificativa" minlength="15" maxlength="255" style="width:100%;min-height:120px;padding:10px 12px;border:var(--borda);border-radius:8px;font-family:inherit;font-size:13.5px" placeholder="Descreva o motivo com 15 a 255 caracteres"></textarea>
        <div style="margin-top:6px;color:var(--cinza-400);font-size:12px">Mínimo 15 e máximo 255 caracteres.</div>
      </div>
      ${extemporaneo?`<div class="secao"><h4>Procedimento extemporâneo no SIARE</h4>
        <label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="cancelSiareRealizado"> Confirmo que o procedimento de cancelamento extemporâneo foi realizado no SIARE.</label>
        <div class="campo" style="margin-top:10px"><label>Protocolo/Solicitação SIARE *</label><input id="cancelSiareProtocolo" maxlength="100"></div>
        ${penalidade?'<label style="display:flex;gap:8px;align-items:flex-start;margin-top:10px"><input type="checkbox" id="cancelPenalidade"> Li e confirmo o alerta de possível penalidade para pedido acima de 168 horas.</label>':''}
      </div>`:''}
      <div class="secao"><h4>Declarações obrigatórias</h4><div style="display:flex;flex-direction:column;gap:11px">
        <label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="cancelSemCirculacao"> Confirmo que não houve circulação da mercadoria relacionada a esta NF-e.</label>
        <label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="cancelSemServico"> Confirmo que não houve prestação de serviço relacionada a esta NF-e.</label>
        <label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="cancelSemDuplicata"> Confirmo que esta NF-e não está vinculada a Duplicata Escritural.</label>
      </div></div>
      <div class="aviso-leitura" style="border-color:#fecaca;background:#fef2f2;color:#991b1b"><b>O cancelamento é um evento fiscal real e será transmitido à SEFAZ.</b><br>Após homologado, não pode ser desfeito pelo OLV Fiscal.</div>
      <div class="login-erro" id="cancelErro" style="display:none"></div>`;
    $('#modalAcoes').innerHTML = `<button class="btn btn-claro" onclick="abrirNota('saida',${id})">Voltar</button><button class="btn" id="cancelTransmitir" style="background:var(--vermelho)" onclick="transmitirCancelamentoNFe(${id})">CONFIRMAR E TRANSMITIR CANCELAMENTO</button>`;
  }catch(e){
    $('#modalCorpo').innerHTML=`<div class="aviso-leitura">${esc(e.message)}</div>`;
    $('#modalAcoes').innerHTML=`<button class="btn" onclick="abrirNota('saida',${id})">Voltar</button>`;
  }
}

async function transmitirCancelamentoNFe(id){
  const d=cancelamentoPreparado||{}, justificativa=($('#cancelJustificativa').value||'').trim();
  const erro=$('#cancelErro'), botao=$('#cancelTransmitir');
  erro.style.display='none';
  if(justificativa.length<15||justificativa.length>255){erro.textContent='Informe uma justificativa com 15 a 255 caracteres.';erro.style.display='block';return;}
  if(!$('#cancelSemCirculacao').checked||!$('#cancelSemServico').checked||!$('#cancelSemDuplicata').checked){erro.textContent='Confirme todas as declarações obrigatórias.';erro.style.display='block';return;}
  const extemporaneo=d.tipo!=='normal', penalidade=d.tipo==='extemporaneo_penalidade';
  if(extemporaneo&&(!$('#cancelSiareRealizado').checked||!($('#cancelSiareProtocolo').value||'').trim())){erro.textContent='Confirme o procedimento e informe o protocolo/solicitação SIARE.';erro.style.display='block';return;}
  if(penalidade&&!$('#cancelPenalidade').checked){erro.textContent='Confirme o alerta de possível penalidade.';erro.style.display='block';return;}
  if(!confirm(`SEGUNDA CONFIRMAÇÃO\n\nTransmitir agora o cancelamento fiscal real da NF-e ${d.numero}?\n\nEsta ação não pode ser desfeita pelo OLV Fiscal.`))return;
  botao.disabled=true;
  try{
    const payload={justificativa,confirma_sem_circulacao:true,confirma_sem_servico:true,confirma_sem_duplicata:true};
    if(extemporaneo){payload.extemporaneo=true;payload.confirma_siare_realizado=true;payload.protocolo_siare=$('#cancelSiareProtocolo').value.trim();}
    if(penalidade)payload.confirma_penalidade=true;
    const r=await apiPost(`/api/nota/saida/${id}/cancelar?empresa=${empresaAtual}`,payload);
    $('#modalCorpo').innerHTML=`<div class="aviso-leitura" style="background:var(--verde-claro);border-color:#bbf7d0;color:var(--verde)"><b>NF-e cancelada.</b><br>cStat: ${esc(r.cstat||'')}<br>Protocolo: <span class="mono">${esc(r.protocolo||'')}</span><br>${esc(r.motivo||'')}</div>`;
    $('#modalAcoes').innerHTML=`${r.xml_url?`<a class="btn btn-claro" style="text-decoration:none" href="${r.xml_url}" download>Baixar XML do cancelamento</a>`:''}<button class="btn" onclick="abrirNota('saida',${id})">Voltar para a nota</button>`;
  }catch(e){erro.textContent=e.message;erro.style.display='block';botao.disabled=false;}
}

async function abrirCartaCorrecao(id){
  $('#modalTitulo').textContent = 'Carta de corre\u00e7\u00e3o';
  $('#modalCorpo').innerHTML = `
    <div class="aviso-leitura"><b>Aten\u00e7\u00e3o:</b> a Carta de Corre\u00e7\u00e3o \u00e9 um evento fiscal real. Ela n\u00e3o pode corrigir valor, imposto, quantidade, destinat\u00e1rio/remetente ou datas da NF-e.</div>
    <div class="secao"><h4>Texto da corre\u00e7\u00e3o</h4>
      <textarea id="cceTexto" maxlength="1000" style="width:100%;min-height:160px;padding:10px 12px;border:var(--borda);border-radius:8px;font-family:inherit;font-size:13.5px" placeholder="Descreva exatamente a corre\u00e7\u00e3o..."></textarea>
      <div style="margin-top:6px;color:var(--cinza-400);font-size:12px">M\u00ednimo 15 e m\u00e1ximo 1000 caracteres.</div>
    </div>
    <div class="login-erro" id="cceErro" style="display:none"></div>`;
  $('#modalAcoes').innerHTML = `
    <button class="btn btn-claro" onclick="abrirNota('saida',${id})">Cancelar</button>
    <button class="btn" onclick="emitirCartaCorrecao(${id})">Emitir carta de corre\u00e7\u00e3o</button>`;
  $('#modalFundo').classList.add('aberto');
}
async function emitirCartaCorrecao(id){
  const texto = ($('#cceTexto').value||'').trim();
  if(texto.length < 15){ $('#cceErro').textContent = 'Informe uma corre\u00e7\u00e3o com ao menos 15 caracteres.'; $('#cceErro').style.display='block'; return; }
  if(!confirm('Confirmar emiss\u00e3o da Carta de Corre\u00e7\u00e3o?\n\nIsso envia um evento fiscal real para a SEFAZ.')) return;
  $('#modalAcoes .btn:last-child').disabled = true;
  try {
    const r = await apiPost(`/api/nota/saida/${id}/cce?empresa=${empresaAtual}`, {correcao:texto});
    $('#modalCorpo').innerHTML = `<div class="aviso-leitura" style="background:var(--verde-claro);border-color:#bbf7d0;color:var(--verde)"><b>CC-e autorizada.</b><br>Sequ\u00eancia: ${esc(r.seq)}<br>Protocolo: <span class="mono">${esc(r.protocolo||'')}</span><br>${esc(r.motivo||'')}</div>`;
    $('#modalAcoes').innerHTML = `${r.xml_url?`<a class="btn btn-claro" style="text-decoration:none" href="${r.xml_url}" download>Baixar XML da CC-e</a>`:''}${r.pdf_url?`<a class="btn btn-claro" style="text-decoration:none" href="${r.pdf_url}" download>Baixar PDF da CC-e</a>`:''}<button class="btn" onclick="abrirNota('saida',${id})">Voltar para a nota</button>`;
  } catch(e){
    $('#cceErro').textContent = e.message;
    $('#cceErro').style.display='block';
    $('#modalAcoes .btn:last-child').disabled = false;
  }
}

function devVolumesRascunho(r={}){
  const volumes=r.volumes||{},transporte=r.transp||{};
  return Object.fromEntries(['qvol','especie','peso_l','peso_b','marca','numero'].map(key=>[key,volumes[key]??transporte[key]??(key==='especie'?'CAIXA':'')]));
}
function devVolumesDaTela(){
  const volumes={...(dev.volumes||{})};
  for(const [id,key]of Object.entries({devQvol:'qvol',devEsp:'especie',devPesoL:'peso_l',devPesoB:'peso_b',impMarca:'marca'})){
    const campo=$('#'+id);if(campo)volumes[key]=campo.value;
  }
  return volumes;
}
async function continuarRascunho(id){
  fecharModal();
  document.querySelectorAll('.menu a').forEach(x=>x.classList.remove('ativo'));
  const link = document.querySelector('.menu a[data-pagina=rascunhos]');
  if(link) link.classList.add('ativo');
  $('#pagina').innerHTML = `<div class="topo"><div><h1>Continuar rascunho</h1><p>Carregando dados da NF-e pausada...</p></div></div><div class="painel"><div class="vazio">Carregando...</div></div>`;
  let r;
  try { r = await api(`/api/rascunho/${id}`); }
  catch(e){ $('#pagina').innerHTML = `<div class="topo"><div><h1>Continuar rascunho</h1></div></div><div class="aviso-leitura">${esc(e.message)}</div>`; return; }
  if(['AUTORIZADO','CANCELADO'].includes(r.status)){
    await window.olvMostrarNFeEmitida(id);
    return;
  }
  const ns = devNumeroSerieRascunho(r.numero);
  dev = {
    passo: 3, rascunho_id: id, romaneio_id: r.romaneio_id || null, rascunho_numero: r.numero,
    nnf: r.nnf || ns.nnf, serie: r.serie || ns.serie,
    rascunhoDados: r, cliente: {cnpj:r.cnpj, nome:r.cliente},
    multi: {dest:r.dest, notas:[{numero:r.numero, data:r.data_emissao, itens:r.itens}]},
    porNota: {[r.numero]:'rascunho'}, itens: [], rascunhoItensPorId: {},volumes:devVolumesRascunho(r)
  };
  r.itens.forEach(i=>dev.rascunhoItensPorId[i.id]=i);
  devPassoRascunhoItens();
}
function devNumeroSerieRascunho(numero){
  const m = (numero||'').toString().match(/^\s*(\d+)(?:\/(\d+))?/);
  return {nnf: m ? Number(m[1]) : null, serie: m ? Number(m[2]||1) : 1};
}
function devRecalculaRascunhoTela(){
  let total = 0;
  document.querySelectorAll('#devRascItens tbody tr').forEach(tr=>{
    const qtd = Number(tr.querySelector('.dev-rasc-qtd').value || 0);
    const unit = Number(tr.querySelector('.dev-rasc-unit').value || 0);
    const linha = qtd * unit;
    total += linha;
    tr.querySelector('.dev-rasc-total').textContent = fmtMoeda(linha);
  });
  const el = $('#devRascTotal');
  if(el) el.textContent = fmtMoeda(total);
}
function devItensRascunhoDaTela(){
  return [...document.querySelectorAll('#devRascItens tbody tr')].map(tr=>{
    const id = Number(tr.dataset.id);
    const base = dev.rascunhoItensPorId[id] || {};
    return {
      id: base.id_origem || id,
      rascunho_item_id: id,
      numnfe_entrada: base.numnfe_entrada || null,
      codigo: base.codigo, descricao: tr.querySelector('.dev-rasc-desc').value,
      unidade: base.unidade, ncm: base.ncm, origem: base.origem,
      quantidade: Number(tr.querySelector('.dev-rasc-qtd').value || 0),
      vlr_unit: Number(tr.querySelector('.dev-rasc-unit').value || 0),
    };
  });
}
function devPassoRascunhoItens(){
  dev.volumes=devVolumesDaTela();
  const r = dev.rascunhoDados;
  const item = i => `<tr data-id="${i.id}" style="cursor:default">
    <td class="mono" data-label="Código">${esc(i.codigo)}</td>
    <td data-label="Descrição"><textarea class="dev-rasc-desc" rows="2" aria-label="Descrição do item ${esc(i.codigo)}" style="width:100%;min-width:240px">${esc(i.descricao)}</textarea></td>
    <td data-label="NCM">${esc(i.ncm||'')}</td>
    <td class="dir" data-label="Quantidade"><input class="dev-rasc-qtd" aria-label="Quantidade do item ${esc(i.codigo)}" type="number" min="0.0001" step="0.0001" value="${numInput(i.quantidade)}" oninput="devRecalculaRascunhoTela()" style="min-width:90px;text-align:right"></td>
    <td class="dir" data-label="Valor unitário"><input class="dev-rasc-unit" aria-label="Valor unitário do item ${esc(i.codigo)}" type="number" min="0" step="0.01" value="${numInput(i.vlr_unit)}" oninput="devRecalculaRascunhoTela()" style="min-width:110px;text-align:right"></td>
    <td class="dir dev-rasc-total" data-label="Total">${fmtMoeda(i.vlr_total)}</td>
  </tr>`;
  $('#pagina').innerHTML = `
    <div class="topo"><div><h1>Continuar rascunho ${esc(r.numero)}</h1><p>Revise os itens antes de seguir para natureza, transporte e transmissão</p></div></div>
    <div id="devPassos"><div class="painel"><h2>Passo 3 de 5 — Itens do rascunho <span style="font-weight:400;color:var(--cinza-400)">${esc(r.cliente)}</span></h2>
      <div class="modal-corpo">
        <div class="secao"><h4>Itens (${r.itens.length})</h4>
          <table id="devRascItens" class="fiscal-itens"><thead><tr><th>Código</th><th>Descrição</th><th>NCM</th><th class="dir">Qtde</th><th class="dir">V. unit</th><th class="dir">Total</th></tr></thead>
          <tbody>${r.itens.map(item).join('')}</tbody></table>
        </div>
        <div class="secao"><h4>Total</h4><div class="num" id="devRascTotal">${fmtMoeda(r.valor_total)}</div></div>
      </div>
      <div class="acoes"><button class="btn btn-claro" onclick="pgRascunhos()"><- Voltar aos rascunhos</button>
        <button class="btn" onclick="devPassoRascunhoConfig()">Continuar →</button></div></div></div>`;
  devRecalculaRascunhoTela();
}
async function devPassoRascunhoConfig(){
  dev.itens = devItensRascunhoDaTela();
  if(!dev.itens.length || dev.itens.some(i=>!i.descricao.trim() || i.quantidade<=0 || i.vlr_unit<0)){
    alert('Confira os itens: descrição, quantidade e valor precisam estar válidos.'); return;
  }
  let [nats, transps] = await Promise.all([api('/api/naturezas'), api('/api/devolucao/transportadoras?cnpj='+encodeURIComponent((dev.multi&&dev.multi.dest?dev.multi.dest.cnpj:((dev.cliente||{}).cnpj||''))))]);
  nats = nats.filter(n=>/retorno|devolu|remessa/i.test(n.natureza) && /^[56]/.test(n.cfop||''));
  const r = dev.rascunhoDados;
  const ufDest = (dev.multi.dest.uf||'').toUpperCase();
  const sugerida = nats.find(n=>String(n.cfop||'')===String(r.cfop||'')) || null;
  if(!nats.length){ alert('Não há natureza compatível cadastrada para esta emissão.'); return; }
  const textoAuto = r.obs || '';
  $('#devPassos').innerHTML = `
    <div class="painel"><h2>Passo 4 de 5 — Natureza, transporte e observações</h2>
      <div class="modal-corpo">
        <div class="secao"><h4>Operação fiscal</h4>
          <div class="info-grid" style="gap:12px">
            <div class="campo"><label>Natureza da operação (define o CFOP) *</label>
              <select id="devNat"><option value="" disabled ${sugerida?'':'selected'}>Selecione a natureza da operação</option>${nats.map(n=>`<option value="${n.id}" data-cfop="${esc(n.cfop)}" data-nat="${esc(n.natureza)}" ${sugerida&&n.id===sugerida.id?'selected':''}>${esc(n.natureza)} - CFOP ${esc(n.cfop)}</option>`).join('')}</select></div>
            <div class="info-item"><div class="k">Destinatário (${esc(ufDest)})</div><div class="v">${esc(dev.multi.dest.nome)}</div></div>
          </div></div>
        ${devBlocoReferencias()}<div class="secao"><h4>Transportadora</h4>
          <div class="info-grid" style="gap:12px">
            <div class="campo"><label>Transportadora</label>
              <select id="devTransp"><option value="">- Nenhuma -</option>${transps.map((t,ix)=>`<option value="${ix}">${esc(t.nome)}</option>`).join('')}</select></div>
            <div class="campo"><label>Modalidade do frete</label>
              <select id="devFrete"><option value="0">0 — Por conta do emitente</option><option value="1">1 — Por conta do destinatário</option><option value="2">2 — Terceiros</option><option value="9">9 — Sem frete</option></select></div>
            <div class="campo"><label>Qtd. volumes</label><input id="devQvol" type="number" min="0" style="min-width:80px"></div>
            <div class="campo"><label>Especie</label><input id="devEsp" value="CAIXA"></div>
            <div class="campo"><label>Peso liquido (kg)</label><input id="devPesoL" placeholder="0,00"></div>
            <div class="campo"><label>Peso bruto (kg)</label><input id="devPesoB" placeholder="0,00"></div>
          </div></div>
        <div class="secao"><h4>Informações complementares (saem impressas na nota)</h4>
          <div style="display:flex;gap:8px">
            <input id="devInfcpl" style="flex:1" value="${esc(textoAuto)}">
            <button class="btn btn-claro" onclick="devMsgAuto()" title="Insere o texto legal da suspensão do ICMS">+ Texto da suspensão ICMS</button>
          </div></div>
      </div>
      <div class="acoes"><button class="btn btn-claro" onclick="devPassoRascunhoItens()"><- Voltar</button>
        <button class="btn btn-claro" onclick="devPasso4('salvar')">Salvar rascunho</button>
        <button class="btn btn-claro" onclick="devPasso4('rascunho')">Baixar Rascunho</button><button class="btn btn-claro" onclick="devPasso4('onedrive')">Enviar para o OneDrive</button>
        <button class="btn" onclick="devPasso4()">Próximo</button></div></div>`;
  dev.transps = transps;
  const tr = r.transp || {},volumes=dev.volumes||devVolumesRascunho(r);
  $('#devFrete').value = (tr.modfrete ?? '9').toString();
  $('#devQvol').value = volumes.qvol ?? '';
  $('#devEsp').value = volumes.especie ?? 'CAIXA';
  $('#devPesoL').value = volumes.peso_l ?? '';
  $('#devPesoB').value = volumes.peso_b ?? '';
  const trIx = transps.findIndex(t => (t.nome||'').toLowerCase() === (tr.nome||'').toLowerCase());
  if(trIx >= 0) $('#devTransp').value = String(trIx);
}


async function excluirNotaEntrada(id, numero){
  if(!confirm(`EXCLUIR a nota de entrada ${numero}?\n\nApaga a nota e seus itens do banco (dos dois sistemas) e o histórico de saldo de devolução dela. Esta ação não tem desfazer.`)) return;
  if(!confirm('Confirma mesmo a exclusão definitiva?')) return;
  try {
    await apiPost('/api/notas-entrada/excluir?empresa='+empresaAtual, {id});
    fecharModal();
    const ativa = document.querySelector('.menu a.ativo');
    paginas[ativa ? ativa.dataset.pagina : 'dashboard']();
  } catch(e){ alert('Erro: '+e.message); }
}
let modalDescartarAlteracoes=null;
function fecharModal(forcar=false){
  if(!forcar&&typeof modalDescartarAlteracoes==='function'&&!modalDescartarAlteracoes())return false;
  modalDescartarAlteracoes=null;
  $('#modalFundo').classList.remove('aberto');
  return true;
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')fecharModal()});

/* ---------- Cadastros unificados ---------- */
const CAD_TIPOS = ['cliente','fornecedor','transportadora'];
const CAD_TIPO_ROTULO = {cliente:'Cliente',fornecedor:'Fornecedor',transportadora:'Transportadora'};
const CAD_PAGINA_TIPO = {cliente:'cad-clientes',fornecedor:'cad-fornecedores',transportadora:'cad-transportadoras'};
let cadUnif = {dados:null, selecionados:new Set(), visualizacao:'lista', acaoLote:'', tipoInicial:'', filtrosAbertos:false, pagina:1, tamanhoPagina:25};
let cadFiltroEntrada = '';
let cadDetalhe = null;
let cadFormRetorno = null;

function cadAbrirListaComFiltro(acao='total'){
  cadFiltroEntrada=acao;
  irPara('cadastros');
}
function cadAplicarFiltroCartaoNaTela(acao){
  if(!['total','multiplos','sem_categoria','sem_grupo'].includes(acao))return;
  ['cadBusca','cadCategoriaFiltro','cadGrupoFiltro','cadLocalFiltro','cadClassificacaoFiltro'].forEach(id=>{const el=$('#'+id);if(el)el.value='';});
  const divergencias=$('#cadDivergencias'),multiplos=$('#cadMultiplos');
  if(divergencias)divergencias.checked=false;
  if(multiplos)multiplos.checked=false;
  document.querySelectorAll('.cad-filtro-tipo').forEach(x=>x.checked=false);
  if(acao==='multiplos'&&multiplos)multiplos.checked=true;
  if(acao==='sem_categoria')$('#cadCategoriaFiltro').value='__sem__';
  if(acao==='sem_grupo')$('#cadGrupoFiltro').value='__sem__';
}
function pgCadastrosUnificados(tipoInicial=''){
  const filtroEntrada=tipoInicial?'':cadFiltroEntrada;
  cadFiltroEntrada='';
  cadUnif={dados:null,selecionados:new Set(),visualizacao:cadUnif.visualizacao||'lista',acaoLote:'',tipoInicial,filtrosAbertos:false,pagina:1,tamanhoPagina:25};
  const admin=!!(window.SESSAO&&SESSAO.admin),podeCadastrar=admin||!!(SESSAO.permissoes&&SESSAO.permissoes.cadastros),titulo=tipoInicial?CAD_TIPO_ROTULO[tipoInicial]:'Todos os cadastros';
  const subtitulo=tipoInicial?`Cadastros classificados como ${titulo}`:'Clientes, fornecedores e transportadoras em uma única consulta';
  const filtrosTipos=tipoInicial?'':`<div class="campo"><label>Tipos</label><div class="cad-filtros-tipos">${CAD_TIPOS.map(t=>`<label><input class="cad-filtro-tipo" type="checkbox" value="${t}"> ${CAD_TIPO_ROTULO[t]}</label>`).join('')}</div></div><div class="campo"><label for="cadModoTipos">Combinação</label><select id="cadModoTipos"><option value="qualquer">Qualquer tipo</option><option value="todos">Todos os tipos marcados</option></select></div>`;
  let botoesCadastro='';
  if(podeCadastrar){
    if(tipoInicial==='cliente')botoesCadastro='<button class="btn" onclick="abrirFormCadastro(\'clientes\',null)">+ Novo cliente</button>';
    else if(tipoInicial==='transportadora')botoesCadastro='<button class="btn" onclick="abrirFormCadastro(\'transportadoras\',null)">+ Nova transportadora</button>';
    else if(tipoInicial==='fornecedor')botoesCadastro='<button class="btn" onclick="abrirFormFornecedor(null,{})">+ Novo fornecedor</button>';
    else botoesCadastro='<button class="btn btn-claro" onclick="abrirFormCadastro(\'clientes\',null)">+ Novo cliente</button><button class="btn btn-claro" onclick="abrirFormFornecedor(null,{})">+ Novo fornecedor</button><button class="btn" onclick="abrirFormCadastro(\'transportadoras\',null)">+ Nova transportadora</button>';
  }
  $('#pagina').innerHTML=`
    <div class="topo"><div><h1>${esc(titulo)}</h1><p>${esc(subtitulo)}</p></div><div class="topo-acoes">${admin?'<button class="btn btn-claro" onclick="abrirSugestoesCadastros()">Revisar sugestões</button>':''}${botoesCadastro}</div></div>
    <div class="cad-busca-principal"><div class="campo"><label for="cadBusca">Buscar em ${esc(titulo.toLowerCase())}</label><input type="search" id="cadBusca" placeholder="Razão social, CNPJ, IE, cidade, tipo, categoria ou grupo"></div><button class="btn" onclick="carregarCadastrosUnificados({reiniciarPagina:true})">Buscar</button><button class="btn btn-claro" id="cadMaisFiltros" aria-expanded="false" aria-controls="cadFiltrosAvancados" onclick="cadAlternarFiltros()">Mais filtros</button></div>
    <div class="filtros cad-filtros-avancados" id="cadFiltrosAvancados" hidden>
      <div class="controle-segmentado" role="tablist" aria-label="Visualização dos cadastros">${[['lista','Lista alfabética'],['tipo','Por tipo'],['categoria','Por categoria'],['grupo','Por grupo empresarial']].map(([v,r])=>`<button role="tab" aria-selected="${cadUnif.visualizacao===v}" class="${cadUnif.visualizacao===v?'ativo':''}" onclick="cadMudarVisualizacao('${v}',this)">${r}</button>`).join('')}</div>
      ${filtrosTipos}
      <div class="campo"><label for="cadCategoriaFiltro">Categoria</label><select id="cadCategoriaFiltro"><option value="">Todas</option><option value="__sem__">Sem categoria</option></select></div>
      <div class="campo"><label for="cadGrupoFiltro">Grupo</label><select id="cadGrupoFiltro"><option value="">Todos</option><option value="__sem__">Sem grupo</option></select></div>
      <div class="campo"><label for="cadLocalFiltro">Cidade/UF</label><input id="cadLocalFiltro" placeholder="Cidade ou UF"></div>
      <div class="campo"><label for="cadClassificacaoFiltro">Classificação</label><select id="cadClassificacaoFiltro"><option value="">Todas</option><option value="automatica">Automática</option><option value="manual">Com alteração manual</option></select></div>
      <div class="campo"><label for="cadOrdenar">Ordenar</label><select id="cadOrdenar"><option value="alfabetica">Alfabética</option><option value="cnpj">CNPJ</option><option value="tipo">Tipo</option><option value="categoria">Categoria</option><option value="grupo">Grupo</option><option value="cidade">Cidade/UF</option></select></div>
      <label class="cad-filtro-check"><input id="cadMultiplos" type="checkbox"> Múltiplos tipos</label><label class="cad-filtro-check"><input id="cadDivergencias" type="checkbox"> Somente divergências</label><button class="btn" onclick="carregarCadastrosUnificados({reiniciarPagina:true})">Aplicar filtros</button>
    </div>
    <div id="cadAviso"></div><div id="cadResumo" class="cad-resumo" aria-live="polite"></div>
    <div id="cadLote" class="cad-acoes-lote" hidden><span id="cadQtdSelecionados" class="contador">0 selecionados</span><button class="btn-link" onclick="cadSelecionarVisiveis()">Selecionar todos os visíveis</button><button class="btn-link" onclick="cadSelecionarResultados()">Selecionar todos os resultados</button><button class="btn-link" onclick="cadLimparSelecao()">Limpar seleção</button>${admin?`<div class="campo"><label for="cadAcaoLote">Ação em lote</label><select id="cadAcaoLote"><option value="">Selecione</option><option value="cat_add">Adicionar à categoria</option><option value="cat_remove">Remover da categoria</option><option value="cat_create">Criar categoria e aplicar</option><option value="type_add">Marcar tipo</option><option value="type_remove">Remover tipo</option><option value="type_restore">Restaurar tipo automático</option><option value="group_set">Definir grupo empresarial</option><option value="group_remove">Remover do grupo</option></select></div><button class="btn" onclick="abrirLoteCadastros()">Continuar</button>`:''}</div>
    <div class="painel"><div id="cadTabela" class="vazio">Carregando</div></div>`;
  $('#cadBusca').addEventListener('keydown',e=>{if(e.key==='Enter')carregarCadastrosUnificados({reiniciarPagina:true})});
  document.querySelectorAll('.cad-filtro-tipo').forEach(x=>x.addEventListener('change',()=>carregarCadastrosUnificados({reiniciarPagina:true})));
  ['cadModoTipos','cadCategoriaFiltro','cadGrupoFiltro','cadClassificacaoFiltro','cadDivergencias','cadMultiplos'].forEach(id=>{const el=$('#'+id);if(el)el.addEventListener('change',()=>carregarCadastrosUnificados({reiniciarPagina:true}));});
  const ordenar=$('#cadOrdenar');if(ordenar)ordenar.addEventListener('change',()=>carregarCadastrosUnificados());
  cadAplicarFiltroCartaoNaTela(filtroEntrada);
  carregarCadastrosUnificados();
}
function cadAlternarFiltros(){const p=$('#cadFiltrosAvancados'),b=$('#cadMaisFiltros');cadUnif.filtrosAbertos=p.hidden;p.hidden=!cadUnif.filtrosAbertos;b.setAttribute('aria-expanded',String(cadUnif.filtrosAbertos));b.textContent=cadUnif.filtrosAbertos?'Menos filtros':'Mais filtros';}
function cadMudarVisualizacao(v,b){cadUnif.visualizacao=v;document.querySelectorAll('.controle-segmentado [role=tab]').forEach(x=>{x.classList.toggle('ativo',x===b);x.setAttribute('aria-selected',String(x===b));});renderCadastrosUnificados();}
function cadFiltroAtual(){const categoria=$('#cadCategoriaFiltro').value,grupo=$('#cadGrupoFiltro').value;return {q:$('#cadBusca').value||'',tipos:cadUnif.tipoInicial?[cadUnif.tipoInicial]:[...document.querySelectorAll('.cad-filtro-tipo:checked')].map(x=>x.value),modulo:cadUnif.tipoInicial,modo_tipos:cadUnif.tipoInicial?'todos':($('#cadModoTipos')?$('#cadModoTipos').value:'qualquer'),categoria_id:categoria==='__sem__'?'':categoria,sem_categoria:categoria==='__sem__',grupo_id:grupo==='__sem__'?'':grupo,sem_grupo:grupo==='__sem__',local:$('#cadLocalFiltro').value||'',classificacao:$('#cadClassificacaoFiltro').value,divergencias:$('#cadDivergencias').checked,multiplos_tipos:$('#cadMultiplos').checked,ordenar:$('#cadOrdenar').value};}
function cadParametros(f){const p=new URLSearchParams();if(f.q)p.set('q',f.q);if(f.modulo)p.set('modulo',f.modulo);if(f.tipos.length)p.set('tipos',f.tipos.join(','));p.set('modo_tipos',f.modo_tipos);if(f.categoria_id)p.set('categoria_id',f.categoria_id);if(f.sem_categoria)p.set('sem_categoria','1');if(f.grupo_id)p.set('grupo_id',f.grupo_id);if(f.sem_grupo)p.set('sem_grupo','1');if(f.local)p.set('local',f.local);if(f.classificacao)p.set('classificacao',f.classificacao);if(f.divergencias)p.set('divergencias','1');if(f.multiplos_tipos)p.set('multiplos_tipos','1');p.set('ordenar',f.ordenar);return p;}
async function carregarCadastrosUnificados(opcoes={}){
  const area=$('#cadTabela');if(!area)return;
  if(opcoes.reiniciarPagina)cadUnif.pagina=1;
  const rolagem=window.scrollY;
  area.innerHTML='<div class="vazio">Carregando</div>';
  try{
    const d=await api('/api/cadastros?'+cadParametros(cadFiltroAtual()));
    cadUnif.dados=d;
    const atuais=new Set((d.cadastros||[]).map(c=>c.chave));
    cadUnif.selecionados=new Set([...cadUnif.selecionados].filter(c=>atuais.has(c)));
    cadAtualizarCatalogos(d);
    cadRenderResumo(cadUnif.tipoInicial?(d.resumo_filtrado||{}):(d.resumo||{}));
    $('#cadAviso').innerHTML=d.aviso?`<div class="aviso-leitura">${esc(d.aviso)}</div>`:'';
    renderCadastrosUnificados();
    cadAtualizarLote();
    if(opcoes.preservarRolagem)requestAnimationFrame(()=>window.scrollTo(0,rolagem));
  }catch(e){area.innerHTML=`<div class="vazio">${esc(e.message)}</div>`;}
}function cadAtualizarCatalogos(d){const cat=$('#cadCategoriaFiltro'),grp=$('#cadGrupoFiltro'),cv=cat.value,gv=grp.value;cat.innerHTML='<option value="">Todas</option><option value="__sem__">Sem categoria</option>'+d.categorias.map(c=>`<option value="${esc(c.id)}">${esc(c.nome)}${c.ativo?'':' (inativa)'}</option>`).join('');grp.innerHTML='<option value="">Todos</option><option value="__sem__">Sem grupo</option>'+d.grupos.map(g=>`<option value="${esc(g.id)}">${esc(g.nome)}${g.ativo?'':' (inativo)'}</option>`).join('');if([...cat.options].some(o=>o.value===cv))cat.value=cv;if([...grp.options].some(o=>o.value===gv))grp.value=gv;}
function cadRenderResumo(r){
  const itens=cadUnif.tipoInicial
    ?[['total',CAD_TIPO_ROTULO[cadUnif.tipoInicial],cadUnif.tipoInicial],['multiplos_tipos','Com múltiplos tipos','multiplos'],['sem_categoria','Sem categoria','sem_categoria'],['sem_grupo','Sem grupo','sem_grupo']]
    :[['total','Cadastros únicos','total'],['clientes','Clientes','cliente'],['fornecedores','Fornecedores','fornecedor'],['transportadoras','Transportadoras','transportadora'],['multiplos_tipos','Múltiplos tipos','multiplos'],['sem_categoria','Sem categoria','sem_categoria'],['sem_grupo','Sem grupo','sem_grupo'],['categorias_ativas','Categorias ativas','categorias'],['grupos_ativos','Grupos ativos','grupos']];
  const area=$('#cadResumo');
  area.innerHTML=itens.map(([k,t,a])=>`<button type="button" class="cad-resumo-card" data-cad-acao="${a}" aria-label="${esc(t)}: ${Number(r[k]||0).toLocaleString('pt-BR')}"><strong>${Number(r[k]||0).toLocaleString('pt-BR')}</strong><span>${esc(t)}</span></button>`).join('');
  area.querySelectorAll('[data-cad-acao]').forEach(b=>b.addEventListener('click',()=>cadAplicarCartao(b.dataset.cadAcao)));
}
function cadAplicarCartao(a){
  if(CAD_PAGINA_TIPO[a]){irPara(CAD_PAGINA_TIPO[a]);return;}
  if(a==='categorias'){irPara('cad-categorias');return;}
  if(a==='grupos'){irPara('cad-grupos');return;}
  if(cadUnif.tipoInicial){cadAbrirListaComFiltro(a);return;}
  cadAplicarFiltroCartaoNaTela(a);
  cadUnif.pagina=1;
  carregarCadastrosUnificados();
}function cadTiposHtml(c){return `<div class="cad-etiquetas">${c.tipos.map(t=>`<span class="cad-tipo ${t}">${CAD_TIPO_ROTULO[t]}</span>`).join('')||'<span class="cad-sem-valor">Sem tipo efetivo</span>'}</div>`;}
function cadCategoriasHtml(c){return `<div class="cad-etiquetas">${c.categorias.map(x=>`<span class="cad-etiqueta" style="border-left-color:${esc(x.cor||'#8A99A8')}">${esc(x.nome)}${x.ativo?'':' · inativa'}</span>`).join('')||'<span class="cad-sem-valor">Sem categoria</span>'}</div>`;}
function cadGrupoHtml(c){return c.grupo?`<span class="cad-etiqueta">${esc(c.grupo.nome)}${c.grupo.ativo?'':' · inativo'}</span>`:'<span class="cad-sem-valor">Sem grupo</span>';}
function cadLinha(c){
  const marcado=cadUnif.selecionados.has(c.chave),nome=esc(c.razao||c.nome);
  return `<tr tabindex="0" role="button" aria-label="Abrir cadastro de ${nome}" onclick="abrirDetalheCadastro('${c.chave}')" onkeydown="if(event.target===this&&(event.key==='Enter'||event.key===' ')){event.preventDefault();abrirDetalheCadastro('${c.chave}')}"><td onclick="event.stopPropagation()"><input class="cad-checkbox cad-check" type="checkbox" aria-label="Selecionar ${esc(c.razao||c.nome)}" data-chave="${c.chave}" ${marcado?'checked':''} onchange="cadAlternarSelecao('${c.chave}',this.checked)"></td><td class="cad-identificacao"><b>${nome}</b>${c.nome&&c.nome!==c.razao?`<br><small>${esc(c.nome)}</small>`:''}</td><td class="mono">${esc(c.cnpj||'Sem CNPJ válido')}</td><td class="mono">${esc(c.ie)}</td><td>${esc(c.cidade||'')}${c.uf?' / '+esc(c.uf):''}</td><td>${cadTiposHtml(c)}</td><td>${cadCategoriasHtml(c)}</td><td>${cadGrupoHtml(c)}</td><td>${esc(c.origem_classificacao)}</td><td>${c.divergencia?'<span class="cad-aviso" aria-label="Divergência entre fontes">!</span>':''}</td></tr>`;
}
function cadTabela(l){
  if(!l.length)return '<div class="vazio">Nenhum cadastro encontrado.</div>';
  return `<div class="tabela-rolagem"><table class="cad-tabela"><thead><tr><th><span class="sr-only">Selecionar</span></th><th>Razão social / Nome</th><th>CNPJ</th><th>IE</th><th>Cidade/UF</th><th>Tipos</th><th>Categorias</th><th>Grupo</th><th>Classificação</th><th><span class="sr-only">Avisos</span></th></tr></thead><tbody>${l.map(cadLinha).join('')}</tbody></table></div>`;
}
function cadCalcularPaginacao(total,pagina,tamanho){
  const limite=[25,50,100].includes(Number(tamanho))?Number(tamanho):25;
  const paginas=Math.max(1,Math.ceil(total/limite));
  const atual=Math.min(Math.max(1,Number(pagina)||1),paginas);
  const inicio=total?(atual-1)*limite:0;
  const fim=Math.min(inicio+limite,total);
  return {tamanho:limite,pagina:atual,paginas,inicio,fim};
}
function cadRegistrosPagina(){
  const todos=(cadUnif.dados&&cadUnif.dados.cadastros)||[];
  const info=cadCalcularPaginacao(todos.length,cadUnif.pagina,cadUnif.tamanhoPagina);
  cadUnif.pagina=info.pagina;
  cadUnif.tamanhoPagina=info.tamanho;
  return {todos,info,registros:todos.slice(info.inicio,info.fim)};
}
function cadPaginacaoHtml(total){
  const i=cadCalcularPaginacao(total,cadUnif.pagina,cadUnif.tamanhoPagina),primeiro=total?i.inicio+1:0;
  return `<nav class="cad-paginacao" aria-label="Paginação dos cadastros"><div class="cad-paginacao-info"><span>${primeiro}–${i.fim} de ${total} cadastros</span><label for="cadTamanhoPagina">Por página</label><select id="cadTamanhoPagina" onchange="cadAlterarTamanhoPagina(this.value)">${[25,50,100].map(n=>`<option value="${n}" ${i.tamanho===n?'selected':''}>${n}</option>`).join('')}</select></div><div class="cad-paginacao-acoes"><button type="button" class="btn btn-claro" onclick="cadIrPagina(1)" ${i.pagina===1?'disabled':''}>Primeira</button><button type="button" class="btn btn-claro" onclick="cadIrPagina(${i.pagina-1})" ${i.pagina===1?'disabled':''}>Anterior</button><span class="cad-paginacao-pagina">Página ${i.pagina} de ${i.paginas}</span><button type="button" class="btn btn-claro" onclick="cadIrPagina(${i.pagina+1})" ${i.pagina===i.paginas?'disabled':''}>Próxima</button><button type="button" class="btn btn-claro" onclick="cadIrPagina(${i.paginas})" ${i.pagina===i.paginas?'disabled':''}>Última</button></div></nav>`;
}
function cadIrPagina(pagina){
  cadUnif.pagina=pagina;
  renderCadastrosUnificados();
  const lista=$('#cadTabela');if(lista)lista.scrollIntoView({block:'start'});
}
function cadAlterarTamanhoPagina(valor){
  const primeiro=(cadUnif.pagina-1)*cadUnif.tamanhoPagina;
  cadUnif.tamanhoPagina=Number(valor);
  cadUnif.pagina=Math.floor(primeiro/cadUnif.tamanhoPagina)+1;
  renderCadastrosUnificados();
}
function renderCadastrosUnificados(){
  const d=cadUnif.dados,a=$('#cadTabela');if(!d||!a)return;
  const pagina=cadRegistrosPagina(),l=pagina.registros,paginacao=cadPaginacaoHtml(pagina.todos.length);
  if(cadUnif.visualizacao==='lista'){a.innerHTML=cadTabela(l)+paginacao;return;}
  const secoes=[];
  if(cadUnif.visualizacao==='tipo')CAD_TIPOS.forEach(tipo=>secoes.push([CAD_TIPO_ROTULO[tipo],l.filter(c=>c.tipos.includes(tipo))]));
  if(cadUnif.visualizacao==='categoria'){d.categorias.forEach(x=>secoes.push([x.nome+(x.ativo?'':' (inativa)'),l.filter(c=>c.categorias.some(y=>y.id===x.id))]));secoes.push(['Sem categoria',l.filter(c=>!c.categorias.length)]);}
  if(cadUnif.visualizacao==='grupo'){d.grupos.forEach(x=>secoes.push([x.nome+(x.ativo?'':' (inativo)'),l.filter(c=>c.grupo&&c.grupo.id===x.id)]));secoes.push(['Sem grupo',l.filter(c=>!c.grupo||!c.grupo.ativo)]);}
  a.innerHTML=(secoes.filter(([,m])=>m.length).map(([n,m],i)=>cadSecao(n,m,i===0)).join('')||'<div class="vazio">Nenhum cadastro encontrado.</div>')+paginacao;
}function cadSecao(n,l,aberta){const id='cad_sec_'+Math.random().toString(36).slice(2);return `<section class="cad-grupo-secao"><button aria-expanded="${aberta}" aria-controls="${id}" onclick="cadAlternarSecao(this)"><span>${esc(n)}</span><span>${l.length} cadastro(s)</span></button><div class="cad-grupo-corpo" id="${id}" ${aberta?'':'hidden'}>${cadTabela(l)}</div></section>`;}
function cadAlternarSecao(b){const a=b.getAttribute('aria-expanded')==='true';b.setAttribute('aria-expanded',String(!a));document.getElementById(b.getAttribute('aria-controls')).hidden=a;}
function cadAlternarSelecao(k,m){m?cadUnif.selecionados.add(k):cadUnif.selecionados.delete(k);cadAtualizarLote();}
function cadSelecionarVisiveis(){cadRegistrosPagina().registros.forEach(c=>cadUnif.selecionados.add(c.chave));renderCadastrosUnificados();cadAtualizarLote();}
function cadSelecionarResultados(){(cadUnif.dados.cadastros||[]).forEach(c=>cadUnif.selecionados.add(c.chave));renderCadastrosUnificados();cadAtualizarLote();}
function cadLimparSelecao(){cadUnif.selecionados.clear();renderCadastrosUnificados();cadAtualizarLote();}
function cadAtualizarLote(){const n=cadUnif.selecionados.size,b=$('#cadLote');if(!b)return;b.hidden=n===0;$('#cadQtdSelecionados').textContent=`${n} selecionado(s)`;}

function cadReferenciasUnicas(c){const m=new Map();(c.referencias||[]).forEach(r=>{const k=r.origem+'|'+String(r.id??'');if(!m.has(k))m.set(k,r);});return [...m.values()];}
function cadInfo(r,v,m=false){return `<div class="info-item"><div class="k">${esc(r)}</div><div class="v ${m?'mono':''}">${esc(v||'Não informado')}</div></div>`;}
async function abrirDetalheCadastro(chave){try{const d=await api('/api/cadastros/'+encodeURIComponent(chave));cadDetalhe={chave,dados:d,edicao:null};modalDescartarAlteracoes=null;renderDetalheCadastro();$('#modalFundo').classList.add('aberto');}catch(e){alert('Erro ao abrir cadastro: '+e.message);}}
function renderDetalheCadastro(){
  const d=cadDetalhe.dados,c=d.cadastro,admin=!!SESSAO.admin,refs=cadReferenciasUnicas(c),editaveis=refs.filter(r=>r.origem==='cliente'||r.origem==='transportadora'||(r.origem==='fornecedor'&&r.manual));
  const fontes=refs.map((r,i)=>`<div class="cad-detalhe-fonte"><b>${esc(CAD_TIPO_ROTULO[r.origem]||r.origem)}</b><span>${esc(r.razao||r.nome)}</span><span>ID ${esc(r.id)}</span>${admin&&(r.origem==='cliente'||r.origem==='transportadora'||(r.origem==='fornecedor'&&r.manual))?`<button class="btn-link" onclick="abrirEdicaoFonteCadastro(${i})">Editar esta fonte</button>`:''}</div>`).join('');
  const tipos=c.tipos.map(t=>`<span class="cad-tipo ${t}">${CAD_TIPO_ROTULO[t]}</span>`).join('')||'<span class="cad-sem-valor">Sem tipo efetivo</span>',categorias=c.categorias.map(x=>`<span class="cad-etiqueta" style="border-left-color:${esc(x.cor||'#8A99A8')}">${esc(x.nome)}${x.ativo?'':' · inativa'}</span>`).join('')||'<span class="cad-sem-valor">Sem categoria</span>';
  const aviso=refs.some(r=>r.origem==='fornecedor'&&!r.manual)?'<div class="aviso-leitura">Este fornecedor foi identificado a partir de documentos fiscais de entrada. Os dados fiscais históricos não podem ser alterados nesta tela.</div>':'';
  $('#modalTitulo').textContent='Cadastro unificado';
  $('#modalCorpo').innerHTML=`${c.avisos.map(a=>`<div class="aviso-leitura">${esc(a)}</div>`).join('')}${aviso}<div class="secao"><h4>1. Dados cadastrais</h4><div class="info-grid">${cadInfo('Razão social',c.razao)}${cadInfo('Nome fantasia',c.nome)}${cadInfo('CNPJ',c.cnpj||'Sem CNPJ válido',true)}${cadInfo('Inscrição estadual',c.ie,true)}${cadInfo('Endereço',c.endereco)}${cadInfo('Número',c.numero)}${cadInfo('Complemento',c.complemento)}${cadInfo('Bairro',c.bairro)}${cadInfo('Cidade',c.cidade)}${cadInfo('UF',c.uf)}${cadInfo('CEP',c.cep)}${cadInfo('Telefone',c.fone)}${cadInfo('E-mail',c.email)}</div></div><div class="secao"><h4>2. Classificação</h4><div class="cad-classificacao-leitura"><div><b>Tipos</b><div class="cad-etiquetas">${tipos}</div></div><div><b>Categorias</b><div class="cad-etiquetas">${categorias}</div></div><div><b>Grupo empresarial</b><div>${cadGrupoHtml(c)}</div></div></div><div class="cad-meta-classificacao">Origem da classificação: ${esc(c.origem_classificacao)} · ${esc(c.classificacao.alterado_em||'sem alteração manual')} · ${esc(c.classificacao.usuario||'sem usuário')}</div></div><div class="secao"><h4>3. Fontes de origem</h4>${fontes||'<div class="vazio">Nenhuma fonte identificada.</div>'}</div>`;
  const botoesExcluir=admin?editaveis.map(r=>{
    const nomeFonte=r.razao||r.nome||c.razao||c.nome||'cadastro';

    if(r.origem==='fornecedor'&&r.manual){
      return `<button class="btn" style="background:var(--vermelho)" onclick='excluirFornecedorManual(${fornecedorManualId(r.id)},${esc(JSON.stringify(nomeFonte))})'>Excluir fornecedor</button>`;
    }

    const tipo=r.origem==='cliente'?'clientes':'transportadoras';
    const rotulo=r.origem==='cliente'?'Excluir cliente':'Excluir transportadora';

    return `<button class="btn" style="background:var(--vermelho)" onclick='excluirFonteCadastroUnificado(${JSON.stringify(tipo)},${Number(r.id)},${esc(JSON.stringify(nomeFonte))})'>${rotulo}</button>`;
  }).join(''):'';
  $('#modalAcoes').innerHTML=`${botoesExcluir?`<div style="margin-right:auto;display:flex;gap:8px;flex-wrap:wrap">${botoesExcluir}</div>`:''}<button class="btn btn-claro" onclick="fecharModal()">Fechar</button>${admin&&editaveis.length?'<button class="btn btn-claro" onclick="abrirEscolhaFonteCadastro()">Editar cadastro</button>':''}${admin?'<button class="btn" onclick="editarClassificacaoCadastro()">Editar classificação</button>':''}`;
}
async function excluirFonteCadastroUnificado(tipo,id,nome){
  const rotulo=tipo==='clientes'?'o cliente':'a transportadora';
  if(!confirm(`EXCLUIR ${rotulo} "${nome}"?\n\nO cadastro será removido. Notas fiscais já emitidas não serão apagadas.`))return;
  if(!confirm('Confirma a exclusão definitiva deste cadastro?'))return;
  try{
    const url=(tipo==='clientes'?'/api/clientes/excluir':'/api/transportadoras/excluir')+'?empresa='+encodeURIComponent(empresaAtual);
    await apiPost(url,{id});
    fecharModal(true);
    cadDetalhe=null;
    await carregarCadastrosUnificados({preservarRolagem:true});
    alert('Cadastro excluído com sucesso.');
  }catch(e){
    alert('Erro ao excluir cadastro: '+e.message);
  }
}
function abrirEscolhaFonteCadastro(){const r=cadReferenciasUnicas(cadDetalhe.dados.cadastro).filter(x=>x.origem==='cliente'||x.origem==='transportadora');if(r.length===1){abrirEdicaoFonteCadastroPorReferencia(r[0]);return;}cadDetalhe.fontesEditaveis=r;$('#modalTitulo').textContent='Escolher registro de origem';$('#modalCorpo').innerHTML=`<div class="aviso-leitura">Este cadastro possui mais de uma fonte editável. Escolha exatamente qual registro original deseja alterar.</div><div class="cad-fontes-editaveis">${r.map((x,i)=>`<button class="cad-fonte-editavel" onclick="abrirEdicaoFonteCadastroEscolhida(${i})"><b>Editar registro de ${esc(CAD_TIPO_ROTULO[x.origem])}</b><span>${esc(x.razao||x.nome)} · ID ${esc(x.id)}</span></button>`).join('')}</div>`;$('#modalAcoes').innerHTML='<button class="btn btn-claro" onclick="renderDetalheCadastro()">Voltar</button><button class="btn btn-claro" onclick="fecharModal()">Fechar</button>';}
function abrirEdicaoFonteCadastro(i){abrirEdicaoFonteCadastroPorReferencia(cadReferenciasUnicas(cadDetalhe.dados.cadastro)[i]);}
function abrirEdicaoFonteCadastroEscolhida(i){abrirEdicaoFonteCadastroPorReferencia(cadDetalhe.fontesEditaveis[i]);}
function abrirEdicaoFonteCadastroPorReferencia(r){if(!r||!['cliente','transportadora'].includes(r.origem))return;cadFormRetorno={chave:cadDetalhe.chave,origem:r.origem,id:r.id};cadDados=[r];abrirFormCadastro(r.origem==='cliente'?'clientes':'transportadoras',0,cadFormRetorno);}
function editarClassificacaoCadastro(){const c=cadDetalhe.dados.cadastro;cadDetalhe.edicao={tipos:new Set(c.tipos),categorias:new Set(c.categorias.map(x=>x.id)),grupo:c.grupo?c.grupo.id:'',restaurar:false,sujo:false};renderEdicaoClassificacao();}
function renderEdicaoClassificacao(){
  const d=cadDetalhe.dados,c=d.cadastro,e=cadDetalhe.edicao;
  const tipos=CAD_TIPOS.map(t=>`<label class="cad-tipo-opcao"><input id="cadTipoEdit${t}" type="checkbox" ${e.tipos.has(t)?'checked':''} onchange="cadClassificacaoMudou()"> <span><b>${CAD_TIPO_ROTULO[t]}</b><small>${c.tipos_automaticos.includes(t)?'Detectado automaticamente':c.tipos_incluidos.includes(t)?'Adicionado manualmente':c.tipos_excluidos.includes(t)?'Removido manualmente':'Disponível para classificação'}</small></span></label>`).join('');
  const categorias=[...d.categorias].sort((a,b)=>Number(e.categorias.has(b.id))-Number(e.categorias.has(a.id))||a.nome.localeCompare(b.nome,'pt-BR')).map(x=>`<label class="cad-categoria-opcao" data-busca="${esc(x.nome.toLowerCase())}"><input type="checkbox" value="${x.id}" ${e.categorias.has(x.id)?'checked':''} ${!x.ativo&&!e.categorias.has(x.id)?'disabled':''} onchange="cadClassificacaoMudou()"> <span>${esc(x.nome)}${x.ativo?'':' (inativa)'}</span></label>`).join('');
  $('#modalTitulo').textContent='Editar classificação';
  $('#modalCorpo').innerHTML=`<div class="secao"><h4>Tipos</h4><div class="cad-tipos-edicao">${tipos}</div><button class="btn-link" onclick="restaurarTiposCadastro()">Restaurar classificação automática</button></div><div class="secao"><h4>Categorias</h4><div class="campo"><label for="cadBuscaCategoria">Buscar categoria</label><input type="search" id="cadBuscaCategoria" oninput="filtrarCategoriasCadastro()" placeholder="Digite o nome"></div><div class="cad-categorias-edicao">${categorias||'<div class="vazio">Nenhuma categoria criada.</div>'}</div></div><div class="secao"><h4>Grupo empresarial</h4><div class="campo"><select id="cadGrupoDetalhe" onchange="cadClassificacaoMudou()"><option value="">Sem grupo</option>${d.grupos.map(g=>`<option value="${g.id}" ${e.grupo===g.id?'selected':''} ${!g.ativo&&e.grupo!==g.id?'disabled':''}>${esc(g.nome)}${g.ativo?'':' (inativo)'}</option>`).join('')}</select></div></div><div class="login-erro" id="cadClassificacaoErro" style="display:none"></div>`;
  $('#modalAcoes').innerHTML='<button class="btn btn-claro" onclick="cancelarEdicaoClassificacao()">Cancelar alterações</button><button class="btn" id="cadSalvarClassificacao" onclick="salvarClassificacaoCadastro()">Salvar classificação</button>';
  modalDescartarAlteracoes=()=>!cadDetalhe.edicao.sujo||confirm('Existem alterações não salvas. Deseja descartá-las?');
}
function cadLerClassificacaoTela(){const e=cadDetalhe.edicao;e.tipos=new Set(CAD_TIPOS.filter(t=>$('#cadTipoEdit'+t).checked));e.categorias=new Set([...document.querySelectorAll('.cad-categoria-opcao input:checked')].map(x=>x.value));e.grupo=$('#cadGrupoDetalhe').value;}function cadClassificacaoMudou(){cadLerClassificacaoTela();cadDetalhe.edicao.restaurar=false;cadDetalhe.edicao.sujo=true;}
function restaurarTiposCadastro(){const e=cadDetalhe.edicao,c=cadDetalhe.dados.cadastro;e.tipos=new Set(c.tipos_automaticos);e.restaurar=true;e.sujo=true;CAD_TIPOS.forEach(t=>$('#cadTipoEdit'+t).checked=e.tipos.has(t));}
function filtrarCategoriasCadastro(){const q=($('#cadBuscaCategoria').value||'').trim().toLowerCase();document.querySelectorAll('.cad-categoria-opcao').forEach(x=>x.hidden=q&&!x.dataset.busca.includes(q));}
function cancelarEdicaoClassificacao(){modalDescartarAlteracoes=null;cadDetalhe.edicao=null;renderDetalheCadastro();}
async function salvarClassificacaoCadastro(){cadLerClassificacaoTela();const e=cadDetalhe.edicao,b=$('#cadSalvarClassificacao'),erro=$('#cadClassificacaoErro');b.disabled=true;erro.style.display='none';try{await apiMutacao('/api/cadastros/'+encodeURIComponent(cadDetalhe.chave)+'/classificacao?empresa='+encodeURIComponent(empresaAtual),'PUT',{tipos:[...e.tipos],categorias:[...e.categorias],grupo_id:e.grupo||null,restaurar_tipos:e.restaurar});modalDescartarAlteracoes=null;await carregarCadastrosUnificados({preservarRolagem:true});const chave=cadDetalhe.chave;await abrirDetalheCadastro(chave);$('#modalCorpo').insertAdjacentHTML('afterbegin','<div class="cad-sucesso">Classificação salva com sucesso.</div>');}catch(ex){erro.textContent=ex.message;erro.style.display='block';b.disabled=false;}}
function abrirLoteCadastros(){
  const acao=$('#cadAcaoLote').value;if(!acao){alert('Escolha uma ação em lote.');return;}if(!cadUnif.selecionados.size){alert('Selecione ao menos um cadastro.');return;}
  cadUnif.acaoLote=acao;const d=cadUnif.dados;let campos='';
  if(acao==='cat_add'||acao==='cat_remove')campos=`<div class="campo"><label for="cadLoteCategoria">Categoria</label><select id="cadLoteCategoria">${d.categorias.filter(c=>c.ativo||acao==='cat_remove').map(c=>`<option value="${c.id}">${esc(c.nome)}${c.ativo?'':' (inativa)'}</option>`).join('')}</select></div>`;
  if(acao==='cat_create')campos='<div class="campo"><label for="cadLoteNovaCategoria">Nome da nova categoria</label><input id="cadLoteNovaCategoria" maxlength="100"></div><div class="campo"><label for="cadLoteNovaDescricao">Descrição opcional</label><textarea id="cadLoteNovaDescricao" maxlength="500" rows="2"></textarea></div><div class="campo"><label for="cadLoteNovaCor">Cor</label><input id="cadLoteNovaCor" type="color" value="#1565C0"></div>';
  if(acao.startsWith('type_'))campos=`<div class="campo"><label for="cadLoteTipo">Tipo</label><select id="cadLoteTipo">${CAD_TIPOS.map(t=>`<option value="${t}">${CAD_TIPO_ROTULO[t]}</option>`).join('')}</select></div>`;
  if(acao==='group_set')campos=`<div class="campo"><label for="cadLoteGrupo">Grupo empresarial</label><select id="cadLoteGrupo">${d.grupos.filter(g=>g.ativo).map(g=>`<option value="${g.id}">${esc(g.nome)}</option>`).join('')}</select></div>`;
  $('#modalTitulo').textContent='Ação em lote';$('#modalCorpo').innerHTML=`<div class="aviso-leitura">Revise a ação antes de confirmar. Adicionar categoria não remove categorias anteriores.</div><div class="info-grid"><div class="info-item"><div class="k">Empresa</div><div class="v">${esc(empresaAtual)}</div></div><div class="info-item"><div class="k">Cadastros selecionados</div><div class="v">${cadUnif.selecionados.size}</div></div></div><div style="margin-top:16px">${campos}</div><div id="cadPreviaLote" style="margin-top:14px"></div>`;
  $('#modalAcoes').innerHTML='<button class="btn btn-claro" onclick="fecharModal()">Cancelar</button><button class="btn" onclick="previsualizarLoteCadastros()">Ver prévia</button>';$('#modalFundo').classList.add('aberto');
}

function corpoLoteCadastros(confirmar){
  const a=cadUnif.acaoLote,corpo={chaves:[...cadUnif.selecionados],filtro:cadFiltroAtual(),confirmar:!!confirmar};let endpoint='';
  if(a.startsWith('type_')){endpoint='/api/cadastros/lote/tipos';corpo.acao={type_add:'adicionar',type_remove:'remover',type_restore:'restaurar'}[a];corpo.tipos=[$('#cadLoteTipo').value];}
  if(a.startsWith('cat_')){endpoint='/api/cadastros/lote/categorias';corpo.acao={cat_add:'adicionar',cat_remove:'remover',cat_create:'criar_adicionar'}[a];if(a==='cat_create')corpo.nova_categoria={nome:$('#cadLoteNovaCategoria').value,descricao:$('#cadLoteNovaDescricao').value,cor:$('#cadLoteNovaCor').value};else corpo.categoria_id=$('#cadLoteCategoria').value;}
  if(a.startsWith('group_')){endpoint='/api/cadastros/lote/grupo';corpo.acao=a==='group_set'?'definir':'remover';if(a==='group_set')corpo.grupo_id=$('#cadLoteGrupo').value;}
  return {endpoint,corpo};
}

async function previsualizarLoteCadastros(){
  const {endpoint,corpo}=corpoLoteCadastros(false);
  try{const r=await apiMutacao(endpoint+'?empresa='+encodeURIComponent(empresaAtual),'POST',corpo);$('#cadPreviaLote').innerHTML=`<div class="cad-previsao"><b>Prévia pronta</b><br>Empresa: ${esc(r.empresa)}<br>Quantidade: ${r.quantidade}<br>Ação: ${esc(r.acao)}<br>Detalhe: ${esc(r.detalhe)}</div>`;$('#modalAcoes').innerHTML='<button class="btn btn-claro" onclick="fecharModal()">Cancelar</button><button class="btn" onclick="executarLoteCadastros()">Confirmar e aplicar</button>';}catch(e){$('#cadPreviaLote').innerHTML=`<div class="login-erro" style="display:block">${esc(e.message)}</div>`;}
}
async function executarLoteCadastros(){
  if(!confirm(`Executar esta ação em ${cadUnif.selecionados.size} cadastro(s) da empresa ${empresaAtual}?`))return;
  const {endpoint,corpo}=corpoLoteCadastros(true);
  try{const r=await apiMutacao(endpoint+'?empresa='+encodeURIComponent(empresaAtual),'POST',corpo);fecharModal();cadUnif.selecionados.clear();await carregarCadastrosUnificados({preservarRolagem:true});alert(`Operação concluída em ${r.quantidade} cadastro(s).`);}catch(e){alert('Erro: '+e.message);}
}

async function pgCatalogoCadastros(tipo){
  const ehCategoria=tipo==='categorias',titulo=ehCategoria?'Categorias':'Grupos empresariais',url=ehCategoria?'/api/cadastros/categorias':'/api/cadastros/grupos';
  $('#pagina').innerHTML=`<div class="topo"><div><h1>${titulo}</h1><p>${ehCategoria?'Classificações personalizadas; um cadastro pode possuir várias':'Famílias empresariais; um cadastro possui no máximo um grupo principal'}</p></div>${SESSAO.admin?`<button class="btn" onclick="abrirCatalogoCadastro('${tipo}','')">+ ${ehCategoria?'Nova categoria':'Novo grupo'}</button>`:''}</div><div class="painel"><div id="cadCatalogo" class="vazio">Carregando…</div></div>`;
  try{const d=await api(url);const itens=d[tipo]||[];window.CAD_CATALOGO={tipo,itens};$('#cadCatalogo').innerHTML=itens.length?itens.map(i=>`<div class="cad-catalogo-linha"><div><b>${ehCategoria?`<span class="cad-cor" style="background:${esc(i.cor||'#8A99A8')}"></span>`:''}${esc(i.nome)}</b></div><div>${esc(i.descricao||'Sem descrição')}</div><div>${i.ativo?'Ativa':'Inativa'}</div><div>${SESSAO.admin?`<button class="btn-link" onclick="abrirCatalogoCadastro('${tipo}','${i.id}')">Editar</button>`:''}</div></div>`).join(''):'<div class="vazio">Nenhum registro.</div>';}catch(e){$('#cadCatalogo').innerHTML=`<div class="vazio">${esc(e.message)}</div>`;}
}

function abrirCatalogoCadastro(tipo,id){
  const ehCategoria=tipo==='categorias',item=((window.CAD_CATALOGO||{}).itens||[]).find(x=>x.id===id)||{nome:'',descricao:'',cor:'#1565C0',aliases:[],ativo:true};
  $('#modalTitulo').textContent=(id?'Editar ':'Criar ')+(ehCategoria?'categoria':'grupo empresarial');
  $('#modalCorpo').innerHTML=`<div class="campo"><label for="cadCatNome">Nome *</label><input id="cadCatNome" maxlength="100" value="${esc(item.nome)}"></div><div class="campo" style="margin-top:12px"><label for="cadCatDescricao">Descrição</label><textarea id="cadCatDescricao" maxlength="500" rows="3">${esc(item.descricao||'')}</textarea></div>${ehCategoria?`<div class="campo" style="margin-top:12px"><label for="cadCatCor">Cor da etiqueta</label><input id="cadCatCor" type="color" value="${esc(item.cor||'#1565C0')}"></div>`:`<div class="campo" style="margin-top:12px"><label for="cadCatAliases">Aliases, um por linha</label><textarea id="cadCatAliases" rows="4">${esc((item.aliases||[]).join('\n'))}</textarea></div>`}<label style="display:flex;align-items:center;gap:8px;margin-top:14px"><input id="cadCatAtivo" type="checkbox" ${item.ativo?'checked':''}> Ativo</label><div class="login-erro" id="formErro" style="display:none"></div>`;
  $('#modalAcoes').innerHTML=`<button class="btn btn-claro" onclick="fecharModal()">Cancelar</button><button class="btn" onclick="salvarCatalogoCadastro('${tipo}','${id}')">Salvar</button>`;$('#modalFundo').classList.add('aberto');
}

async function salvarCatalogoCadastro(tipo,id){
  const ehCategoria=tipo==='categorias',corpo={nome:$('#cadCatNome').value,descricao:$('#cadCatDescricao').value,ativo:$('#cadCatAtivo').checked};if(ehCategoria)corpo.cor=$('#cadCatCor').value;else corpo.aliases=$('#cadCatAliases').value.split(/\r?\n|,/).map(x=>x.trim()).filter(Boolean);
  const base=ehCategoria?'/api/cadastros/categorias':'/api/cadastros/grupos';try{await apiMutacao(id?base+'/'+encodeURIComponent(id):base,id?'PUT':'POST',corpo);fecharModal();await pgCatalogoCadastros(tipo);alert('Classificação salva.');}catch(e){$('#formErro').textContent=e.message;$('#formErro').style.display='block';}
}

async function abrirSugestoesCadastros(){
  try{const d=await api('/api/cadastros/sugestoes');window.CAD_SUGESTOES=d;const lista=d.sugestoes.slice(0,200);$('#modalTitulo').textContent='Sugestões cadastrais';$('#modalCorpo').innerHTML=lista.length?`<div class="aviso-leitura">Sugestões de grupo nunca são aplicadas automaticamente. Tipos automáticos apenas refletem as fontes em modo leitura.</div><div class="tabela-rolagem"><table><thead><tr><th>Cadastro</th><th>CNPJ</th><th>Sugestão</th><th>Evidência</th><th>Confiança</th><th>Alternativa</th><th>Ações</th></tr></thead><tbody>${lista.map((s,i)=>`<tr><td><b>${esc(s.cadastro)}</b></td><td class="mono">${esc(s.cnpj)}</td><td>${esc(s.especie==='tipo'?CAD_TIPO_ROTULO[s.valor]:s.rotulo)}</td><td>${esc(s.evidencia)}</td><td>${esc(s.confianca)}</td><td>${s.especie==='grupo'?`<select id="cadSugValor${i}">${d.grupos.filter(g=>g.ativo).map(g=>`<option value="${g.id}" ${g.id===s.valor?'selected':''}>${esc(g.nome)}</option>`).join('')}</select>`:`<select id="cadSugValor${i}">${CAD_TIPOS.map(t=>`<option value="${t}" ${t===s.valor?'selected':''}>${CAD_TIPO_ROTULO[t]}</option>`).join('')}</select>`}</td><td><button class="btn-link" onclick="confirmarSugestaoCadastro(${i})">Confirmar</button><button class="btn-link" onclick="ignorarSugestaoCadastro(${i})">Ignorar</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="vazio">Nenhuma sugestão pendente.</div>';$('#modalAcoes').innerHTML='<button class="btn btn-claro" onclick="fecharModal()">Fechar</button>';$('#modalFundo').classList.add('aberto');}catch(e){alert('Erro ao carregar sugestões: '+e.message);}
}
async function confirmarSugestaoCadastro(i){const s=CAD_SUGESTOES.sugestoes[i],valor=$('#cadSugValor'+i).value;if(!confirm('Confirmar esta classificação após revisar a evidência?'))return;try{await apiMutacao('/api/cadastros/sugestoes/confirmar?empresa='+encodeURIComponent(empresaAtual),'POST',{chave:s.chave,especie:s.especie,valor});fecharModal();await carregarCadastrosUnificados({preservarRolagem:true});alert('Sugestão confirmada.');}catch(e){alert('Erro: '+e.message);}}
async function ignorarSugestaoCadastro(i){const s=CAD_SUGESTOES.sugestoes[i];if(!confirm('Ignorar esta sugestão para o cadastro?'))return;try{await apiMutacao('/api/cadastros/sugestoes/ignorar?empresa='+encodeURIComponent(empresaAtual),'POST',{chave:s.chave,token:s.especie+':'+s.valor});await abrirSugestoesCadastros();}catch(e){alert('Erro: '+e.message);}}

/* ---------- Cadastros ---------- */
let cadDados = [];
let clientesEstado = {modo:'lista', dados:null};

function pgCadastro(tipo){
  if(tipo==='clientes'){ pgClientes(); return; }
  const cfg = {t:'Transportadoras', s:'Clique em uma transportadora para editar', b:'+ Nova transportadora'};
  $('#pagina').innerHTML = `
    <div class="topo"><div><h1>${cfg.t}</h1><p>${cfg.s}</p></div>
      <button class="btn" onclick="abrirFormCadastro('${tipo}',null)">${cfg.b}</button></div>
    <div class="filtros">
      <div class="campo"><label>Buscar</label><input type="search" id="cq" placeholder="Nome, razão social ou CNPJ…"></div>
      <button class="btn" onclick="carregarCadastro('${tipo}')">Buscar</button>
    </div>
    <div class="painel"><div id="tabelaCad" class="vazio">Carregando…</div></div>`;
  $('#cq').addEventListener('keydown',e=>{if(e.key==='Enter')carregarCadastro(tipo)});
  carregarCadastro(tipo);
}

function pgClientes(){
  clientesEstado = {modo:clientesEstado.modo||'lista', dados:null};
  const admin = !!(window.SESSAO&&SESSAO.admin);
  $('#pagina').innerHTML = `
    <div class="topo"><div><h1>Clientes</h1><p>Consulte o cadastro fiscal e organize clientes por grupo empresarial</p></div>
      <div class="topo-acoes">
        ${admin?'<button class="btn btn-claro" onclick="abrirSugestoesClientes()">Revisar sugestões</button><button class="btn btn-claro" onclick="abrirGerenciarGrupos()">Gerenciar grupos</button>':''}
        <button class="btn" onclick="abrirFormCadastro('clientes',null)">+ Novo cliente</button>
      </div></div>
    <div class="filtros">
      <div class="controle-segmentado" role="tablist" aria-label="Modo de visualização">
        <button id="modoLista" role="tab" aria-selected="${clientesEstado.modo==='lista'}" class="${clientesEstado.modo==='lista'?'ativo':''}" onclick="mudarModoClientes('lista')">Lista alfabética</button>
        <button id="modoGrupos" role="tab" aria-selected="${clientesEstado.modo==='grupos'}" class="${clientesEstado.modo==='grupos'?'ativo':''}" onclick="mudarModoClientes('grupos')">Grupos empresariais</button>
      </div>
      <div class="campo"><label for="cq">Buscar</label><input type="search" id="cq" placeholder="Nome, grupo, CNPJ ou IE…"></div>
      <div class="campo"><label for="clientesFiltro">Filtro</label><select id="clientesFiltro"><option value="todos">Todos</option><option value="agrupados">Agrupados</option><option value="sem_grupo">Sem grupo</option></select></div>
      <button class="btn" onclick="carregarClientesAgrupados()">Buscar</button>
    </div>
    <div id="clientesAviso"></div>
    <div id="clientesResumo" class="resumo-clientes" aria-live="polite"></div>
    <div class="painel"><div id="tabelaCad" class="vazio">Carregando…</div></div>`;
  $('#cq').addEventListener('keydown',e=>{if(e.key==='Enter')carregarClientesAgrupados()});
  $('#clientesFiltro').addEventListener('change',carregarClientesAgrupados);
  carregarClientesAgrupados();
}

function mudarModoClientes(modo){
  clientesEstado.modo=modo;
  document.querySelectorAll('.controle-segmentado [role=tab]').forEach(b=>{
    const ativo=(b.id==='modoLista'&&modo==='lista')||(b.id==='modoGrupos'&&modo==='grupos');
    b.classList.toggle('ativo',ativo); b.setAttribute('aria-selected',String(ativo));
  });
  renderClientes();
}

function filtroClientesSelecionado(){
  const valor=$('#clientesFiltro')?$('#clientesFiltro').value:'todos';
  return valor.startsWith('grupo:')?{filtro:'grupo',grupo_id:valor.slice(6)}:{filtro:valor,grupo_id:''};
}

async function carregarClientesAgrupados(){
  const area=$('#tabelaCad'); if(!area) return;
  area.innerHTML='<div class="vazio">Carregando…</div>';
  const filtro=filtroClientesSelecionado();
  const q=$('#cq')?$('#cq').value:'';
  try{
    const dados=await api('/api/clientes/grupos?q='+encodeURIComponent(q)+'&filtro='+encodeURIComponent(filtro.filtro)+'&grupo_id='+encodeURIComponent(filtro.grupo_id));
    clientesEstado.dados=dados;
    cadDados=dados.clientes||[];
    atualizarFiltroGrupos(dados);
    $('#clientesAviso').innerHTML=dados.aviso?`<div class="aviso-leitura">${esc(dados.aviso)}</div>`:'';
    const c=dados.contadores||{};
    $('#clientesResumo').innerHTML=`<div><strong>${c.total||0}</strong><span>Total de clientes</span></div><div><strong>${c.agrupados||0}</strong><span>Agrupados</span></div><div><strong>${c.sem_grupo||0}</strong><span>Sem grupo</span></div><div><strong>${c.grupos_ativos||0}</strong><span>Grupos ativos</span></div>`;
    renderClientes();
  }catch(e){
    area.innerHTML=`<div class="vazio">${esc(e.message)}</div>`;
  }
}

function atualizarFiltroGrupos(dados){
  const sel=$('#clientesFiltro'); if(!sel) return;
  const atual=sel.value;
  const grupos=(dados.grupos_config&&dados.grupos_config.length?dados.grupos_config:dados.grupos||[]).filter(g=>g.ativo!==false);
  sel.innerHTML='<option value="todos">Todos</option><option value="agrupados">Agrupados</option><option value="sem_grupo">Sem grupo</option>'+grupos.map(g=>`<option value="grupo:${esc(g.id)}">${esc(g.nome)}</option>`).join('');
  if([...sel.options].some(o=>o.value===atual)) sel.value=atual;
}

function abrirClientePorId(id){
  const idx=cadDados.findIndex(c=>Number(c.id)===Number(id));
  if(idx>=0) abrirFormCadastro('clientes',idx);
}

function linhaCliente(c){
  const admin=!!(window.SESSAO&&SESSAO.admin);
  return `<tr onclick="abrirClientePorId(${Number(c.id)})">
    <td><b>${esc(c.nome)}</b>${c.razao&&c.razao!==c.nome?`<br><small style="color:var(--cinza-400)">${esc(c.razao)}</small>`:''}</td>
    <td>${c.grupo_nome?`<span class="badge b-rascunho">${esc(c.grupo_nome)}</span>`:'<span style="color:var(--cinza-400)">Sem grupo</span>'}</td>
    <td class="mono">${esc(c.cnpj)}</td><td class="mono">${esc(c.ie)}</td>
    <td>${esc(c.cidade||'')}${c.uf?' / '+esc(c.uf):''}</td><td>${esc(c.fone)}</td>
    ${admin?`<td class="dir"><button class="btn-link" onclick="event.stopPropagation();abrirAssociacaoCliente(${Number(c.id)})">Organizar</button></td>`:''}</tr>`;
}

function tabelaClientes(lista){
  const admin=!!(window.SESSAO&&SESSAO.admin);
  if(!lista.length) return '<div class="vazio">Nenhum cliente encontrado.</div>';
  return `<div class="tabela-rolagem"><table><thead><tr><th>Nome</th><th>Grupo</th><th>CNPJ</th><th>IE</th><th>Cidade/UF</th><th>Telefone</th>${admin?'<th class="dir">Ação</th>':''}</tr></thead><tbody>${lista.map(linhaCliente).join('')}</tbody></table></div>`;
}

function renderClientes(){
  const dados=clientesEstado.dados, area=$('#tabelaCad'); if(!dados||!area) return;
  if(clientesEstado.modo==='lista'){
    area.innerHTML=tabelaClientes(dados.clientes||[])+`<div style="padding:10px 14px;color:var(--cinza-400);font-size:12px">${(dados.clientes||[]).length} registro(s) na visualização</div>`;
    return;
  }
  const blocos=[];
  (dados.grupos||[]).forEach((g,i)=>blocos.push(blocoGrupo(g.id,g.nome,g.clientes||[],i===0)));
  if((dados.sem_grupo||[]).length) blocos.push(blocoGrupo('sem-grupo','Sem grupo',dados.sem_grupo,false));
  area.innerHTML=blocos.join('')||'<div class="vazio">Nenhum cliente encontrado para este filtro.</div>';
}

function blocoGrupo(id,nome,clientes,aberto){
  const seguro='grupo_'+String(id).replace(/[^A-Za-z0-9_-]/g,'_');
  return `<section class="grupo-bloco"><button class="grupo-cabecalho" aria-expanded="${aberto}" aria-controls="${seguro}" onclick="alternarGrupoClientes(this)"><span>${esc(nome)}</span><span class="grupo-meta"><span>${clientes.length} cliente(s)</span><span aria-hidden="true">⌄</span></span></button><div class="grupo-conteudo" id="${seguro}" ${aberto?'':'hidden'}>${tabelaClientes(clientes)}</div></section>`;
}

function alternarGrupoClientes(botao){
  const aberto=botao.getAttribute('aria-expanded')==='true';
  botao.setAttribute('aria-expanded',String(!aberto));
  const conteudo=document.getElementById(botao.getAttribute('aria-controls'));
  if(conteudo) conteudo.hidden=aberto;
}

async function carregarCadastro(tipo){
  if(tipo==='clientes'){ await carregarClientesAgrupados(); return; }
  const url='/api/transportadoras?q='+encodeURIComponent($('#cq').value||'');
  $('#tabelaCad').innerHTML='<div class="vazio">Carregando…</div>';
  cadDados=await api(url);
  if(!cadDados.length){$('#tabelaCad').innerHTML='<div class="vazio">Nenhum registro encontrado.</div>';return;}
  $('#tabelaCad').innerHTML=`<table><thead><tr><th>Nome</th><th>CNPJ</th><th>IE</th><th>Cidade/UF</th><th>Telefone</th><th>E-mail</th><th>Contato</th></tr></thead><tbody>${cadDados.map((c,i)=>`<tr onclick="abrirFormCadastro('${tipo}',${i})"><td><b>${esc(c.nome)}</b>${c.razao&&c.razao!==c.nome?`<br><small style="color:var(--cinza-400)">${esc(c.razao)}</small>`:''}</td><td class="mono">${esc(c.cnpj)}</td><td class="mono">${esc(c.ie)}</td><td>${esc(c.cidade||'')}${c.uf?' / '+esc(c.uf):''}</td><td>${esc(c.fone)}</td><td>${esc(c.email)}</td><td>${esc(c.contato)}</td></tr>`).join('')}</tbody></table><div style="padding:10px 14px;color:var(--cinza-400);font-size:12px">${cadDados.length} registro(s)</div>`;
}

function gruposAtivosClientes(){
  const dados=clientesEstado.dados||{};
  return (dados.grupos_config&&dados.grupos_config.length?dados.grupos_config:dados.grupos||[]).filter(g=>g.ativo!==false);
}

function abrirAssociacaoCliente(clienteId){
  const c=cadDados.find(x=>Number(x.id)===Number(clienteId)); if(!c) return;
  const grupos=gruposAtivosClientes();
  $('#modalTitulo').textContent='Organizar cliente';
  $('#modalCorpo').innerHTML=`<div class="secao"><h4>Cliente</h4><b>${esc(c.razao||c.nome)}</b><div class="mono" style="margin-top:4px;color:var(--cinza-600)">${esc(c.cnpj||'CNPJ não informado')}</div></div><div class="campo"><label for="grupoClienteEscolhido">Grupo empresarial</label><select id="grupoClienteEscolhido">${grupos.map(g=>`<option value="${esc(g.id)}" ${g.id===c.grupo_id?'selected':''}>${esc(g.nome)}</option>`).join('')}</select></div><div class="login-erro" id="formErro" style="display:none"></div>`;
  $('#modalAcoes').innerHTML=`${c.grupo_id?`<button class="btn btn-claro" style="margin-right:auto" onclick="removerGrupoCliente(${Number(c.id)})">Remover do grupo</button>`:''}<button class="btn btn-claro" onclick="fecharModal()">Cancelar</button><button class="btn" onclick="salvarGrupoCliente(${Number(c.id)})" ${grupos.length?'':'disabled'}>Salvar associação</button>`;
  $('#modalFundo').classList.add('aberto');
}

async function salvarGrupoCliente(clienteId){
  try{
    await apiMutacao('/api/clientes/grupos/associacoes?empresa='+encodeURIComponent(empresaAtual),'POST',{cliente_id:clienteId,grupo_id:$('#grupoClienteEscolhido').value});
    fecharModal(); await carregarClientesAgrupados();
  }catch(e){$('#formErro').textContent=e.message;$('#formErro').style.display='block';}
}

async function removerGrupoCliente(clienteId){
  if(!confirm('Remover este cliente do grupo empresarial? O cadastro fiscal não será alterado.')) return;
  try{
    await apiMutacao('/api/clientes/grupos/associacoes/'+clienteId+'?empresa='+encodeURIComponent(empresaAtual),'DELETE',{});
    fecharModal(); await carregarClientesAgrupados();
  }catch(e){$('#formErro').textContent=e.message;$('#formErro').style.display='block';}
}

function abrirGerenciarGrupos(grupoId=''){
  const grupos=(clientesEstado.dados&&clientesEstado.dados.grupos_config)||[];
  const grupo=grupos.find(g=>g.id===grupoId)||{id:'',nome:'',descricao:'',aliases:[],ativo:true};
  $('#modalTitulo').textContent='Gerenciar grupos empresariais';
  $('#modalCorpo').innerHTML=`<div class="lista-grupos-admin"><button class="btn-link" onclick="abrirGerenciarGrupos('')">+ Novo grupo</button>${grupos.map(g=>`<button class="btn-link" onclick="abrirGerenciarGrupos('${g.id}')">${esc(g.nome)}${g.ativo?'':' (inativo)'}</button>`).join('')}</div><div class="info-grid"><div class="campo"><label for="grupoNome">Nome *</label><input id="grupoNome" maxlength="100" value="${esc(grupo.nome)}"></div><div class="campo"><label for="grupoAtivo">Situação</label><label style="display:flex;align-items:center;gap:8px;padding-top:8px"><input id="grupoAtivo" type="checkbox" ${grupo.ativo?'checked':''}> Grupo ativo</label></div></div><div class="campo" style="margin-top:12px"><label for="grupoDescricao">Descrição</label><textarea id="grupoDescricao" maxlength="500" rows="2">${esc(grupo.descricao||'')}</textarea></div><div class="campo" style="margin-top:12px"><label for="grupoAliases">Outros nomes, um por linha</label><textarea id="grupoAliases" rows="4">${esc((grupo.aliases||[]).join('\n'))}</textarea></div><div class="login-erro" id="formErro" style="display:none"></div>`;
  $('#modalAcoes').innerHTML='<button class="btn btn-claro" onclick="fecharModal()">Cancelar</button><button class="btn" onclick="salvarGrupoEmpresarial(\''+grupo.id+'\')">Salvar grupo</button>';
  $('#modalFundo').classList.add('aberto');
  setTimeout(()=>$('#grupoNome').focus(),50);
}

async function salvarGrupoEmpresarial(grupoId){
  const corpo={nome:$('#grupoNome').value,descricao:$('#grupoDescricao').value,aliases:$('#grupoAliases').value.split(/\r?\n|,/).map(x=>x.trim()).filter(Boolean),ativo:$('#grupoAtivo').checked};
  try{
    const url=grupoId?'/api/clientes/grupos/'+encodeURIComponent(grupoId):'/api/clientes/grupos';
    await apiMutacao(url,grupoId?'PUT':'POST',corpo);
    fecharModal(); await carregarClientesAgrupados();
  }catch(e){$('#formErro').textContent=e.message;$('#formErro').style.display='block';}
}

async function abrirSugestoesClientes(){
  try{
    const d=await api('/api/clientes/grupos/sugestoes');
    const opts=d.grupos.map(g=>`<option value="${esc(g.id)}">${esc(g.nome)}</option>`).join('');
    $('#modalTitulo').textContent='Revisar sugestões de grupos';
    $('#modalCorpo').innerHTML=d.sugestoes.length?`<div class="aviso-leitura">As sugestões não alteram nada até serem confirmadas. Revise cliente, CNPJ, motivo e grupo.</div><div class="tabela-rolagem"><table><thead><tr><th><span class="sr-only">Selecionar</span></th><th>Cliente</th><th>CNPJ</th><th>Sugestão</th><th>Motivo</th><th>Grupo final</th><th>Ação</th></tr></thead><tbody>${d.sugestoes.map(s=>`<tr><td><input class="sug-check" type="checkbox" value="${Number(s.cliente_id)}"></td><td><b>${esc(s.cliente)}</b></td><td class="mono">${esc(s.cnpj)}</td><td>${esc(s.grupo)}<br><small>${esc(s.confianca)}</small></td><td>${esc(s.motivo)}</td><td><select id="sug_grupo_${Number(s.cliente_id)}">${opts}</select></td><td><div class="sugestoes-acoes"><button class="btn-link" onclick="confirmarSugestaoCliente(${Number(s.cliente_id)})">Confirmar</button><button class="btn-link" onclick="ignorarSugestaoCliente(${Number(s.cliente_id)},'${s.grupo_id}')">Ignorar</button></div></td></tr>`).join('')}</tbody></table></div>`:'<div class="vazio">Nenhuma sugestão pendente.</div>';
    d.sugestoes.forEach(s=>{const el=$('#sug_grupo_'+Number(s.cliente_id));if(el)el.value=s.grupo_id;});
    $('#modalAcoes').innerHTML='<button class="btn btn-claro" onclick="fecharModal()">Fechar</button>'+(d.sugestoes.length?'<button class="btn" onclick="confirmarSugestoesClientes()">Confirmar selecionadas</button>':'');
    $('#modalFundo').classList.add('aberto');
  }catch(e){alert('Erro ao carregar sugestões: '+e.message);}
}

async function confirmarSugestaoCliente(clienteId){
  const grupoId=$('#sug_grupo_'+clienteId).value;
  if(!confirm('Confirmar esta associação após revisar cliente, CNPJ, motivo e grupo?')) return;
  try{
    await apiMutacao('/api/clientes/grupos/associacoes?empresa='+encodeURIComponent(empresaAtual),'POST',{cliente_id:clienteId,grupo_id:grupoId,origem:'sugestao'});
    fecharModal(); await carregarClientesAgrupados();
  }catch(e){alert('Erro: '+e.message);}
}

async function confirmarSugestoesClientes(){
  const marcadas=[...document.querySelectorAll('.sug-check:checked')];
  if(!marcadas.length){alert('Selecione ao menos uma sugestão.');return;}
  const associacoes=marcadas.map(x=>({cliente_id:Number(x.value),grupo_id:$('#sug_grupo_'+x.value).value}));
  if(!confirm(`Confirmar ${associacoes.length} associação(ões) após esta revisão?`)) return;
  try{
    await apiMutacao('/api/clientes/grupos/associacoes?empresa='+encodeURIComponent(empresaAtual),'POST',{associacoes,origem:'sugestao'});
    fecharModal(); await carregarClientesAgrupados();
  }catch(e){alert('Erro: '+e.message);}
}

async function ignorarSugestaoCliente(clienteId,grupoId){
  if(!confirm('Ignorar esta sugestão para este cliente?')) return;
  try{
    await apiMutacao('/api/clientes/grupos/sugestoes/ignorar?empresa='+encodeURIComponent(empresaAtual),'POST',{cliente_id:clienteId,grupo_id:grupoId});
    await abrirSugestoesClientes();
  }catch(e){alert('Erro: '+e.message);}
}

function campoForm(id, rotulo, valor, extra=''){
  return `<div class="campo"><label>${rotulo}</label><input id="f_${id}" value="${esc(valor??'')}" ${extra}></div>`;
}
function mascaraCnpjCadastro(valor){
  const d=(valor||'').replace(/\D/g,'').slice(0,14);
  if(d.length<=2)return d;
  if(d.length<=5)return `${d.slice(0,2)}.${d.slice(2)}`;
  if(d.length<=8)return `${d.slice(0,2)}.${d.slice(2,5)}.${d.slice(5)}`;
  if(d.length<=12)return `${d.slice(0,2)}.${d.slice(2,5)}.${d.slice(5,8)}/${d.slice(8)}`;
  return `${d.slice(0,2)}.${d.slice(2,5)}.${d.slice(5,8)}/${d.slice(8,12)}-${d.slice(12)}`;
}

function mascaraCepCadastro(valor){
  const d=(valor||'').replace(/\D/g,'').slice(0,8);
  return d.length>5 ? `${d.slice(0,5)}-${d.slice(5)}` : d;
}

function mascaraTelefoneCadastro(valor){
  const d=(valor||'').replace(/\D/g,'').slice(0,11);
  if(!d)return '';
  if(d.length<=2)return `(${d}`;
  if(d.length<=6)return `(${d.slice(0,2)}) ${d.slice(2)}`;
  if(d.length<=10)return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
  return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
}

function configurarMascaraCadastro(id,formatador,tamanho,placeholder){
  const campo=$('#'+id);
  if(!campo)return;
  campo.setAttribute('inputmode','numeric');
  campo.setAttribute('maxlength',String(tamanho));
  if(placeholder)campo.setAttribute('placeholder',placeholder);
  const aplicar=()=>{campo.value=formatador(campo.value);};
  campo.addEventListener('input',aplicar);
  aplicar();
}

function limitarCampoCadastro(id,tamanho,transformar){
  const campo=$('#'+id);
  if(!campo)return;
  campo.setAttribute('maxlength',String(tamanho));
  const aplicar=()=>{
    campo.value=transformar(campo.value||'').slice(0,tamanho);
  };
  campo.addEventListener('input',aplicar);
  aplicar();
}

function aplicarMascarasCadastro(){
  configurarMascaraCadastro('f_cnpj',mascaraCnpjCadastro,18,'00.000.000/0000-00');
  configurarMascaraCadastro('f_fone',mascaraTelefoneCadastro,15,'(00) 00000-0000');
  configurarMascaraCadastro('f_cep',mascaraCepCadastro,9,'00000-000');

  limitarCampoCadastro('f_uf',2,v=>v.replace(/[^A-Za-z]/g,'').toUpperCase());
  limitarCampoCadastro('f_placa',7,v=>v.replace(/[^A-Za-z0-9]/g,'').toUpperCase());
  limitarCampoCadastro('f_codmun',7,v=>v.replace(/\D/g,''));
  limitarCampoCadastro('f_ie',20,v=>v.toUpperCase());

  const email=$('#f_email');
  if(email){
    email.setAttribute('maxlength','254');
    email.setAttribute('inputmode','email');
  }
}
function fornecedorManualId(valor){
  const texto=String(valor??'');
  return Number(texto.startsWith('manual:')?texto.slice(7):texto);
}

function abrirFormFornecedor(id=null,c={}){
  c=c||{};
  id=id===null?null:fornecedorManualId(id);

  $('#modalTitulo').textContent=id?'Editar fornecedor':'Novo fornecedor';
  $('#modalCorpo').innerHTML=`
    <div class="secao"><h4>Identificação</h4>
      <div class="info-grid" style="gap:12px">
        ${campoForm('nome','Nome fantasia *',c.nome)}
        ${campoForm('razao','Razão social',c.razao)}
        ${campoForm('cnpj','CNPJ',c.cnpj,'placeholder="00.000.000/0000-00"')}
        ${campoForm('ie','Inscrição estadual',c.ie)}
      </div>
    </div>

    <div class="secao"><h4>Endereço</h4>
      <div class="info-grid" style="gap:12px">
        ${campoForm('endereco','Endereço',c.endereco)}
        ${campoForm('numero','Número',c.numero,'style="min-width:80px"')}
        ${campoForm('complemento','Complemento',c.complemento)}
        ${campoForm('bairro','Bairro',c.bairro)}
        ${campoForm('cidade','Cidade',c.cidade)}
        ${campoForm('uf','UF',c.uf,'maxlength="2" style="min-width:70px;text-transform:uppercase"')}
        ${campoForm('cep','CEP',c.cep,'placeholder="00000-000"')}
        ${campoForm('codmun','Cód. município (IBGE)',c.codmun)}
      </div>
    </div>

    <div class="secao"><h4>Contato</h4>
      <div class="info-grid" style="gap:12px">
        ${campoForm('fone','Telefone',c.fone)}
        ${campoForm('email','E-mail',c.email)}
        ${campoForm('contato','Pessoa de contato',c.contato)}
      </div>
    </div>

    <div class="secao"><h4>Observações</h4>
      ${campoForm('obs','',c.obs)}
    </div>

    <div class="login-erro" id="formErro" style="display:none"></div>`;

  $('#modalAcoes').innerHTML=`
    ${id&&SESSAO.admin?`<button class="btn" style="background:var(--vermelho);margin-right:auto" onclick='excluirFornecedorManual(${id},${JSON.stringify(c.razao||c.nome||"fornecedor")})'>Excluir</button>`:''}
    <button class="btn btn-claro" onclick="cancelarFormularioCadastro()">Cancelar</button>
    <button class="btn" onclick="salvarFornecedorManual(${id||'null'})">Salvar cadastro</button>`;

  $('#modalFundo').classList.add('aberto');

  let formularioAlterado=false;
  modalDescartarAlteracoes=()=>!formularioAlterado||confirm(
    'Existem alterações não salvas. Deseja descartá-las?'
  );

  document.querySelectorAll(
    '#modalCorpo input,#modalCorpo select,#modalCorpo textarea'
  ).forEach(el=>{
    el.addEventListener('input',()=>formularioAlterado=true);
    el.addEventListener('change',()=>formularioAlterado=true);
  });

  aplicarMascarasCadastro();
  setTimeout(()=>$('#f_nome').focus(),50);
}

async function salvarFornecedorManual(id){
  const corpo={id};

  [
    'nome','razao','cnpj','ie','endereco','numero','complemento',
    'bairro','cidade','uf','cep','fone','email','contato','codmun','obs'
  ].forEach(campo=>{
    const el=$('#f_'+campo);
    if(el)corpo[campo]=el.value;
  });

  try{
    await apiPost(
      '/api/fornecedores-manuais?empresa='+empresaAtual,
      corpo
    );

    modalDescartarAlteracoes=null;
    fecharModal(true);
    await carregarCadastrosUnificados({preservarRolagem:true});
    alert('Fornecedor salvo com sucesso.');
  }catch(e){
    const erro=$('#formErro');
    erro.textContent=e.message;
    erro.style.display='block';
  }
}

async function excluirFornecedorManual(id,nome){
  if(!confirm(
    `EXCLUIR O FORNECEDOR "${nome}"?\n\nNotas fiscais já importadas não serão alteradas.`
  ))return;

  try{
    await apiPost(
      '/api/fornecedores-manuais/excluir?empresa='+empresaAtual,
      {id}
    );

    modalDescartarAlteracoes=null;
    fecharModal(true);
    await carregarCadastrosUnificados({preservarRolagem:true});
  }catch(e){
    alert('Erro ao excluir fornecedor: '+e.message);
  }
}

function abrirEdicaoReferenciaCadastro(r){
  if(r&&r.origem==='fornecedor'&&r.manual){
    abrirFormFornecedor(fornecedorManualId(r.id),r);
    return;
  }

  abrirEdicaoFonteCadastroPorReferencia(r);
}

function abrirEdicaoFonteCadastro(i){
  abrirEdicaoReferenciaCadastro(
    cadReferenciasUnicas(cadDetalhe.dados.cadastro)[i]
  );
}

function abrirEdicaoFonteCadastroEscolhida(i){
  abrirEdicaoReferenciaCadastro(cadDetalhe.fontesEditaveis[i]);
}

function abrirEscolhaFonteCadastro(){
  const r=cadReferenciasUnicas(cadDetalhe.dados.cadastro).filter(x=>
    x.origem==='cliente'||
    x.origem==='transportadora'||
    (x.origem==='fornecedor'&&x.manual)
  );

  if(r.length===1){
    abrirEdicaoReferenciaCadastro(r[0]);
    return;
  }

  cadDetalhe.fontesEditaveis=r;
  $('#modalTitulo').textContent='Escolher registro de origem';
  $('#modalCorpo').innerHTML=`
    <div class="aviso-leitura">
      Este cadastro possui mais de uma fonte editável. Escolha exatamente qual registro original deseja alterar.
    </div>
    <div class="cad-fontes-editaveis">
      ${r.map((x,i)=>`
        <button class="cad-fonte-editavel" onclick="abrirEdicaoFonteCadastroEscolhida(${i})">
          <b>Editar registro de ${esc(CAD_TIPO_ROTULO[x.origem])}</b>
          <span>${esc(x.razao||x.nome)} · ID ${esc(x.id)}</span>
        </button>`
      ).join('')}
    </div>`;

  $('#modalAcoes').innerHTML=
    '<button class="btn btn-claro" onclick="renderDetalheCadastro()">Voltar</button>'+
    '<button class="btn btn-claro" onclick="fecharModal()">Fechar</button>';
}
async function abrirFormCadastro(tipo, idx, contexto=null){
  const c = idx===null ? {} : cadDados[idx];
  const ehCliente = tipo==='clientes';
  cadFormRetorno=contexto||null;
  let transpsCadastro = [], prefsTransp = {globais:[],cliente:[],global:false};
  if(c.id){
    try {
      if(ehCliente){
        [transpsCadastro, prefsTransp] = await Promise.all([
          api('/api/transportadoras'),
          api('/api/preferencias-transportadoras?cliente_id='+c.id)
        ]);
      } else {
        prefsTransp = await api('/api/preferencias-transportadoras?transportadora_id='+c.id);
      }
    } catch(e){ alert('Erro ao carregar preferencias de transportadora: '+e.message); return; }
  }
  const idsCliente = new Set(prefsTransp.cliente||[]);
  const blocoPreferencias = ehCliente
    ? (c.id ? `<div class="secao"><h4>Transportadoras permitidas para este cliente</h4>
        <div style="font-size:12.5px;color:var(--cinza-500);margin-bottom:8px">Marque as transportadoras que este cliente pode usar. As marcadas como disponiveis para todos ja aparecem automaticamente.</div>
        <div style="max-height:230px;overflow:auto;border:var(--borda);padding:8px 10px">
          ${transpsCadastro.map(t=>`<label style="display:flex;gap:8px;align-items:center;padding:5px 0"><input class="f-pref-transp" type="checkbox" value="${t.id}" ${idsCliente.has(t.id)?'checked':''}><span>${esc(t.nome)}${t.uf?' / '+esc(t.uf):''}${(prefsTransp.globais||[]).includes(t.id)?' - todos os clientes':''}</span></label>`).join('') || '<div class="vazio" style="padding:12px">Nenhuma transportadora cadastrada.</div>'}
        </div></div>`
      : `<div class="secao"><h4>Transportadoras permitidas</h4><div style="color:var(--cinza-500);font-size:12.5px">Salve o cliente primeiro para definir as transportadoras permitidas.</div></div>`)
    : `<div class="secao"><h4>Disponibilidade</h4><label style="display:flex;gap:8px;align-items:center"><input id="f_transp_global" type="checkbox" ${prefsTransp.global?'checked':''}> Disponivel para todos os clientes</label></div>`;
  $('#modalTitulo').textContent = cadFormRetorno
    ? 'Editar registro de ' + (ehCliente ? 'Cliente' : 'Transportadora')
    : (c.id ? 'Editar ' : 'Novo ') + (ehCliente ? 'cliente' : 'transportadora');
  $('#modalCorpo').innerHTML = `
    <div class="secao"><h4>Identificacao</h4>
      <div class="info-grid" style="gap:12px">
        ${campoForm('nome','Nome *', c.nome)}
        ${campoForm('razao','Razao social', c.razao)}
        ${campoForm('cnpj','CNPJ', c.cnpj, 'placeholder="00.000.000/0000-00" onblur="checaCnpj(this)"')}
        ${campoForm('ie','Inscricao estadual', c.ie)}
        ${ehCliente ? `<div class="campo"><label>Tipo de contribuinte</label><select id="f_tipocontribuinte">
            <option value="">- nao informado -</option>
            <option value="1" ${c.tipocontribuinte==1?'selected':''}>1 - Contribuinte ICMS</option>
            <option value="2" ${c.tipocontribuinte==2?'selected':''}>2 - Contribuinte isento</option>
            <option value="9" ${c.tipocontribuinte==9?'selected':''}>9 - Nao contribuinte</option>
          </select></div>` : campoForm('placa','Placa do veiculo', c.placa)}
      </div></div>
    <div class="secao"><h4>Endereco</h4>
      <div class="info-grid" style="gap:12px">
        ${campoForm('endereco','Endereco', c.endereco)}
        ${ehCliente ? campoForm('numero','Numero', c.numero, 'style="min-width:80px"') : ''}
        ${ehCliente ? campoForm('complemento','Complemento', c.complemento) : ''}
        ${campoForm('bairro','Bairro', c.bairro)}
        ${campoForm('cidade','Cidade', c.cidade)}
        ${campoForm('uf','UF', c.uf, 'maxlength="2" style="min-width:70px;text-transform:uppercase"')}
        ${campoForm('cep','CEP', c.cep, 'placeholder="00000-000"')}
        ${ehCliente ? campoForm('codmun','Cod. municipio (IBGE)', c.codmun) : ''}
      </div></div>
    <div class="secao"><h4>Contato</h4>
      <div class="info-grid" style="gap:12px">
        ${campoForm('fone','Telefone', c.fone)}
        ${campoForm('email','E-mail', c.email)}
        ${campoForm('contato','Pessoa de contato', c.contato)}
      </div></div>
    <div class="secao"><h4>Observacoes</h4>${campoForm('obs','', c.obs)}</div>
    ${blocoPreferencias}
    <div class="login-erro" id="formErro" style="display:none"></div>`;
  $('#modalAcoes').innerHTML = `
    ${c.id && SESSAO.admin && !cadFormRetorno ? `<button class="btn" style="background:var(--vermelho);margin-right:auto" onclick="excluirCadastro('${tipo}',${c.id},'${esc((c.nome||'').replace(/'/g,''))}')">Excluir</button>`:''}
    <button class="btn btn-claro" onclick="cancelarFormularioCadastro()">Cancelar</button>
    <button class="btn" onclick="salvarCadastro('${tipo}', ${c.id||'null'})">Salvar cadastro</button>`;
  $('#modalFundo').classList.add('aberto');
  let formularioAlterado=false;
  modalDescartarAlteracoes=()=>!formularioAlterado||confirm('Existem alterações não salvas. Deseja descartá-las?');
  document.querySelectorAll('#modalCorpo input,#modalCorpo select,#modalCorpo textarea').forEach(el=>{
    el.addEventListener('input',()=>formularioAlterado=true);
    el.addEventListener('change',()=>formularioAlterado=true);
  });
  aplicarMascarasCadastro();
  setTimeout(()=>$('#f_nome').focus(),50);
}function checaCnpj(inp){
  const d = (inp.value||'').replace(/\D/g,'');
  if(d.length===14){
    inp.value = d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5');
  }
}
async function excluirCadastro(tipo, id, nome){
  const rotulo = tipo==='clientes' ? 'o cliente' : 'a transportadora';
  if(!confirm(`EXCLUIR ${rotulo} "${nome}"?\n\nO cadastro some do OLV Fiscal no portal. Notas já emitidas não são afetadas.`)) return;
  try {
    const url = (tipo==='clientes'?'/api/clientes/excluir':'/api/transportadoras/excluir') + '?empresa=' + empresaAtual;
    await apiPost(url, {id});
    fecharModal(); carregarCadastro(tipo);
  } catch(e){ alert('Erro: '+e.message); }
}
function cancelarFormularioCadastro(){
  const retorno=cadFormRetorno;
  cadFormRetorno=null;
  modalDescartarAlteracoes=null;
  if(retorno){abrirDetalheCadastro(retorno.chave);return;}
  fecharModal();
}
async function salvarCadastro(tipo, id){
  const corpo = {id};
  ['nome','razao','cnpj','ie','endereco','numero','complemento','bairro','cidade','uf','cep','fone','email','contato','obs'].forEach(k=>{
    const el = $('#f_'+k); if(el) corpo[k] = el.value;
  });
  if(tipo==='clientes'){
    corpo.tipocontribuinte = $('#f_tipocontribuinte').value || null;
    const cm=$('#f_codmun'); if(cm) corpo.codmun = cm.value;
  } else {
    const pl=$('#f_placa'); if(pl) corpo.placa = pl.value;
  }
  try {
    const url = (tipo==='clientes'?'/api/clientes':'/api/transportadoras') + '?empresa=' + empresaAtual;
    const r = await apiPost(url, corpo);
    if(tipo==='clientes'){
      const caixas = [...document.querySelectorAll('.f-pref-transp')];
      if(caixas.length){
        await apiPost('/api/preferencias-transportadoras?empresa='+empresaAtual, {
          cliente_id:r.id, transportadoras:caixas.filter(x=>x.checked).map(x=>Number(x.value))
        });
      }
    } else {
      const global = $('#f_transp_global');
      if(global){
        await apiPost('/api/preferencias-transportadoras?empresa='+empresaAtual, {
          transportadora_id:r.id, global:global.checked
        });
      }
    }
    if(cadFormRetorno){
      cadFormRetorno=null;
      modalDescartarAlteracoes=null;
      await carregarCadastrosUnificados({preservarRolagem:true});
      fecharModal(true);
      alert('Cadastro salvo com sucesso.');
    }else{
      fecharModal(true);
      carregarCadastro(tipo);
    }
  } catch(e){
    $('#formErro').textContent = e.message;
    $('#formErro').style.display='block';
  }
}
/* ---------- Importar XML ---------- */
function pgImportar(){
  $('#pagina').innerHTML = `
    <div class="topo"><div><h1>Importar XML de nota recebida</h1><p>Selecione ou arraste o arquivo XML da NF-e — o sistema confere tudo antes de lançar</p></div></div>
    <div class="painel" style="padding:30px;text-align:center" id="areaSoltar">
      <div style="font-size:40px">📄</div>
      <p style="margin:10px 0;color:var(--cinza-600)">Arraste o arquivo XML aqui, ou</p>
      <button class="btn" onclick="$('#arqXml').click()">Escolher arquivo…</button>
      <input type="file" id="arqXml" accept=".xml" multiple style="display:none" onchange="enviarXmls(this.files)">
    </div>
    <div id="previewXml" style="margin-top:16px"></div>`;
  const area = $('#areaSoltar');
  area.addEventListener('dragover', e=>{ e.preventDefault(); area.style.borderColor='var(--azul)'; });
  area.addEventListener('dragleave', ()=>{ area.style.borderColor=''; });
  area.addEventListener('drop', e=>{ e.preventDefault(); area.style.borderColor=''; enviarXmls(e.dataTransfer.files); });
}
async function enviarXmls(files){
  $('#previewXml').innerHTML = '';
  for(const f of files){
    const fd = new FormData(); fd.append('arquivo', f);
    let p;
    try {
      const r = await fetch('/api/importar-xml?empresa='+empresaAtual, {method:'POST', body:fd});
      p = await r.json();
      if(!r.ok) throw new Error(p.erro || r.status);
    } catch(e){
      $('#previewXml').innerHTML += `<div class="painel" style="padding:16px;border-left:4px solid var(--vermelho)"><b>${esc(f.name)}</b> — ${esc(e.message)}</div>`;
      continue;
    }
    const podeImportar = !p.duplicada && p.dest_ok;
    $('#previewXml').innerHTML += `
      <div class="painel" style="margin-bottom:14px" id="prev_${p.token}">
        <h2>NF ${esc(p.numero)}/${esc(p.serie)} — ${esc(p.emitente)}
          ${p.duplicada?'<span class="badge b-cancelada">Já lançada</span>':'<span class="badge b-autorizada">Pronta para lançar</span>'}</h2>
        <div class="modal-corpo">
          <div class="info-grid">
            <div class="info-item"><div class="k">Data de emissão</div><div class="v">${esc(p.data)}</div></div>
            <div class="info-item"><div class="k">CNPJ emitente</div><div class="v mono">${esc(p.cnpj_emitente)}</div></div>
            <div class="info-item"><div class="k">Valor total</div><div class="v">${fmtMoeda(p.valor)}</div></div>
            <div class="info-item"><div class="k">CFOP de entrada</div><div class="v">${esc(p.cfop_entrada)}</div></div>
            <div class="info-item"><div class="k">Natureza</div><div class="v">${esc(p.natureza)}</div></div>
            <div class="info-item"><div class="k">Transportadora</div><div class="v">${esc(p.transportadora||'—')}</div></div>
          </div>
          ${p.avisos.map(a=>`<div class="aviso-leitura" style="margin-top:12px">⚠️ ${esc(a)}</div>`).join('')}
          <div class="secao" style="margin-top:14px"><h4>Itens (${p.qtd_itens})</h4>
            <table><thead><tr><th>Código</th><th>Descrição</th><th>NCM</th><th class="dir">Qtde</th><th class="dir">V. unit</th><th class="dir">V. total</th></tr></thead>
            <tbody>${p.itens.map(i=>`<tr style="cursor:default"><td class="mono">${esc(i.codigo)}</td><td>${esc(i.descricao)}</td><td>${esc(i.ncm)}</td><td class="dir">${i.quantidade.toLocaleString('pt-BR')}</td><td class="dir">${fmtMoeda(i.vlr_unit)}</td><td class="dir">${fmtMoeda(i.vlr_total)}</td></tr>`).join('')}</tbody></table>
          </div>
        </div>
        <div class="acoes">${podeImportar
          ? `<button class="btn" onclick="confirmarImport('${p.token}','${esc(p.numero)}')">Confirmar lançamento</button>`
          : `<button class="btn btn-claro" disabled>Não é possível lançar</button>`}</div>
      </div>`;
  }
}
async function confirmarImport(token, numero){
  try {
    const r = await apiPost('/api/importar-xml/confirmar', {token});
    $('#prev_'+token).innerHTML = `<div style="padding:20px;text-align:center">
      <div style="font-size:30px">✅</div>
      <b>Nota ${esc(r.numero)} lançada com sucesso!</b>
      <p style="color:var(--cinza-600);margin-top:6px">Já disponível em Notas de entrada. O XML foi guardado na pasta da empresa.</p></div>`;
  } catch(e){ alert('Erro ao lançar: ' + e.message); }
}

/* ---------- Emissão de devolução (assistente) ---------- */
let dev = {};
function devTemReservaTemporaria(){
  return !!(dev && dev.romaneio_id && !dev.rascunho_id);
}
async function cancelarReservaTemporaria(){
  if(!devTemReservaTemporaria()) return null;
  const romaneioId = dev.romaneio_id;
  const r = await apiPost(
    '/api/romaneio/cancelar?empresa='+encodeURIComponent(empresaAtual),
    {romaneio_id:romaneioId}
  );
  if(devTemReservaTemporaria() && dev.romaneio_id===romaneioId){
    dev.romaneio_id = null;
  }
  return r;
}
function cancelarReservaTemporariaBestEffort(){
  if(!devTemReservaTemporaria()) return;
  fetch('/api/romaneio/cancelar?empresa='+encodeURIComponent(empresaAtual),{
    method:'POST',
    headers:{
      'Content-Type':'application/json',
      'X-SIC-CSRF':(window.SESSAO&&window.SESSAO.csrf_token)||''
    },
    credentials:'same-origin',
    keepalive:true,
    body:JSON.stringify({romaneio_id:dev.romaneio_id})
  }).catch(()=>{});
}
window.addEventListener('pagehide',cancelarReservaTemporariaBestEffort);

async function pgDevolucao(){
  try {
    await cancelarReservaTemporaria();
  } catch(e) {
    alert('Não foi possível liberar a reserva temporária: '+e.message);
    return;
  }
  dev={};
  $('#pagina').innerHTML=`<div class="topo"><div><h1>Nova nota de devolução</h1><p>Escolha como deseja iniciar a nota. Nenhuma nota é transmitida automaticamente.</p></div></div><div class="painel"><div class="modal-corpo"><div class="secao"><h4>Próxima NF-e</h4><div id="devProximaNota" class="vazio">Carregando...</div></div><div class="secao"><h4>Como deseja preencher a nota?</h4><div class="acoes" style="justify-content:flex-start;flex-wrap:wrap"><button class="btn" onclick="devIniciarManual()">Preencher manualmente</button><button class="btn btn-claro" onclick="devImportarRomaneio()">Importar romaneio</button><button class="btn btn-claro" onclick="devImportarOneDrive()">Importar do OneDrive</button></div></div></div></div>`;
  try{
    const p = await api('/api/devolucao/proxima?empresa='+empresaAtual);
    if(!$('#devProximaNota'))return;
    $('#devProximaNota').className = '';
    $('#devProximaNota').innerHTML = `<div class="cards"><div class="card ${p.alerta?'alerta-atencao':''}"><div class="num">${esc(p.proxima_nfe)} / série ${esc(p.serie)}</div><div class="desc">Sugestão local da próxima NF-e — editável na conferência final</div></div></div>${p.alerta?`<div class="aviso-leitura">${esc(p.alerta.mensagem)}</div>`:''}`;
    if(p.perfil_retorno) $('#devProximaNota').insertAdjacentHTML('beforeend','<div class="aviso-leitura"><b>Retorno de conserto da LIVION:</b> CRT 3, ICMS suspenso (CST 50), IPI 53, PIS/COFINS 49 e sem pagamento. Informe a chave da nota de origem. Vendas continuam no ERP.</div>');
  }catch(e){
    if(!$('#devProximaNota'))return;
    $('#devProximaNota').className = 'aviso-leitura';
    $('#devProximaNota').textContent = 'Não foi possível carregar a próxima NF-e: '+e.message;
  }
}
function devIniciarManual(){dev={passo:1};$('#pagina').innerHTML=`<div class="topo"><div><h1>Emitir NF-e de devolucao</h1><p>Passo a passo guiado - nada e transmitido sem sua confirmacao final</p></div></div><div id="devPassos"></div>`;devPasso1();}
function devImportarRomaneio(){
  dev={modo:'romaneio',arquivoSelecionado:null};

  $('#pagina').innerHTML=`
    <div class="topo">
      <div>
        <h1>Importar romaneio</h1>
        <p>O arquivo será analisado antes de criar o rascunho.</p>
      </div>
    </div>

    <div class="painel">
      <h2>Etapa 1 de 5 — Arquivo selecionado</h2>

      <div class="modal-corpo">
        <div id="romAreaSoltar"
             tabindex="0"
             role="button"
             aria-label="Selecionar ou arrastar arquivo de romaneio"
             style="padding:30px;text-align:center;border:2px dashed #b9c5d6;border-radius:10px;cursor:pointer;transition:.15s ease">

          <div style="font-size:42px">📊</div>

          <p style="margin:10px 0;color:var(--cinza-600)">
            Arraste o romaneio para esta área, ou
          </p>

          <button type="button" class="btn" id="romEscolherArquivo">
            Escolher arquivo…
          </button>

          <input id="romArquivo"
                 type="file"
                 accept=".xlsx"
                 style="display:none">

          <div id="romArquivoNome"
               style="margin-top:12px;font-size:13px;color:var(--cinza-600)">
            Nenhum arquivo selecionado.
          </div>
        </div>

        <div style="font-size:12px;color:var(--cinza-400);margin-top:8px">
          Aceita arquivo .xlsx de até 10 MB.
        </div>
      </div>

      <div class="acoes">
        <button class="btn btn-claro" onclick="pgDevolucao()">Cancelar</button>
        <button class="btn" id="romAnalisar" onclick="devAnalisarRomaneio()">Analisar romaneio</button>
      </div>
    </div>`;

  const area=$('#romAreaSoltar');
  const input=$('#romArquivo');
  const escolher=$('#romEscolherArquivo');
  const nome=$('#romArquivoNome');

  function selecionarArquivo(files){
    const arquivo=files&&files[0];

    if(!arquivo) return;

    if(!/\.xlsx$/i.test(arquivo.name)){
      alert('Selecione um arquivo de romaneio no formato .xlsx.');
      return;
    }

    if(arquivo.size>10*1024*1024){
      alert('O arquivo ultrapassa o limite de 10 MB.');
      return;
    }

    dev.arquivoSelecionado=arquivo;
    dev.mapeamentoRomaneio=null;
    nome.textContent=arquivo.name;
    area.style.borderColor='var(--azul)';
    area.style.background='var(--azul-claro)';
  }

  escolher.addEventListener('click',e=>{
    e.stopPropagation();
    input.click();
  });

  area.addEventListener('click',e=>{
    if(e.target!==escolher) input.click();
  });

  area.addEventListener('keydown',e=>{
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault();
      input.click();
    }
  });

  input.addEventListener('change',()=>{
    selecionarArquivo(input.files);
  });

  area.addEventListener('dragenter',e=>{
    e.preventDefault();
    area.style.borderColor='var(--azul)';
    area.style.background='var(--azul-claro)';
  });

  area.addEventListener('dragover',e=>{
    e.preventDefault();
    e.dataTransfer.dropEffect='copy';
    area.style.borderColor='var(--azul)';
    area.style.background='var(--azul-claro)';
  });

  area.addEventListener('dragleave',e=>{
    if(!area.contains(e.relatedTarget)&&!dev.arquivoSelecionado){
      area.style.borderColor='#b9c5d6';
      area.style.background='';
    }
  });

  area.addEventListener('drop',e=>{
    e.preventDefault();
    selecionarArquivo(e.dataTransfer.files);
  });
}
async function devAnalisarRomaneio(){
  if(dev.analisandoRomaneio) return;
  const f=dev.arquivoSelecionado||($('#romArquivo')&&$('#romArquivo').files[0]);
  if(!f){alert('Selecione o arquivo do romaneio.');return;}
  dev.arquivoSelecionado=f;dev.analisandoRomaneio=true;
  const state=dev,fd=new FormData();
  if(state.oneDrive)fd.append('onedrive',JSON.stringify(state.oneDrive));
  else fd.append('arquivo',f);
  if(dev.mapeamentoRomaneio) fd.append('mapeamento',JSON.stringify(dev.mapeamentoRomaneio));
  const botao=$('#romConfirmarColunas')||$('#romAnalisar')||$('#romDriveAtualizar');
  const textoBotao=botao?botao.textContent:'';
  if(botao){botao.disabled=true;botao.textContent='Analisando romaneio...';}
  try{
    const resp=await requisicaoComPrazo('/api/romaneio/analisar?empresa='+encodeURIComponent(empresaAtual),{method:'POST',body:fd},90000);
    if(state!==dev||(botao&&!botao.isConnected))return;
    if(resp.status===422){
      const r=await resp.json();
      if(r.mapeamento){devMostrarColunasRomaneio(r.mapeamento);return;}
      throw new Error(r.erro||'Não foi possível reconhecer as colunas.');
    }
    const r=await respostaApi(resp);
    dev.linhaRomaneio=r.resumo.linha_cabecalho;
    devMostraResultadoRomaneio(r);
  }catch(e){
    if(state!==dev||(botao&&!botao.isConnected))return;
    if(state.oneDrive&&$('#romDriveStatus'))throw e;
    alert('Erro ao analisar romaneio: '+e.message);
  }
  finally{state.analisandoRomaneio=false;if(botao&&botao.isConnected){botao.disabled=false;botao.textContent=textoBotao;}}
}
function devMostrarColunasRomaneio(m){
  dev.propostaColunas=m;
  const campos=[['nf','NF de origem *','Selecione a nota do cliente'],['part_number','Part Number / PN *','Selecione o PN'],['quantidade','Quantidade','Uma peça por linha'],['caixa','Caixa / volume','Não utilizar'],['status_peca','Status da peça','Não utilizar']];
  const escolhas=campos.map(([campo,rotulo,vazio])=>`<div class="campo"><label for="romCol_${campo}">${rotulo}</label><select id="romCol_${campo}"><option value="">${vazio}</option>${m.colunas.map(c=>`<option value="${c.numero}" ${m.campos[campo]===c.numero?'selected':''}>${esc(c.letra+' — '+(c.titulo||'Sem título')+(c.exemplo?' (ex.: '+c.exemplo.slice(0,70)+')':''))}</option>`).join('')}</select></div>`).join('');
  $('#pagina').innerHTML=`<div class="topo"><div><h1>Confira as colunas do romaneio</h1><p>${esc(dev.arquivoSelecionado.name)}</p></div></div><div class="painel"><div class="modal-corpo"><p>Indique quais colunas contêm a nota de origem e o Part Number. Se houver uma coluna de quantidade, selecione-a. Sem essa coluna, cada linha representa uma peça.</p><div class="info-grid"><div class="campo"><label for="romLinhaCabecalho">Linha dos cabeçalhos</label><input type="number" id="romLinhaCabecalho" min="1" max="${m.total_linhas}" value="${m.linha_cabecalho}"></div><div class="campo"><label>&nbsp;</label><button class="btn btn-claro" onclick="devReverColunasRomaneio()">Ler esta linha</button></div></div><div class="info-grid" style="margin-top:16px">${escolhas}</div><p style="font-size:12px">A nota de origem é a nota recebida do cliente. A seleção vale para este arquivo e não altera a planilha.</p></div><div class="acoes"><button class="btn btn-claro" onclick="${dev.oneDrive?'devImportarOneDrive()':'devImportarRomaneio()'}">Trocar arquivo</button><button class="btn" id="romConfirmarColunas" onclick="devConfirmarColunasRomaneio()">Confirmar colunas e analisar</button></div></div>`;
}
async function devReverColunasRomaneio(){
  const el=$('#romLinhaCabecalho');
  const linha=el?Number(el.value):dev.linhaRomaneio;
  if(!Number.isInteger(linha)||linha<1){alert('Informe a linha dos cabeçalhos.');return;}
  dev.mapeamentoRomaneio={linha_cabecalho:linha,revisar:true};
  await devAnalisarRomaneio();
}
async function devConfirmarColunasRomaneio(){
  if(Number($('#romLinhaCabecalho').value)!==dev.propostaColunas.linha_cabecalho){alert('Clique em "Ler esta linha" para atualizar os cabeçalhos antes de confirmar.');return;}
  const campos={},usadas=new Set();
  for(const campo of ['nf','part_number','quantidade','caixa','status_peca']){
    const v=$('#romCol_'+campo).value;campos[campo]=v?Number(v):null;
    if(!v&&(campo==='nf'||campo==='part_number')){alert('Selecione a NF de origem e o Part Number.');return;}
    if(v&&usadas.has(v)){alert('Cada campo precisa usar uma coluna diferente.');return;}
    if(v)usadas.add(v);
  }
  dev.mapeamentoRomaneio={linha_cabecalho:dev.propostaColunas.linha_cabecalho,campos};
  await devAnalisarRomaneio();
}
function devMostraResultadoRomaneio(r){
  const x=r.resumo,e=r.emissao,saldos=new Map((e.saldos||[]).map(s=>[String(s.numero),s]));
  const linhas=x.notas.map(n=>{
    const s=saldos.get(String(n.numero))||{};
    let situacao='<span class="badge b-autorizada">Disponivel</span>';
    if(s.situacao==='sem_saldo')situacao='<span class="badge b-rejeitada">Sem saldo</span>';
    else if(s.situacao==='indeterminado')situacao='<span class="badge b-rejeitada">Revisar saldo</span>';
    else if(s.situacao==='parcial')situacao='<span class="badge b-pendente">Saldo parcial</span>';
    const detalhe=s.original===undefined?'--':
      `Original: ${s.original} | Devolvida: ${s.devolvida} | Rascunhos: ${s.rascunhos} | Disponivel: ${s.disponivel}`;
    return `<tr><td><b>${esc(n.numero)}</b></td><td>${esc(n.status)}</td><td class="dir">${n.quantidade}</td><td>${n.part_numbers.map(p=>esc(p.part_number)+' ('+p.quantidade+')').join(', ')}</td><td>${esc(detalhe)}</td><td>${situacao}</td></tr>`;
  }).join('');
  const avisos=[...new Set([...(x.avisos||[]),...(e.avisos||[])])];
  const reservaTemporaria='<div class="aviso-leitura">As peças ficarão temporariamente reservadas até salvar o rascunho ou cancelar.</div>';
  const revisao=e.requer_revisao?`<label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px"><input id="romRevisaoSaldo" type="checkbox" onchange="document.getElementById('btnCriarRascunhoRomaneio').disabled=!this.checked"><span>Revisei as notas sem saldo e quero continuar somente com as notas que possuem saldo.</span></label>`:'';
  const botao=r.pode_criar?`<button id="btnCriarRascunhoRomaneio" class="btn" data-token="${esc(r.token)}" onclick="devCriarRascunhoRomaneio(this,${r.duplicado?'true':'false'})" ${e.requer_revisao?'disabled':''}>Próximo</button>`:'<button class="btn" disabled>Próximo</button>';
  $('#pagina').innerHTML=`<div class="topo"><div><h1>Resultado da importacao</h1><p>Passo 1 de 3 — Confira o romaneio importado</p></div></div><div class="painel"><div class="modal-corpo"><div class="info-grid"><div class="info-item"><div class="k">Arquivo</div><div class="v">${esc(r.arquivo)}</div></div><div class="info-item"><div class="k">Notas de origem</div><div class="v">${x.notas.length}</div></div><div class="info-item"><div class="k">Pecas</div><div class="v">${x.total_pecas}</div></div><div class="info-item"><div class="k">Volumes</div><div class="v">${x.volumes}</div></div><div class="info-item"><div class="k">Peso bruto</div><div class="v">${x.peso} kg</div></div></div><div class="secao"><h4>Notas encontradas</h4><table><thead><tr><th>NF de origem</th><th>Status</th><th class="dir">Pecas</th><th>Part Numbers</th><th>Saldo calculado</th><th>Situacao</th></tr></thead><tbody>${linhas}</tbody></table></div>${avisos.length?`<div class="aviso-leitura">${avisos.map(esc).join('<br>')}</div>`:''}${e.criticos.length?`<div class="aviso-leitura" style="border-color:#fecaca;background:#fef2f2;color:#b91c1c"><b>Pendencias que impedem criar o rascunho</b><br>${e.criticos.map(esc).join('<br>')}</div>`:''}${r.duplicado?`<div class="aviso-leitura"><b>Este romaneio ja foi importado.</b><br>Data: ${esc(r.duplicado.data)} | Usuario: ${esc(r.duplicado.usuario)} | Status: ${esc(r.duplicado.status)}</div>`:''}${reservaTemporaria}${revisao}</div><div class="acoes"><button class="btn btn-claro" onclick="${dev.oneDrive?'devImportarOneDrive()':'devImportarRomaneio()'}">Trocar arquivo</button><button class="btn btn-claro" onclick="devReverColunasRomaneio()">Conferir colunas</button><button class="btn btn-claro" onclick="pgDevolucao()">Cancelar</button>${botao}</div></div>`;
}
async function devCriarRascunhoRomaneio(botao,duplicado){
  const token=(botao&&botao.dataset&&botao.dataset.token)||'';

  if(!token){
    alert('A analise do romaneio nao esta mais disponivel. Analise o arquivo novamente.');
    return;
  }

  if(
    duplicado &&
    !confirm(
      'Este romaneio ja foi importado. Deseja iniciar outra revisao? ' +
      'Nenhum saldo sera baixado ate a autorizacao.'
    )
  ){
    return;
  }

  const revisao=$('#romRevisaoSaldo');
  const rotulo=botao.textContent;
  let romaneioIdCriado=null;

  botao.disabled=true;
  botao.textContent='Avançando...';

  try{
    const r=await apiPost(
      '/api/romaneio/criar-rascunho?empresa='+encodeURIComponent(empresaAtual),
      {
        token,
        forcar:duplicado,
        confirmar_omissoes:!!(revisao&&revisao.checked)
      }
    );

    if(!r||!r.emissao||!r.romaneio_id){
      throw new Error('O servidor nao confirmou a preparacao do romaneio.');
    }

    romaneioIdCriado=r.romaneio_id;

    const e=r.emissao;

    if(!e.dest){
      throw new Error('O servidor nao retornou os dados do destinatario.');
    }

    if(!Array.isArray(e.itens)||!e.itens.length){
      throw new Error('O servidor nao retornou os itens do romaneio.');
    }

    dev={
      importado:true,
      romaneio_id:r.romaneio_id,
      arquivoRomaneio:r.arquivo||'',
      cliente:{
        cnpj:e.dest.cnpj,
        nome:e.dest.nome
      },
      multi:{
        dest:e.dest,
        notas:e.notas||[]
      },
      itens:e.itens,
      porNota:e.por_nota||{},
      volumes:e.volumes||{},
      infcpl_sugerida:e.infcpl_sugerida||'',
      importAvisos:e.avisos||[]
    };

    /*
      É obrigatório aguardar esta função.
      Sem await, erros na montagem da tela não entram no catch
      e deixam as reservas do romaneio presas no banco.
    */
    const paginaRomaneio=$('#pagina');

    if(!paginaRomaneio){
      throw new Error('A area principal da tela nao foi encontrada.');
    }

    paginaRomaneio.innerHTML=
      '<div id="devPassos">'+
        '<div class="painel">'+
          '<div class="vazio">Preparando conferencia do romaneio...</div>'+
        '</div>'+
      '</div>';

    await devPassoItens();

  }catch(e){
    console.error('Erro ao preparar tela do romaneio:',e);

    let mensagem=e&&e.message
      ? e.message
      : String(e||'Erro desconhecido.');

    if(romaneioIdCriado){
      try{
        await apiPost(
          '/api/romaneio/cancelar?empresa='+encodeURIComponent(empresaAtual),
          {romaneio_id:romaneioIdCriado}
        );

        mensagem+=
          '\n\nA reserva temporaria das pecas foi cancelada automaticamente. '+
          'O romaneio pode ser analisado novamente.';

        dev={};

      }catch(erroCancelamento){
        console.error(
          'Erro ao cancelar reserva temporaria do romaneio:',
          erroCancelamento
        );

        mensagem+=
          '\n\nATENCAO: o sistema nao conseguiu cancelar automaticamente '+
          'a reserva temporaria. Nao tente importar novamente antes de revisar o banco.';
      }
    }

    alert('Nao foi possivel abrir a conferencia do romaneio:\n\n'+mensagem);

    if(botao&&botao.isConnected){
      botao.disabled=!!(revisao&&!revisao.checked);
      botao.textContent=rotulo;
    }
  }
}
async function cancelarImportacaoRomaneio(){
  if(!confirm('Cancelar e descartar esta importacao?')) return;
  try {
    await cancelarReservaTemporaria();
  } catch(e) {
    alert('Erro ao cancelar: '+e.message);
    return;
  }
  await pgDevolucao();
}
async function devPasso1(){
  $('#devPassos').innerHTML = `
    <div class="painel"><h2>Passo 1 de 5 — Escolha o cliente</h2>
      <div style="padding:14px 16px">
        <input type="search" id="devBuscaCli" placeholder="Digite o nome ou CNPJ do cliente…" style="width:100%">
      </div>
      <div id="devLista" class="vazio">Carregando…</div></div>`;
  let timer;
  $('#devBuscaCli').addEventListener('input', ()=>{ clearTimeout(timer); timer = setTimeout(devCarregaClientes, 300); });
  devCarregaClientes();
}
async function devCarregaClientes(){
  const q = $('#devBuscaCli') ? $('#devBuscaCli').value : '';
  const dados = await api('/api/devolucao/clientes?q='+encodeURIComponent(q));
  $('#devLista').className='';
  if(!dados.length){ $('#devLista').innerHTML = '<div class="vazio">Nenhum cliente encontrado.</div>'; return; }
  $('#devLista').innerHTML = `<table><thead><tr><th>Cliente</th><th>CNPJ</th><th class="dir">Notas de entrada</th></tr></thead>
    <tbody>${dados.map(c=>`<tr onclick="devEscolheCliente('${esc(c.cnpj)}','${esc((c.nome||'').replace(/'/g,''))}')">
      <td><b>${esc(c.nome)}</b></td><td class="mono">${esc(c.cnpj)}</td><td class="dir">${c.qtd_notas}</td></tr>`).join('')}</tbody></table>`;
}
async function devEscolheCliente(cnpj, nome){
  dev.cliente = {cnpj, nome};
  dev.selecionadas = new Set();
  $('#devPassos').innerHTML = `
    <div class="painel"><h2>Passo 2 de 5 — Notas de <span style="color:var(--azul)">${esc(nome)}</span></h2>
      <div style="padding:12px 16px;display:flex;gap:10px;align-items:end;flex-wrap:wrap">
        <div class="campo"><label>Nº da nota</label><input type="search" id="devBuscaNota" style="min-width:120px" oninput="devMostraNotasCliente()"></div>
        <div class="campo"><label>Natureza</label><input type="search" id="devFNat" style="min-width:140px" oninput="devMostraNotasCliente()"></div>
        <div class="campo"><label>De</label><input type="date" id="devFDe" onchange="devMostraNotasCliente()"></div>
        <div class="campo"><label>Até</label><input type="date" id="devFAte" onchange="devMostraNotasCliente()"></div>
        <div class="campo"><label>Valor mín.</label><input type="number" id="devFVmin" style="min-width:90px" oninput="devMostraNotasCliente()"></div>
        <div class="campo"><label>Valor máx.</label><input type="number" id="devFVmax" style="min-width:90px" oninput="devMostraNotasCliente()"></div>
        <div class="campo"><label>Situação</label><select id="devFStatus" onchange="devMostraNotasCliente()">
          <option value="pendencia" selected>Com saldo a devolver</option>
          <option value="pendente">Aguardando devolução</option>
          <option value="parcial">Parciais</option>
          <option value="devolvida">Devolvidas</option>
          <option value="">Todas</option></select></div>
        <a onclick="devPasso1()" style="color:var(--azul);cursor:pointer;font-size:13px;margin-left:auto">← trocar cliente</a>
      </div>
      <div id="devListaNotas" class="vazio">Carregando…</div>
      <div class="acoes" id="devBtnContinuar"></div></div>`;
  dev.notasCliente = await api('/api/devolucao/notas-cliente?cnpj='+encodeURIComponent(cnpj));
  devMostraNotasCliente();
}
function devStatusNota(n){
  if(!n.devolucao) return 'pendente';
  return n.devolucao.tipo==='total' ? 'devolvida' : 'parcial';
}
function devMostraNotasCliente(){
  const q = ($('#devBuscaNota').value||'').trim();
  const fNat = ($('#devFNat').value||'').trim().toLowerCase();
  const fDe = $('#devFDe').value, fAte = $('#devFAte').value;
  const vMin = parseFloat($('#devFVmin').value), vMax = parseFloat($('#devFVmax').value);
  const fStatus = $('#devFStatus').value;
  const dataISO = d => { const p=(d||'').split('/'); return p.length===3 ? p[2]+'-'+p[1]+'-'+p[0] : ''; };
  let lista = dev.notasCliente.filter(n=>{
    const st = devStatusNota(n);
    if(fStatus==='pendencia' && st==='devolvida') return false;
    if(fStatus && fStatus!=='pendencia' && st!==fStatus) return false;
    if(q && !(n.numero||'').includes(q)) return false;
    if(fNat && !(n.natureza||'').toLowerCase().includes(fNat)) return false;
    if(fDe && dataISO(n.data) < fDe) return false;
    if(fAte && dataISO(n.data) > fAte) return false;
    if(!isNaN(vMin) && n.valor < vMin) return false;
    if(!isNaN(vMax) && n.valor > vMax) return false;
    return true;
  });
  dev.listaAtual = lista;
  $('#devListaNotas').className='';
  if(!lista.length){ $('#devListaNotas').innerHTML = '<div class="vazio">Nenhuma nota nesse filtro.</div>'; atualizaBotaoContinuar(); return; }
  const badgeDev = n => !n.devolucao
    ? '<span class="badge b-outra">Aguardando devolução</span>'
    : n.devolucao.tipo==='total'
      ? `<span class="badge b-autorizada">Devolvida${n.devolucao.rastreada?(n.devolucao.ajuste?' (ajuste)':''):' (NF '+esc(n.devolucao.nf_devolucao)+')'}</span>`
      : n.devolucao.rastreada
        ? `<span class="badge b-manual">Parcial — saldo ${(n.devolucao.saldo||0).toLocaleString('pt-BR')} un.</span>`
        : `<span class="badge b-manual">Parcial antiga (NF ${esc(n.devolucao.nf_devolucao)}) — conferir</span>`;
  const acaoDev = n => {
    const st = devStatusNota(n);
    const podeAjustar = SESSAO.admin ||
      (SESSAO.permissoes && SESSAO.permissoes.ajustar_saldo_devolucao);

    if(st!=='devolvida' && podeAjustar)
      return `<a onclick="event.stopPropagation();marcarDevolvida(${n.id},'${esc(n.numero)}')" style="color:var(--verde);cursor:pointer;font-size:12px" title="Zera o saldo desta nota (corrige históricos antigos)">✓ marcar devolvida</a>`;

    if(n.devolucao && n.devolucao.ajuste && podeAjustar)
      return `<a onclick="event.stopPropagation();desfazerAjuste('${esc(n.numero)}')" style="color:var(--cinza-400);cursor:pointer;font-size:12px">desfazer ajuste</a>`;

    return '';
  };
  $('#devListaNotas').innerHTML = `<table><thead><tr><th style="width:36px"></th><th>Nº</th><th>Data</th><th>Natureza</th><th class="dir">Valor</th><th>Situação da devolução</th><th></th></tr></thead>
    <tbody>${lista.map(n=>{
      const marcada = dev.selecionadas.has(n.id);
      return `<tr onclick="devToggleNota(${n.id})" style="${marcada?'background:var(--azul-claro)':''}">
        <td><input type="checkbox" ${marcada?'checked':''} onclick="event.stopPropagation();devToggleNota(${n.id})"></td>
        <td><b>${esc(n.numero)}</b></td><td>${esc(n.data)}</td><td>${esc((n.natureza||'').slice(0,28))}</td>
        <td class="dir">${fmtMoeda(n.valor)}</td><td>${badgeDev(n)}</td><td>${acaoDev(n)}</td></tr>`;
    }).join('')}</tbody></table>
    <div style="padding:10px 14px;color:var(--cinza-400);font-size:12px">${lista.length} nota(s) — clique nos títulos das colunas para ordenar; clique nas linhas para selecionar</div>`;
  atualizaBotaoContinuar();
}
async function marcarDevolvida(id, numero){
  if(!confirm(`Marcar a nota ${numero} como TOTALMENTE devolvida?\nIsso zera o saldo dela (dá para desfazer depois).`)) return;
  try {
    await apiPost('/api/devolucao/marcar-devolvida?empresa='+empresaAtual, {id});
    dev.notasCliente = await api('/api/devolucao/notas-cliente?cnpj='+encodeURIComponent(dev.cliente.cnpj));
    devMostraNotasCliente();
  } catch(e){ alert('Erro: '+e.message); }
}
async function desfazerAjuste(numero){
  if(!confirm(`Desfazer o ajuste manual da nota ${numero}? O saldo original volta.`)) return;
  try {
    await apiPost('/api/devolucao/desfazer-ajuste?empresa='+empresaAtual, {numero});
    dev.notasCliente = await api('/api/devolucao/notas-cliente?cnpj='+encodeURIComponent(dev.cliente.cnpj));
    devMostraNotasCliente();
  } catch(e){ alert('Erro: '+e.message); }
}
function devToggleNota(id){
  if(dev.selecionadas.has(id)) dev.selecionadas.delete(id); else dev.selecionadas.add(id);
  devMostraNotasCliente();
}
function atualizaBotaoContinuar(){
  const n = dev.selecionadas ? dev.selecionadas.size : 0;
  $('#devBtnContinuar').innerHTML = n
    ? `<button class="btn" onclick="devPassoItens()">Continuar com ${n} nota(s) selecionada(s) →</button>` : '';
}
function devPartNumberImportado(i){const d=(i.descricao||'').split(/\s+-\s+|,/)[0].trim();return d||i.codigo||'';}
function devCampoImportado(id,rotulo,valor,extra=''){return `<div class="campo"><label>${rotulo}</label><input id="${id}" value="${esc(valor||'')}" ${extra}></div>`;}
function devAtualizaNaturezaImportada(){const o=$('#devNat').selectedOptions[0],cfop=o&&o.value?o.dataset.cfop:'';$('#impCfop').value=cfop;document.querySelectorAll('[data-cfop-item]').forEach(el=>el.textContent=cfop||'A definir');devAtualizaPendenciasImportadas();}
function devAtualizaTransportadoraImportada(){const ix=$('#devTransp').value,t=ix===''?null:dev.transps[ix];$('#impTrCnpj').value=t?t.cnpj||'':'';$('#impTrIe').value=t?t.ie||'':'';$('#impTrEnd').value=t?t.endereco||'':'';$('#impTrCidade').value=t?t.cidade||'':'';$('#impTrUf').value=t?t.uf||'':'';devAtualizaPendenciasImportadas();}
function devTemTextoSuspensao(){const el=$('#devInfcpl');return !!(el&&/suspens[aã]o do icms/i.test(el.value||''));}
function devAtualizaDestaquesObrigatorios(){[['devNat',!!($('#devNat')&&$('#devNat').value)],['devTransp',!!($('#devTransp')&&$('#devTransp').value)],['devFrete',!!($('#devFrete')&&$('#devFrete').value)]].forEach(([id,ok])=>{const el=$('#'+id);if(!el)return;const campo=el.closest('.campo');if(campo){campo.classList.add('campo-destaque');campo.classList.toggle('preenchido',ok);}if(!el.dataset.destaqueLigado){el.addEventListener('change',devAtualizaDestaquesObrigatorios);el.dataset.destaqueLigado='1';}});const obs=$('#devInfcpl');if(obs&&!obs.dataset.destaqueLigado){obs.addEventListener('input',devAtualizaDestaquesObrigatorios);obs.dataset.destaqueLigado='1';}const botao=document.querySelector('button[onclick="devMsgAuto()"]');if(botao){botao.id='devBtnSuspensao';botao.classList.add('btn-destaque');botao.classList.toggle('preenchido',devTemTextoSuspensao());}}
function devAtualizaPendenciasImportadas(){const p=[];if(!$('#devNat').value)p.push('natureza da operacao');if(!$('#devTransp').value)p.push('transportadora');if(!$('#devFrete').value)p.push('frete por conta');if(!devTemTextoSuspensao())p.push('texto da suspensao do ICMS');$('#impPendencias').textContent=p.length?'Para continuar, preencha '+p.join(', ')+'.':'Campos obrigatorios preenchidos. Confira os dados antes de continuar.';devAtualizaDestaquesObrigatorios();}
function devRecalculaImportado(){let t=0,q=0;dev.itens.forEach((i,x)=>{const a=Number($('#impq'+x).value||0),u=Number($('#impunit'+x).value||0),v=Math.round(a*u*100)/100;q+=a;t+=v;$('#imptotal'+x).textContent=fmtMoeda(v);});$('#impQtdTotal').textContent=q.toLocaleString('pt-BR');$('#impTotalProdutos').textContent=fmtMoeda(Math.round(t*100)/100);$('#impValorNota').textContent=fmtMoeda(Math.round(t*100)/100);}
function devSincronizarImportado(validar){const itens=[];dev.itens.forEach((b,x)=>{const i={...b,codigo:$('#impcod'+x).value.trim(),descricao:$('#impdesc'+x).value.trim(),ncm:$('#impncm'+x).value.trim(),unidade:$('#impun'+x).value.trim(),quantidade:parseFloat($('#impq'+x).value||'0'),vlr_unit:parseFloat($('#impunit'+x).value||'0')};if(i.quantidade>0)itens.push(i);});if(validar){if(!itens.length)throw new Error('Informe ao menos um item com quantidade valida.');for(const i of itens)if(!i.codigo||!i.descricao||!i.ncm||!i.unidade||!i.vlr_unit)throw new Error('Preencha codigo, descricao, NCM, unidade e valor unitario de todos os itens.');}dev.itens=itens;return itens;}
function devAdicionarItemImportado(){devSincronizarImportado(false);dev.itens.push({codigo:'',descricao:'',ncm:'',unidade:'PC',quantidade:1,vlr_unit:0,origem:'0',numnfe_entrada:'MANUAL',status_romaneio:'MANUAL'});devPassoItensImportados();}
function devRemoverItemImportado(x){devSincronizarImportado(false);dev.itens.splice(x,1);devPassoItensImportados();}
function devLerFormularioImportado(){devSincronizarImportado(true);const d=dev.multi.dest;Object.assign(d,{nome:$('#impDestNome').value.trim(),cnpj:$('#impDestCnpj').value.trim(),ie:$('#impDestIe').value.trim(),endereco:$('#impDestEnd').value.trim(),numero_end:$('#impDestNumero').value.trim(),complemento:$('#impDestCompl').value.trim(),bairro:$('#impDestBairro').value.trim(),cidade:$('#impDestCidade').value.trim(),uf:$('#impDestUf').value.trim(),cep:$('#impDestCep').value.trim(),fone:$('#impDestFone').value.trim(),email:$('#impDestEmail').value.trim()});if(!d.nome||!d.cnpj||!d.endereco||!d.numero_end||!d.cidade||!d.uf||!d.cep)throw new Error('Complete os campos obrigatorios do destinatario.');dev.volumes={qvol:$('#devQvol').value,especie:$('#devEsp').value,marca:$('#impMarca').value,peso_l:$('#devPesoL').value,peso_b:$('#devPesoB').value};dev.data_emissao=$('#impDataEmi').value;dev.data_saida=$('#impDataSai').value;}
async function devPassoItensImportados(){let [nats,transps]=await Promise.all([api('/api/naturezas'),api('/api/devolucao/transportadoras?cnpj='+encodeURIComponent(dev.multi.dest.cnpj||''))]);nats=nats.filter(n=>/retorno|devolu|remessa/i.test(n.natureza)&&/^[56]/.test(n.cfop||''));dev.transps=transps;const d=dev.multi.dest,v=dev.volumes||{},hoje=new Date().toISOString().slice(0,10),notas=dev.multi.notas||[],notaResumo=notas.map(n=>`${n.numero_nokia||n.numero} (${n.status})`).join(', '),pn=new Set(dev.itens.map(devPartNumberImportado));const itens=dev.itens.map((i,x)=>`<tr><td>${x+1}</td><td><input id="impcod${x}" value="${esc(i.codigo||'')}"></td><td class="mono">${esc(devPartNumberImportado(i))}</td><td><input id="impdesc${x}" value="${esc(i.descricao||'')}"></td><td><input id="impncm${x}" value="${esc(i.ncm||'')}"></td><td>${empresaAtual==='livion'?'050':'400'}</td><td data-cfop-item>A definir</td><td><input id="impun${x}" value="${esc(i.unidade||'PC')}" style="width:58px"></td><td><input id="impq${x}" type="number" min="0" step="0.0001" value="${i.quantidade}" oninput="devRecalculaImportado()" style="width:82px"></td><td><input id="impunit${x}" type="number" min="0" step="0.01" value="${i.vlr_unit}" oninput="devRecalculaImportado()" style="width:92px"></td><td class="dir" id="imptotal${x}">${fmtMoeda(i.quantidade*i.vlr_unit)}</td><td>${esc(i.numnfe_entrada||'')}</td><td>${esc(i.status_romaneio||'MANUAL')}</td><td><button class="icon-btn" title="Remover item" onclick="devRemoverItemImportado(${x})">x</button></td></tr>`).join('');$('#devPassos').innerHTML=`<div class="topo"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><h1 style="margin:0">Nova nota de devolucao</h1><span class="badge b-rascunho">Pre-preenchida por importacao</span></div><p>Passo 2 de 3 — Confira os dados. Baixe o rascunho para revisar ou avance para emitir. <span class="badge b-rascunho">Rascunho</span></p></div><div class="painel"><div class="modal-corpo"><div class="secao"><h4>Resumo da importacao</h4><div class="info-grid"><div class="info-item"><div class="k">Arquivo</div><div class="v">${esc(dev.arquivoRomaneio||'Romaneio importado')}</div></div><div class="info-item"><div class="k">Notas de origem</div><div class="v">${notas.length} - ${esc(notaResumo)}</div></div><div class="info-item"><div class="k">Pecas</div><div class="v" id="impQtdTotal">${dev.itens.reduce((s,i)=>s+Number(i.quantidade||0),0)}</div></div><div class="info-item"><div class="k">Volumes / peso bruto</div><div class="v">${esc(v.qvol||'')} / ${esc(v.peso_b||'')} kg</div></div></div></div><div class="secao"><h4>1. Dados gerais</h4><div class="info-grid">${devCampoImportado('impNumero','Numero da nota','Sera gerado ao emitir','disabled')}${devCampoImportado('impSerie','Serie','001')}${devCampoImportado('impDataEmi','Data de emissao',hoje,'type="date"')}${devCampoImportado('impDataSai','Data de saida',hoje,'type="date"')}${devCampoImportado('impFinalidade','Finalidade','1 - NF-e normal','disabled')}<div class="campo"><label>Natureza da operacao *</label><select id="devNat" onchange="devAtualizaNaturezaImportada()"><option value="">Selecionar natureza da operacao</option>${nats.map(n=>`<option value="${n.id}" data-cfop="${esc(n.cfop)}" data-nat="${esc(n.natureza)}">${esc(n.natureza)} - CFOP ${esc(n.cfop)}</option>`).join('')}</select></div>${devCampoImportado('impCfop','CFOP','A definir','disabled')}</div><div style="font-size:12px;color:var(--cinza-400);margin-top:7px">A natureza permanece pendente para sua confirmacao.</div></div><div class="secao"><h4>2. Destinatario</h4><div class="info-grid">${devCampoImportado('impDestNome','Razao social *',d.nome)}${devCampoImportado('impDestCnpj','CNPJ *',d.cnpj)}${devCampoImportado('impDestIe','Inscricao estadual',d.ie)}${devCampoImportado('impDestEnd','Endereco *',d.endereco)}${devCampoImportado('impDestNumero','Numero *',d.numero_end)}${devCampoImportado('impDestCompl','Complemento',d.complemento)}${devCampoImportado('impDestBairro','Bairro',d.bairro)}${devCampoImportado('impDestCidade','Municipio *',d.cidade)}${devCampoImportado('impDestUf','UF *',d.uf)}${devCampoImportado('impDestCep','CEP *',d.cep)}${devCampoImportado('impDestFone','Telefone',d.fone)}${devCampoImportado('impDestEmail','E-mail',d.email)}</div></div><div class="secao"><h4>3. Itens da devolucao</h4><div style="font-size:12px;color:var(--cinza-400);margin-bottom:8px">${dev.itens.reduce((s,i)=>s+Number(i.quantidade||0),0)} pecas - ${pn.size} Part Numbers - notas de origem ${esc(notaResumo)}</div><div style="overflow:auto"><table><thead><tr><th>#</th><th>Codigo</th><th>Part Number</th><th>Descricao</th><th>NCM</th><th>CST / CSOSN</th><th>CFOP</th><th>Un.</th><th>Qtde</th><th>V. unit.</th><th class="dir">Total</th><th>NF origem</th><th>Status</th><th></th></tr></thead><tbody>${itens}</tbody></table></div><div class="acoes" style="justify-content:flex-start"><button class="btn btn-claro" onclick="devAdicionarItemImportado()">Adicionar item</button></div></div><div class="secao"><h4>4. Volumes e peso</h4><div class="info-grid">${devCampoImportado('devQvol','Quantidade de volumes *',v.qvol,'type="number" min="0"')}${devCampoImportado('devEsp','Especie',v.especie||'CAIXA')}${devCampoImportado('impMarca','Marca',v.marca)}${devCampoImportado('devPesoB','Peso bruto (kg) *',v.peso_b)}${devCampoImportado('devPesoL','Peso liquido (kg)',v.peso_l)}</div><div style="font-size:12px;color:var(--cinza-400);margin-top:7px">Dados importados da aba 01 Pesagem v2.</div></div><div class="secao"><h4>5. Transportadora</h4><div class="info-grid"><div class="campo"><label>Selecionar transportadora *</label><select id="devTransp" onchange="devAtualizaTransportadoraImportada()"><option value="">Selecionar transportadora</option>${transps.map((t,x)=>`<option value="${x}">${esc(t.nome)}</option>`).join('')}</select></div><div class="campo"><label>Frete por conta *</label><select id="devFrete" onchange="devAtualizaPendenciasImportadas()"><option value="">Selecionar frete</option><option value="0">0 - Por conta do emitente</option><option value="1">1 - Por conta do destinatario</option><option value="2">2 - Por conta de terceiros</option><option value="9">9 - Sem frete</option></select></div>${devCampoImportado('impTrCnpj','CNPJ/CPF','','disabled')}${devCampoImportado('impTrIe','Inscricao estadual','','disabled')}${devCampoImportado('impTrEnd','Endereco','','disabled')}${devCampoImportado('impTrCidade','Municipio','','disabled')}${devCampoImportado('impTrUf','UF','','disabled')}</div></div>${devBlocoReferencias()}<div class="secao"><h4>6. Observações</h4><div style="display:flex;gap:8px;align-items:center"><input id="devInfcpl" style="flex:1" value="${esc(dev.infcpl_sugerida||'')}"><button type="button" class="btn btn-claro" style="white-space:nowrap" onclick="devMsgAuto()" title="Insere o texto legal da suspensão do ICMS">+ Texto da suspensão ICMS</button></div></div><div class="secao"><h4>7. Totais</h4><div class="cards"><div class="card"><div class="num" id="impTotalProdutos">R$ 0,00</div><div class="desc">Valor dos produtos</div></div><div class="card"><div class="num">R$ 0,00</div><div class="desc">Desconto</div></div><div class="card"><div class="num">R$ 0,00</div><div class="desc">Frete / seguro / outras</div></div><div class="card"><div class="num">R$ 0,00</div><div class="desc">ICMS / IPI / ST</div></div><div class="card"><div class="num" id="impValorNota">R$ 0,00</div><div class="desc">Valor total da nota</div></div></div></div><div class="aviso-leitura" id="impPendencias"></div></div><div class="acoes"><button class="btn btn-claro" onclick="cancelarImportacaoRomaneio()">Cancelar</button><button class="btn btn-claro" onclick="devPasso4('salvar')">Salvar rascunho</button><button class="btn btn-claro" onclick="devPasso4('rascunho')">Baixar Rascunho</button><button class="btn btn-claro" onclick="devPasso4('onedrive')">Enviar para o OneDrive</button><button class="btn" onclick="devPasso4()">Próximo</button></div></div>`;devRecalculaImportado();devAtualizaPendenciasImportadas();}async function devPassoItens(){
  if(dev.importado) return devPassoItensImportados();
  const ids = [...dev.selecionadas].join(',');
  const m = await api('/api/devolucao/base-multi?ids='+ids);
  if(m.erro){ alert(m.erro); return; }
  dev.multi = m;
  let ix = 0;
  const blocos = m.notas.map(nota=>{
    const linhas = nota.itens.map(i=>{
      const meu = ix++;
      i._ix = meu;
      const esgotado = i.saldo <= 0;
      return `<tr style="cursor:default;${esgotado?'opacity:.45':''}">
        <td><input type="checkbox" id="chk${meu}" ${esgotado?'disabled':'checked'}></td>
        <td class="mono">${esc(i.codigo)}</td><td>${esc(i.descricao)}</td>
        <td class="dir">${i.qtd_original.toLocaleString('pt-BR')}</td>
        <td class="dir">${i.ja_devolvida?i.ja_devolvida.toLocaleString('pt-BR'):'—'}</td>
        <td class="dir"><b>${i.saldo.toLocaleString('pt-BR')}</b></td>
        <td class="dir"><input type="number" id="qt${meu}" value="${i.saldo}" min="0" max="${i.saldo}" step="any" ${esgotado?'disabled':''} style="width:90px;text-align:right"></td>
        <td class="dir">${fmtMoeda(i.vlr_unit)}</td></tr>`;
    }).join('');
    return `<h2 style="border-top:var(--borda)">NF ${esc(nota.numero)} <span style="font-weight:400;color:var(--cinza-400)">${esc(nota.data)}</span></h2>
      <table><thead><tr><th style="width:36px"></th><th>Código</th><th>Descrição</th><th class="dir">Qtde original</th><th class="dir">Já devolvida</th><th class="dir">Saldo</th><th class="dir">Devolver agora</th><th class="dir">V. unit</th></tr></thead>
      <tbody>${linhas}</tbody></table>`;
  }).join('');
  $('#devPassos').innerHTML = `
    <div class="painel"><h2>Passo 3 de 5 — Itens a devolver <span style="font-weight:400;color:var(--cinza-400)">${m.notas.length} nota(s) · ${esc(m.dest.nome)}</span></h2>
      ${blocos}
      <div class="acoes"><button class="btn btn-claro" onclick="devEscolheCliente('${esc(dev.cliente.cnpj)}','${esc((dev.cliente.nome||'').replace(/'/g,''))}')">← Voltar</button>
        <button class="btn" onclick="devPasso3()">Continuar →</button></div></div>`;
}
async function devPasso3(){
  if(dev.importado){dev.itens=dev.itens.map(i=>({...i,quantidade:parseFloat($('#impq'+i._importIx).value||'0')})).filter(i=>i.quantidade>0);if(!dev.itens.length){alert('Informe ao menos uma quantidade maior que zero.');return;}}
  else {
  dev.itens = [];
  dev.porNota = {};
  dev.multi.notas.forEach(nota=>{
    let devolvidoNota = 0, saldoNota = 0;
    nota.itens.forEach(i=>{
      saldoNota += i.saldo;
      const chk = $('#chk'+i._ix), qt = $('#qt'+i._ix);
      if(chk && chk.checked && qt && parseFloat(qt.value)>0){
        const q = Math.min(parseFloat(qt.value), i.saldo);
        dev.itens.push({id: i.id, numnfe_entrada: nota.numero, codigo: i.codigo,
          descricao: i.descricao, unidade: i.unidade, ncm: i.ncm, origem: i.origem,
          quantidade: q, vlr_unit: i.vlr_unit});
        devolvidoNota += q;
      }
    });
    if(devolvidoNota>0) dev.porNota[nota.numero] = (Math.abs(devolvidoNota-saldoNota)<0.0001) ? 'total' : 'parcial';
  });
  if(!dev.itens.length){ alert('Selecione ao menos um item com quantidade maior que zero.'); return; }
  }
  let [nats, transps] = await Promise.all([api('/api/naturezas'), api('/api/devolucao/transportadoras?cnpj='+encodeURIComponent((dev.multi&&dev.multi.dest?dev.multi.dest.cnpj:((dev.cliente||{}).cnpj||''))))]);
  // Segurança fiscal: este assistente cobre apenas operações NÃO TRIBUTADAS
  // (retorno/devolução/remessa, CSOSN 400 + suspensão). Vendas ficam de fora
  // até o motor tributário completo ser implementado e validado.
  nats = nats.filter(n=>/retorno|devolu|remessa/i.test(n.natureza) && /^[56]/.test(n.cfop||''));
  const ufDest = (dev.multi.dest.uf||'').toUpperCase();
  const sugerida = null;
  if(!nats.length){ alert('Não há natureza compatível cadastrada para esta emissão.'); return; }
  // texto automático: "total das NFs A, B e parcial da NF C, todas de AAAA."
  const soNum = n => (n||'').split('/')[0];
  const totais = Object.keys(dev.porNota).filter(n=>dev.porNota[n]==='total').map(soNum);
  const parciais = Object.keys(dev.porNota).filter(n=>dev.porNota[n]==='parcial').map(soNum);
  const ano = ((dev.multi.notas[0]||{}).data||'').split('/')[2] || new Date().getFullYear();
  const partes = [];
  if(totais.length) partes.push('total ' + (totais.length>1?'das NFs '+totais.join(', '):'da NF '+totais[0]));
  if(parciais.length) partes.push('parcial ' + (parciais.length>1?'das NFs '+parciais.join(', '):'da NF '+parciais[0]));
  const textoAuto = dev.importado ? (dev.infcpl_sugerida||'') : '';
  $('#devPassos').innerHTML = `
    <div class="painel"><h2>Passo 4 de 5 — Natureza, transporte e observações</h2>
      <div class="modal-corpo">
        <div class="secao"><h4>Operação fiscal</h4>
          <div class="info-grid" style="gap:12px">
            <div class="campo"><label>Natureza da operação (define o CFOP) *</label>
              <select id="devNat"><option value="" disabled ${sugerida?'':'selected'}>Selecione a natureza da operação</option>${nats.map(n=>`<option value="${n.id}" data-cfop="${esc(n.cfop)}" data-nat="${esc(n.natureza)}" ${sugerida&&n.id===sugerida.id?'selected':''}>${esc(n.natureza)} — CFOP ${esc(n.cfop)}</option>`).join('')}</select></div>
            <div class="info-item"><div class="k">Destinatário (${esc(ufDest)})</div><div class="v">${esc(dev.multi.dest.nome)}</div></div>
          </div></div>
        ${devBlocoReferencias()}<div class="secao"><h4>Transportadora</h4>
          <div class="info-grid" style="gap:12px">
            <div class="campo"><label>Transportadora</label>
              <select id="devTransp"><option value="">— Nenhuma —</option>${transps.map((t,ix)=>`<option value="${ix}">${esc(t.nome)}</option>`).join('')}</select></div>
            <div class="campo"><label>Modalidade do frete</label>
              <select id="devFrete"><option value="0">0 — Por conta do emitente</option><option value="1">1 — Por conta do destinatário</option><option value="2">2 — Terceiros</option><option value="9" selected>9 — Sem frete</option></select></div>
            <div class="campo"><label>Qtd. volumes</label><input id="devQvol" type="number" min="0" style="min-width:80px"></div>
            <div class="campo"><label>Espécie</label><input id="devEsp" value="CAIXA"></div>
            <div class="campo"><label>Peso líquido (kg)</label><input id="devPesoL" placeholder="0,00"></div>
            <div class="campo"><label>Peso bruto (kg)</label><input id="devPesoB" placeholder="0,00"></div>
          </div></div>
        <div class="secao"><h4>Informações complementares (saem impressas na nota)</h4>
          <div style="display:flex;gap:8px">
            <input id="devInfcpl" style="flex:1" value="${esc(textoAuto)}">
            <button class="btn btn-claro" onclick="devMsgAuto()" title="Insere o texto legal da suspensão do ICMS">+ Texto da suspensão ICMS</button>
          </div></div>
      </div>
      <div class="acoes"><button class="btn btn-claro" onclick="devPassoItens()">← Voltar</button>
        <button class="btn btn-claro" onclick="devPasso4('salvar')">Salvar rascunho</button>
        <button class="btn btn-claro" onclick="devPasso4('rascunho')">Baixar Rascunho</button><button class="btn btn-claro" onclick="devPasso4('onedrive')">Enviar para o OneDrive</button>
        <button class="btn" onclick="devPasso4()">Próximo</button></div></div>`;
  dev.transps = transps;  if(dev.importado){
    $('#devQvol').value = dev.volumes.qvol || '';
    $('#devEsp').value = dev.volumes.especie || 'CAIXA';
    $('#devPesoL').value = dev.volumes.peso_l || '';
    $('#devPesoB').value = dev.volumes.peso_b || '';
  }
  devAtualizaDestaquesObrigatorios();
}
function devMsgAuto(){
  const t = ' - Suspensão do ICMS nos termos do Item 1 do Anexo IX do RICMS/MG (Decreto nº 48.589/2023).';
  const el = $('#devInfcpl');

  if(!el) return;

  if(!/suspens[aã]o do icms/i.test(el.value||'')){
    el.value = (el.value||'').trimEnd() + t;
  }
  if(dev.importado&&$('#impPendencias')) devAtualizaPendenciasImportadas();
  else devAtualizaDestaquesObrigatorios();
}
function devBlocoReferencias(){
  if(empresaAtual!=='livion') return '';
  const refs=dev.referencias || (dev.multi||{}).referencias || ((dev.multi||{}).notas||[]).map(n=>n.chave).filter(Boolean);
  return `<div class="secao"><h4>Notas fiscais de origem do reparo</h4><label for="devChavesOrigem">Chaves de acesso (44 dígitos), uma por linha</label><textarea id="devChavesOrigem" rows="3" style="width:100%;margin-top:6px" placeholder="As chaves das entradas selecionadas serão usadas automaticamente">${esc(refs.join('\n'))}</textarea><div style="font-size:12px;color:var(--cinza-600)">O XML do retorno identificará a nota original. O destinatário deve corresponder ao emitente da origem.</div></div>`;
}
async function devPasso4(modo){
  if(dev.preparando) return;
  dev.preparando=true;
  const botoes=[...document.querySelectorAll('#devPassos .acoes button')].map(el=>[el,el.disabled,el.textContent]);
  botoes.forEach(([el])=>{el.disabled=true;});
  botoes.filter(([el])=>/devPasso4/.test(el.getAttribute('onclick')||'')).forEach(([el])=>{el.textContent='Preparando dados...';});
  try{  if(dev.importado){
    try { devLerFormularioImportado(); }
    catch(e) { alert(e.message); return; }
  }
  const natSel = $('#devNat').selectedOptions[0];
  if(!natSel || !natSel.value){ alert('Selecione a natureza da operação.'); return; }
  if(dev.importado && !$('#devTransp').value){ alert('Selecione a transportadora antes de continuar.'); return; }
  if(dev.importado && !$('#devFrete').value){ alert('Selecione quem paga o frete antes de continuar.'); return; }
  if(!devTemTextoSuspensao()){ alert('Clique em "+ Texto da suspensão ICMS" antes de continuar.'); devAtualizaDestaquesObrigatorios(); return; }  const trIx = $('#devTransp').value;
  const tr = trIx==='' ? {} : dev.transps[trIx];
  const corpo = {
    natureza: natSel.dataset.nat, cfop: natSel.dataset.cfop,
    dest: dev.multi.dest,
    itens: dev.itens,
    transp: trIx==='' ? {modfrete: $('#devFrete').value} : {
      modfrete: $('#devFrete').value, nome: tr.nome, cnpj: tr.cnpj, ie: tr.ie,
      endereco: tr.endereco, cidade: tr.cidade, uf: tr.uf, placa: tr.placa },
    volumes: devVolumesDaTela(),
    infcpl: $('#devInfcpl').value,    romaneio_id: dev.romaneio_id || null,
    data_emissao: dev.data_emissao || null,
    data_saida: dev.data_saida || null,
    referencias: $('#devChavesOrigem') ? $('#devChavesOrigem').value : (dev.referencias || (dev.multi||{}).referencias || []),

  };
  dev.volumes={...corpo.volumes};
  const assinatura=JSON.stringify(corpo);
  let prep=dev.preparacao;
  if(!dev.token || dev.assinaturaPreparacao!==assinatura || !prep){
    if(dev.rascunho_id){
      corpo.rascunho_id=dev.rascunho_id;corpo.nnf=dev.nnf;corpo.serie=dev.serie;
      await apiPost(`/api/rascunho/${dev.rascunho_id}?empresa=${empresaAtual}`,{
        obs:corpo.infcpl,itens:dev.itens,natureza:corpo.natureza,cfop:corpo.cfop,
        dest:corpo.dest,transp:corpo.transp,volumes:corpo.volumes});
    }
    prep=await apiPost('/api/devolucao/preparar?empresa='+empresaAtual,corpo);
    dev.token=prep.token;dev.nnf=prep.nnf;dev.serie=String(prep.serie).padStart(3,'0');
    dev.referencias=prep.referencias||[];
    dev.assinaturaPreparacao=assinatura;dev.preparacao=prep;
    if(dev.rascunhoDados)Object.assign(dev.rascunhoDados,{volumes:{...corpo.volumes},transp:{...corpo.transp},obs:corpo.infcpl});
    dev.xmlGerado=false;dev.pdfUrl=null;dev.rascunhoConferivel=false;
  }
  if(dev.importado){
    dev.formularioImportado={natureza:natSel.value,transp:tr,frete:$('#devFrete').value,infcpl:$('#devInfcpl').value};
  }
  if(modo === 'salvar'){
    await salvarRascunhoAtual();
    return;
  }
  if(modo==='onedrive'){
    dev.rascunho_id=prep.rascunho_id;
    window.olvDrive.send({rascunho:dev.rascunho_id});return;
  }
  if(modo==='rascunho'){await devGerar(true);return;}
  const rotuloPrevia = 'Baixar Rascunho';
  const total = dev.itens.reduce((s,i)=>s+i.quantidade*i.vlr_unit,0);
  const destConf = dev.multi.dest || {};
  const numeroConf = (destConf.numero_end || '').toString().trim() || 'S/N';
  const complConf = destConf.complemento ? ' - ' + destConf.complemento : '';
  const enderecoConf = destConf.endereco ? (destConf.endereco + ', ' + numeroConf + complConf) : ('Número ' + numeroConf + complConf);
  $('#devPassos').innerHTML = `
    <div class="painel"><h2>${dev.importado?'Passo 3 de 3':'Conferência final'} — Emitir nota fiscal</h2>
      <div class="modal-corpo">
        <div class="cards">
          <div class="card"><label for="devNumeroEscolhido">Número da NF-e — confira e edite antes de gerar</label><input id="devNumeroEscolhido" inputmode="numeric" maxlength="9" value="${esc(prep.nnf)}" oninput="devNumeracaoAlterada()" style="font-size:26px;font-weight:bold;width:170px"><div class="desc">Série cadastrada: <b id="devSerieEscolhida">${esc(dev.serie)}</b></div></div>
          <div class="card"><div class="num">${fmtMoeda(total)}</div><div class="desc">Valor total</div></div>
          <div class="card"><div class="num">${dev.itens.length}</div><div class="desc">Itens</div></div>
          <div class="card"><div class="num">${esc(natSel.dataset.cfop)}</div><div class="desc">${esc(natSel.dataset.nat)}</div></div>
        </div>
        
        <div class="secao"><h4>Destinatário</h4><div>${esc(destConf.nome)} — ${esc(enderecoConf)} — ${esc(destConf.cidade||"")}/${esc(destConf.uf||"")}</div></div>
        <div class="secao"><h4>Itens (${Object.keys(dev.porNota).length} nota(s) de origem)</h4>
          <table class="fiscal-itens"><thead><tr><th>NF origem</th><th>Código</th><th>Descrição</th><th class="dir">Qtde</th><th class="dir">V. unit</th><th class="dir">Total</th></tr></thead>
          <tbody>${dev.itens.map(i=>`<tr style="cursor:default"><td class="mono" data-label="NF origem">${esc(i.numnfe_entrada)}</td><td class="mono" data-label="Código">${esc(i.codigo)}</td><td data-label="Descrição">${esc(i.descricao)}</td><td class="dir" data-label="Quantidade">${i.quantidade.toLocaleString('pt-BR')}</td><td class="dir" data-label="Valor unitário">${fmtMoeda(i.vlr_unit)}</td><td class="dir" data-label="Total">${fmtMoeda(i.quantidade*i.vlr_unit)}</td></tr>`).join('')}</tbody></table></div>
        <details style="margin-top:10px"><summary style="cursor:pointer;color:var(--cinza-400);font-size:12.5px">Ver dados técnicos que serão enviados ao ACBr</summary>
          <pre id="devIniConferencia" class="mono" style="background:var(--cinza-50);padding:12px;border-radius:8px;overflow:auto;max-height:300px;font-size:11.5px">${esc(prep.ini)}</pre></details>
        <div id="devResultado"></div><p id="devEmissionStatus" role="status" aria-live="polite"></p>
      </div>
      <div class="acoes">
        ${dev.importado?'<button class="btn btn-claro" onclick="devVoltarDadosImportados()">Voltar aos dados</button>':''}
        <button class="btn btn-claro" onclick="${dev.rascunho_id?'pgRascunhos()':'pgDevolucao()'}">Cancelar</button>
        <button class="btn btn-claro" onclick="salvarRascunhoAtual()">Salvar rascunho</button>
        <button class="btn" id="btnGerar" onclick="devGerar(true)">${rotuloPrevia}</button>
        <button class="btn btn-claro" onclick="devGerar('onedrive')">Enviar para o OneDrive</button>
        <button class="btn" id="btnTransmitir" onclick="devTransmitir()" disabled style="opacity:.5">Emitir nota fiscal</button>
      </div></div>`;
  if(dev.rascunhoConferivel) devExibirRascunhoPronto();
  }catch(e){alert('Não foi possível preparar a nota: '+e.message);}
  finally{dev.preparando=false;botoes.forEach(([el,desabilitado,texto])=>{if(el.isConnected){el.disabled=desabilitado;el.textContent=texto;}});if(window.olvRefreshEmissionAction)await window.olvRefreshEmissionAction();}
}
async function devVoltarDadosImportados(){
  await devPassoItensImportados();
  const f=dev.formularioImportado;
  if(!f) return;
  $('#devNat').value=f.natureza;
  devAtualizaNaturezaImportada();
  const ix=dev.transps.findIndex(t=>String(t.cnpj||'')===String(f.transp.cnpj||'')&&t.nome===f.transp.nome);
  if(ix>=0){$('#devTransp').value=String(ix);devAtualizaTransportadoraImportada();}
  $('#devFrete').value=f.frete;$('#devInfcpl').value=f.infcpl;
  devAtualizaPendenciasImportadas();
}
async function salvarRascunhoAtual(){
  if(!dev.token){ alert('Volte um passo e preencha os dados da nota antes de salvar.'); return; }
  try {
    await devAplicarNumeracao();
    const r = await apiPost('/api/devolucao/salvar-rascunho', {token: dev.token});
    if(!r || !r.rascunho_id){
      throw new Error('O servidor não confirmou o identificador do rascunho.');
    }
    dev.rascunho_id = r.rascunho_id;
    alert(`Rascunho ${r.numero} salvo. Você pode fechar o sistema e continuar depois pela lista de Rascunhos.`);
    pgRascunhos();
  } catch(e){ alert('Erro ao salvar rascunho: ' + e.message); }
}
function devResultadoElemento(){
  let el=$('#devResultado');
  if(!el){
    el=document.createElement('div');el.id='devResultado';
    const destino=$('#devPassos .modal-corpo')||$('#devPassos')||$('#pagina');destino.appendChild(el);
  }
  return el;
}
function devProgresso(texto){
  devResultadoElemento().innerHTML=`<div class="progresso-emissao" role="status" aria-live="polite">${esc(texto)}</div>`;
}
function devExibirRascunhoPronto(){
  devResultadoElemento().innerHTML='<div class="estado-emissao ok">Rascunho pronto para conferência. A nota ainda não foi emitida.</div>';
  const botao=$('#btnTransmitir');if(botao){botao.disabled=false;botao.style.opacity=1;}
}
async function devBaixarArquivo(url,nome){
  if(window.olvFileDelivery)return window.olvFileDelivery.download(url,nome);
  const r=await fetch(url);
  if(!r.ok){await respostaApi(r);return;}
  const objeto=URL.createObjectURL(await r.blob());
  const link=document.createElement('a');link.href=objeto;link.download=nome;
  document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(objeto),1000);
}
function devNumeracaoAlterada(){
  dev.xmlGerado=false;dev.pdfUrl=null;dev.rascunhoConferivel=false;
  const bt=$('#btnTransmitir');if(bt){bt.disabled=true;bt.style.opacity=.5;}
  const gerar=$('#btnGerar');if(gerar){gerar.disabled=false;gerar.textContent='Baixar Rascunho';}
  if(window.olvRefreshEmissionAction)window.olvRefreshEmissionAction();
}
async function devAplicarNumeracao(){
  const campo=$('#devNumeroEscolhido');
  const numero=campo?campo.value.trim():String(dev.nnf);
  if(!/^[0-9]{1,9}$/.test(numero)||Number(numero)<1) throw new Error('Informe um número inteiro positivo de até 9 dígitos.');
  if(Number(numero)===Number(dev.nnf)) return {nnf:dev.nnf,serie:dev.serie,ini:(dev.preparacao||{}).ini};
  const r=await apiPost('/api/devolucao/numeracao?empresa='+empresaAtual,{token:dev.token,nnf:numero,serie:dev.serie});
  dev.nnf=r.nnf;dev.serie=r.serie;dev.xmlGerado=false;dev.pdfUrl=null;dev.rascunhoConferivel=false;
  if(dev.preparacao) Object.assign(dev.preparacao,{nnf:r.nnf,serie:r.serie,ini:r.ini});
  if(campo) campo.value=String(r.nnf);
  if($('#devIniConferencia')) $('#devIniConferencia').textContent=r.ini;
  return r;
}
async function devGarantirPDF(){
  if(dev.pdfUrl) return dev.pdfUrl;
  const r=await apiPost('/api/devolucao/rascunho?empresa='+empresaAtual,{token:dev.token});
  if(r.rascunho_id) dev.rascunho_id=r.rascunho_id;
  dev.pdfUrl=r.url;return r.url;
}
async function devGerar(baixar){
  if(dev.gerando||dev.emitindo) return;
  dev.gerando=true;
  dev.rascunhoConferivel=false;
  const bt=$('#btnGerar'),emitir=$('#btnTransmitir');
  if(bt){bt.disabled=true;bt.textContent='Preparando rascunho...';}
  if(emitir){emitir.disabled=true;emitir.style.opacity=.5;}
  try{
    devProgresso('Conferindo os dados do rascunho...');
    await devAplicarNumeracao();
    if(!dev.xmlGerado){
      devProgresso('Preparando o rascunho sem valor fiscal. Aguarde...');
      const r=await apiPost('/api/devolucao/gerar?empresa='+empresaAtual,{token:dev.token});
      if(r.rascunho_id) dev.rascunho_id=r.rascunho_id;
      if(!r.ok) throw new Error(r.resposta||'Não foi possível gerar o rascunho.');
      dev.xmlGerado=true;
    }
    if(baixar==='onedrive'){
      window.olvDrive.send({rascunho:dev.rascunho_id||dev.preparacao?.rascunho_id});
    }else if(baixar){
      devProgresso('Preparando o PDF para baixar...');
      const url=await devGarantirPDF();
      await devBaixarArquivo(url+'?empresa='+empresaAtual+'&download=1',`RASCUNHO_NFE_${dev.nnf}_${dev.serie}.pdf`);
    }
    dev.rascunhoConferivel=true;
    devExibirRascunhoPronto();
  }catch(e){
    devResultadoElemento().innerHTML=`<div class="estado-emissao erro">${esc(e.message)}</div>`;
  }finally{
    dev.gerando=false;if(bt){bt.disabled=false;bt.textContent='Baixar Rascunho';}if(window.olvRefreshEmissionAction)await window.olvRefreshEmissionAction();
  }
}
async function alterarRascunhoAtual(){
  if(dev.rascunho_id) return continuarRascunho(dev.rascunho_id);
  return devPassoItens();
}
async function abrirRascunho(){return devGerar(true);}
async function baixarRascunhoPDF(){return devGerar(true);}
async function devBaixarAutorizado(tipo,botao){
  if(botao&&botao.disabled) return;
  const nome=botao?botao.textContent:'';
  if(botao){botao.disabled=true;botao.textContent='Baixando...';}
  try{
    const url=(dev.arquivosAutorizados||{})[tipo];
    if(!url) throw new Error('O arquivo autorizado ainda não está disponível.');
    await devBaixarArquivo(url,`NFE_${dev.nnf}_${dev.serie}.${tipo}`);
  }catch(e){alert('Não foi possível baixar o arquivo: '+e.message);}
  finally{if(botao){botao.disabled=false;botao.textContent=nome;}}
}
async function devTransmitir(){
  if(dev.emitindo||dev.gerando||dev.envioIniciado) return;
  if(!dev.rascunhoConferivel){alert('Baixe o rascunho para conferência antes de emitir.');return;}
  const numero=$('#devNumeroEscolhido');
  if(numero&&Number(numero.value)!==Number(dev.nnf)){devNumeracaoAlterada();alert('Baixe o rascunho com o número escolhido antes de emitir.');return;}
  if(!confirm(`EMITIR NOTA FISCAL ${dev.nnf} / SÉRIE ${dev.serie}\n\nConferi os dados e confirmei que o número e a série estão disponíveis.\n\nDeseja emitir esta nota fiscal?`)) return;
  dev.emitindo=true;
  dev.envioIniciado=true;
  const botao=$('#btnTransmitir'),rascunho=$('#btnGerar');
  botao.disabled=true;botao.textContent='Emitindo nota fiscal...';if(rascunho) rascunho.disabled=true;
  try{
    devProgresso('Enviando a nota para autorização. Aguarde o resultado; não é necessário clicar novamente.');
    const r=await apiPost('/api/devolucao/transmitir?empresa='+empresaAtual,{token:dev.token,nnf:dev.nnf,serie:dev.serie,confirmou_outro_emissor:true});
    if(r.ok){
      dev.arquivosAutorizados={pdf:r.pdf_url,xml:r.xml_url};
      const downloads=(r.pdf_url?`<button class="btn" onclick="devBaixarAutorizado('pdf',this)">Baixar nota (PDF)</button>`:'')+
        (r.xml_url?`<button class="btn btn-claro" onclick="devBaixarAutorizado('xml',this)">Baixar XML</button>`:'');
      devResultadoElemento().innerHTML=`<div class="estado-emissao ok"><b>Nota fiscal autorizada!</b><br>NF-e ${esc(dev.nnf)} / série ${esc(dev.serie)} — Protocolo ${esc(r.protocolo)}<br><span class="mono">${esc(r.chave)}</span><div class="downloads-emissao">${downloads}</div></div>${!r.pdf_url?`<div class="estado-emissao">${esc(r.aviso_pdf||'O PDF autorizado ainda não está disponível.')}</div>`:''}`;
      botao.textContent='Nota fiscal emitida';
      if(numero) numero.disabled=true;
      const acoes=$('#devPassos .acoes');
      if(acoes) acoes.innerHTML='<button class="btn btn-claro" onclick="pgDevolucao()">Nova nota de devolução</button>';
    }else{
      devResultadoElemento().innerHTML=`<div class="estado-emissao erro">${esc(r.resposta||r.aviso||'A nota não foi autorizada. Confira o resultado antes de tentar novamente.')}</div>`;
      botao.textContent='Conferir resultado da emissão';
    }
  }catch(e){
    devResultadoElemento().innerHTML=`<div class="estado-emissao erro">${esc(e.message)}</div>`;
    botao.textContent='Conferir resultado da emissão';
  }finally{dev.emitindo=false;}
}

/* ---------- Naturezas de operação e Regras tributárias (telas separadas) ---------- */
let natsDados = [];
let natsModo = 'nat';
let regrasFiscaisDados = [];
async function pgRegrasTributarias(){
  $('#pagina').innerHTML = `<div class="topo"><div><h1>Regras tributárias</h1><p>Cadastro separado das naturezas, sempre isolado pela empresa selecionada</p></div></div>
    <div class="aviso-leitura">A seleção automática usa somente regras ativas, revisadas, vigentes e da empresa atual. Pendências não são corrigidas automaticamente.</div>
    <div class="painel" style="padding:14px 16px;margin-bottom:14px"><div class="info-grid">
      <div class="campo"><label>Empresa</label><select id="rtEmpresa" onchange="rtTrocarEmpresa()">${$('#selEmpresa').innerHTML}</select></div>
      <div class="campo"><label>Natureza</label><select id="rtNatureza" onchange="carregarRegrasFiscais()"><option value="">Todas</option></select></div>
      <div class="campo"><label>CFOP</label><input id="rtCfop" maxlength="4" oninput="carregarRegrasFiscais()"></div>
      <div class="campo"><label>NCM</label><input id="rtNcm" maxlength="8" oninput="carregarRegrasFiscais()"></div>
      <div class="campo"><label>Revisão</label><select id="rtRevisao" onchange="carregarRegrasFiscais()"><option value="">Todas</option><option value="revisadas">Revisadas</option><option value="pendentes">Pendentes</option></select></div>
    </div></div><div class="painel"><div id="tabelaRegrasFiscais" class="vazio">Carregando…</div></div>`;
  $('#rtEmpresa').value=empresaAtual;
  const naturezas=await api('/api/regras-tributarias/naturezas');
  $('#rtNatureza').innerHTML='<option value="">Todas</option>'+naturezas.map(n=>`<option value="${n.id}">${esc(n.codigo_original)} — ${esc(n.descricao)}</option>`).join('');
  await carregarRegrasFiscais();
}
async function rtTrocarEmpresa(){
  $('#selEmpresa').value=$('#rtEmpresa').value;
  await trocarEmpresa();
  await pgRegrasTributarias();
}
async function carregarRegrasFiscais(){
  const qs=new URLSearchParams();
  [['natureza_id','#rtNatureza'],['cfop','#rtCfop'],['ncm','#rtNcm'],['revisao','#rtRevisao']].forEach(([k,s])=>{const e=$(s);if(e&&e.value)qs.set(k,e.value.trim())});
  regrasFiscaisDados=await api('/api/regras-tributarias?'+qs.toString());
  const alvo=$('#tabelaRegrasFiscais');
  if(!regrasFiscaisDados.length){alvo.innerHTML='<div class="vazio">Nenhuma regra desta empresa corresponde aos filtros.</div>';return;}
  alvo.innerHTML=`<table><thead><tr><th>COC</th><th>Natureza</th><th>CFOP</th><th>NCM</th><th>Âmbito</th><th>ST</th><th>Revisão</th><th>Origem</th></tr></thead><tbody>
    ${regrasFiscaisDados.map((r,i)=>`<tr onclick="abrirRegraFiscal(${i})"><td class="mono">${esc(r.codigo_original)}</td><td><b>${esc(r.descricao_natureza)}</b></td><td class="mono">${esc(r.cfop||'—')}</td><td class="mono">${esc(r.ncm||'—')}</td><td>${esc(r.operacao_ambito||'—')}</td><td>${r.st_aplicavel?'Sim':'Não'}</td><td>${r.revisada?'<span class="badge b-autorizada">Revisada</span>':'<span class="badge b-outra">Pendente</span>'}</td><td>${esc(r.origem_regra)}</td></tr>`).join('')}</tbody></table>
    <div style="padding:10px 14px;color:var(--cinza-400);font-size:12px">${regrasFiscaisDados.length} regra(s) da empresa selecionada</div>`;
}
function abrirRegraFiscal(i){
  const r=regrasFiscaisDados[i];
  $('#modalTitulo').textContent='Regra tributária — '+r.codigo_original;
  $('#modalCorpo').innerHTML=`<div class="info-grid">
    <div class="info-item"><div class="k">Natureza</div><div class="v">${esc(r.descricao_natureza)}</div></div>
    <div class="info-item"><div class="k">CFOP / NCM</div><div class="v mono">${esc(r.cfop||'vazio')} / ${esc(r.ncm||'vazio')}</div></div>
    <div class="info-item"><div class="k">Origem / CST ICMS</div><div class="v">${esc(r.origem_mercadoria||'vazio')} / ${esc(r.cst_icms||'vazio')}</div></div>
    <div class="info-item"><div class="k">IPI / PIS / COFINS</div><div class="v">${esc(r.cst_ipi||'vazio')} / ${esc(r.cst_pis||'vazio')} / ${esc(r.cst_cofins||'vazio')}</div></div>
    <div class="info-item"><div class="k">IBS/CBS / cClassTrib</div><div class="v">${esc(r.ibs_cbs_situacao||'vazio')} / ${esc(r.cclass_trib||'vazio')}</div></div>
    <div class="info-item"><div class="k">Rastreabilidade</div><div class="v">${esc(r.origem_regra)} · linha ${r.linha_origem}</div></div></div>
    ${r.observacao_revisao?`<div class="aviso-leitura" style="margin-top:14px"><b>Revisão pendente:</b> ${esc(r.observacao_revisao)}</div>`:''}`;
  $('#modalAcoes').innerHTML='<button class="btn btn-claro" onclick="fecharModal()">Fechar</button>';
  $('#modalFundo').classList.add('aberto');
}
async function pgNaturezas(modo){
  natsModo = modo || 'nat';
  const ehRegra = natsModo === 'regra';
  if(ehRegra) return pgRegrasTributarias();
  $('#pagina').innerHTML = `
    <div class="topo"><div>
      <h1>${ehRegra ? 'Regras tributárias' : 'Naturezas de operação'}</h1>
      <p>${ehRegra ? 'Alíquotas de ICMS por UF de cada natureza — clique para editar a regra' : 'Descrição, CFOP e mensagens de cada operação — clique para editar'}</p></div>
      ${ehRegra ? '' : '<button class="btn" onclick="abrirNatureza(null)">+ Nova natureza</button>'}</div>
    <div class="aviso-leitura">⚖️ Alterações valem para as próximas emissões somente no OLV Fiscal do portal. Confirme mudanças com seu contador.</div>
    <div class="painel"><div id="tabelaNat" class="vazio">Carregando…</div></div>`;
  natsDados = await api('/api/naturezas');
  if(natsDados.some(n=>n.perfil_retorno)){
    $('#pagina').innerHTML=`<div class="topo"><div><h1>Naturezas de retorno de conserto</h1><p>Perfil da LIVION conferido no XML autorizado do ERP</p></div></div>
      <div class="aviso-leitura">ICMS suspenso, CST 50. O retorno exige a chave da nota de origem e usa sem pagamento. A revisão deste perfil deve ser conferida com a contabilidade.</div>
      <div class="painel"><table><thead><tr><th>Natureza</th><th>CFOP</th><th>Observação</th></tr></thead><tbody>${natsDados.map(n=>`<tr style="cursor:default"><td>${esc(n.natureza)}</td><td>${esc(n.cfop)}</td><td>${esc(n.obs)}</td></tr>`).join('')}</tbody></table></div>`;
    return;
  }
  if(ehRegra){
    $('#tabelaNat').innerHTML = `<table><thead><tr><th>Natureza</th><th>CFOP</th><th>Tributação ICMS</th><th>Alíquotas por UF (≠0)</th><th>IBPT</th></tr></thead>
      <tbody>${natsDados.map((n,ix)=>{
        const aliq = Object.entries(n.ufs).filter(([u,v])=>parseFloat((v||'0').replace(',','.'))>0).map(([u,v])=>`<b>${u}</b> ${v}%`).join(' · ');
        return `<tr onclick="abrirNatureza(${ix})"><td><b>${esc(n.natureza)}</b></td>
          <td class="mono">${esc(n.cfop)}</td>
          <td>${aliq?'<span class="badge b-outra">Tributada</span>':'<span class="badge b-autorizada">Isenta / suspensa</span>'}</td>
          <td>${aliq||'—'}</td><td>${n.destacaibpt?'✓':''}</td></tr>`;
      }).join('')}</tbody></table>
      <div style="padding:10px 14px;color:var(--cinza-400);font-size:12px">${natsDados.length} regra(s)</div>`;
  } else {
    $('#tabelaNat').innerHTML = `<table><thead><tr><th>Natureza</th><th>CFOP</th><th>Msg auto</th><th>Observação impressa</th></tr></thead>
      <tbody>${natsDados.map((n,ix)=>`<tr onclick="abrirNatureza(${ix})">
        <td><b>${esc(n.natureza)}</b></td><td class="mono">${esc(n.cfop)}</td>
        <td>${n.msg?'✓':''}</td>
        <td style="color:var(--cinza-600);font-size:12.5px">${esc((n.obs||'').slice(0,80))}</td></tr>`).join('')}</tbody></table>
      <div style="padding:10px 14px;color:var(--cinza-400);font-size:12px">${natsDados.length} natureza(s)</div>`;
  }
  const mapaNaturezas=await api('/api/regras-tributarias/naturezas');
  $('#tabelaNat').insertAdjacentHTML('afterend',`<div style="border-top:1px solid var(--cinza-200)">
    <h2 style="padding:14px 16px 4px">Naturezas do mapa fiscal</h2>
    ${mapaNaturezas.length?`<table><thead><tr><th>COC original</th><th>Descrição</th><th>Tipo</th><th>Regras</th></tr></thead><tbody>
      ${mapaNaturezas.map(n=>`<tr style="cursor:default"><td class="mono">${esc(n.codigo_original)}</td><td><b>${esc(n.descricao)}</b></td><td>${esc(n.tipo_operacao||'—')}</td><td>${n.quantidade_regras}</td></tr>`).join('')}</tbody></table>
      <div style="padding:10px 14px;color:var(--cinza-400);font-size:12px">${mapaNaturezas.length} natureza(s) do mapa para esta empresa</div>`:
      '<div class="vazio">Nenhuma natureza do mapa fiscal cadastrada para esta empresa.</div>'}</div>`);
}
function abrirNatureza(ix){
  const n = ix===null ? {ufs:{}} : natsDados[ix];
  const ehRegra = natsModo === 'regra';
  $('#modalTitulo').textContent = ehRegra
    ? `Regra tributária — ${n.natureza||''}`
    : (n.id ? 'Editar natureza de operação' : 'Nova natureza de operação');
  const ufs = Object.keys(n.ufs||{}).length ? n.ufs : Object.fromEntries(['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO','EX'].map(u=>[u,'0']));
  if(ehRegra){
    $('#modalCorpo').innerHTML = `
      <div class="secao"><h4>Operação</h4>
        <div class="info-grid">
          <div class="info-item"><div class="k">Natureza</div><div class="v">${esc(n.natureza||'')}</div></div>
          <div class="info-item"><div class="k">CFOP</div><div class="v mono">${esc(n.cfop||'')}</div></div>
        </div>
        <p style="color:var(--cinza-400);font-size:12px;margin-top:6px">Para mudar nome ou CFOP, use a tela "Naturezas de operação".</p></div>
      <div class="secao"><h4>Alíquota de ICMS por UF de destino (%)</h4>
        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:8px">
          ${Object.entries(ufs).map(([u,v])=>`<div class="campo"><label>${u}</label><input id="uf_${u}" value="${esc(v)}" style="min-width:0;text-align:right"></div>`).join('')}
        </div>
        <p style="color:var(--cinza-400);font-size:12px;margin-top:8px">0 = não tributada/suspensa. "EX" = exterior. Confirme alterações com seu contador.</p></div>
      <div class="secao"><h4>Destaque</h4>
        <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="n_ibpt" ${n.destacaibpt?'checked':''}> Destacar tributos aproximados (IBPT) na nota</label></div>
      <div class="login-erro" id="natErro" style="display:none"></div>`;
    $('#modalAcoes').innerHTML = `
      <button class="btn btn-claro" onclick="fecharModal()">Cancelar</button>
      <button class="btn" onclick="salvarNatureza(${n.id})">Salvar regra tributária</button>`;
  } else {
    $('#modalCorpo').innerHTML = `
      <div class="secao"><h4>Identificação</h4>
        <div class="info-grid" style="gap:12px">
          <div class="campo" style="grid-column:span 2"><label>Descrição da natureza *</label><input id="n_natureza" value="${esc(n.natureza||'')}"></div>
          <div class="campo"><label>CFOP (4 dígitos)</label><input id="n_cfop" value="${esc(n.cfop||'')}" maxlength="4"></div>
        </div></div>
      <div class="secao"><h4>Mensagens</h4>
        <div class="campo"><label>Observação / texto legal (impresso na nota)</label><input id="n_obs" style="width:100%" value="${esc(n.obs||'')}"></div>
        <div style="margin-top:10px">
          <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="n_msg" ${n.msg?'checked':''}> Mensagem automática do CSOSN</label>
        </div>
        <p style="color:var(--cinza-400);font-size:12px;margin-top:8px">As alíquotas de ICMS ficam na tela "Regras tributárias".</p></div>
      <div class="login-erro" id="natErro" style="display:none"></div>`;
    $('#modalAcoes').innerHTML = `
      ${n.id?`<button class="btn" style="background:var(--vermelho);margin-right:auto" onclick="excluirNatureza(${n.id},'${esc((n.natureza||'').replace(/'/g,''))}')">Excluir esta natureza</button>`:''}
      <button class="btn btn-claro" onclick="fecharModal()">Cancelar</button>
      <button class="btn" onclick="salvarNatureza(${n.id||'null'})">Salvar natureza</button>`;
  }
  $('#modalFundo').classList.add('aberto');
}
async function excluirNatureza(id, nome){
  if(!confirm(`EXCLUIR a natureza "${nome}"?\n\nEla some das opções de emissão do OLV Fiscal no portal, junto com sua regra tributária. Notas já emitidas não são afetadas.`)) return;
  try {
    await apiPost('/api/naturezas/excluir?empresa='+empresaAtual, {id});
    fecharModal(); pgNaturezas(natsModo);
  } catch(e){ alert('Erro: '+e.message); }
}
async function salvarNatureza(id){
  const corpo = {id};
  if(natsModo === 'regra'){
    const ufs = {};
    document.querySelectorAll('[id^=uf_]').forEach(el=>ufs[el.id.slice(3)] = el.value || '0');
    corpo.ufs = ufs;
    corpo.destacaibpt = $('#n_ibpt').checked;
  } else {
    corpo.natureza = $('#n_natureza').value;
    corpo.cfop = $('#n_cfop').value;
    corpo.obs = $('#n_obs').value;
    corpo.msg = $('#n_msg').checked ? 1 : 0;
  }
  try {
    await apiPost('/api/naturezas?empresa='+empresaAtual, corpo);
    fecharModal(); pgNaturezas(natsModo);
  } catch(e){ $('#natErro').textContent = e.message; $('#natErro').style.display='block'; }
}

/* ---------- Certificado digital ---------- */
async function pgCertificado(){
  $('#pagina').innerHTML = `
    <div class="topo"><div><h1>Certificado digital</h1><p>Certificado A1 protegido no Portal — o ativo é usado na assinatura e transmissão das NF-e</p></div></div>
    <div class="painel" style="margin-bottom:16px"><h2>Importar certificado novo (.pfx)</h2>
      <div style="padding:14px 16px;display:flex;gap:10px;align-items:end;flex-wrap:wrap">
        <div class="campo"><label>Arquivo .pfx</label><input type="file" id="certArquivo" accept=".pfx,.p12"></div>
        <div class="campo"><label>Senha do certificado</label><input type="password" id="certSenha"></div>
        <button class="btn" onclick="importarCert()">Importar</button>
        <span id="certMsg" style="font-size:13px"></span>
      </div></div>
    <div class="painel"><h2>Certificados instalados</h2><div id="listaCerts" class="vazio">Carregando…</div></div>`;
  carregaCerts();
}
async function carregaCerts(){
  const certs = await api('/api/certificados');
  $('#listaCerts').className='';
  if(!certs.length){ $('#listaCerts').innerHTML='<div class="vazio">Nenhum certificado no ambiente web.</div>'; return; }
  $('#listaCerts').innerHTML = `<table><thead><tr><th>Titular</th><th>Nº de série</th><th>Vencimento</th><th>Status</th><th></th></tr></thead>
    <tbody>${certs.map(c=>{
      const venc = c.dias_restantes===null ? '' : c.dias_restantes<0 ? '<span class="badge b-cancelada">VENCIDO</span>' : c.dias_restantes<60 ? `<span class="badge b-outra">vence em ${c.dias_restantes}d</span>` : '';
      return `<tr style="cursor:default">
        <td><b>${esc(c.titular)}</b></td><td class="mono" style="font-size:11px">${esc(c.serial)}</td>
        <td>${esc(c.vencimento)} ${venc}</td>
        <td>${c.ativo?'<span class="badge b-autorizada">ATIVO NO PORTAL</span> ':''}${c.associado_empresa?'<span class="badge b-autorizada">ASSOCIADO À EMPRESA</span>':''}</td>
        <td style="text-align:right">
${!c.ativo?`<a onclick="ativarCert('${esc(c.serial)}')" style="color:var(--azul);cursor:pointer;font-size:12.5px;margin-right:12px">${c.associado_empresa?'ativar no Portal':'associar à empresa'}</a>`:''}
          ${!c.ativo?`<a onclick="excluirCert('${esc(c.thumbprint)}','${esc(c.serial)}')" style="color:var(--vermelho);cursor:pointer;font-size:12.5px">excluir</a>`:''}
        </td></tr>`;
    }).join('')}</tbody></table>`;
}
async function importarCert(){
  const f = $('#certArquivo').files[0];
  if(!f){ alert('Escolha o arquivo .pfx.'); return; }
  $('#certMsg').textContent = 'Importando…';
  const fd = new FormData();
  fd.append('arquivo', f); fd.append('senha', $('#certSenha').value);
  const r = await fetch('/api/certificados/importar?empresa='+empresaAtual, {method:'POST', body:fd});
  const j = await r.json();
  if(r.ok){ $('#certMsg').innerHTML = '<span class="badge b-autorizada">Importado! Clique em "usar este" para ativá-lo.</span>'; carregaCerts(); }
  else $('#certMsg').innerHTML = `<span class="badge b-cancelada">${esc(j.erro)}</span>`;
}
async function ativarCert(serial){
  if(!confirm('Associar este certificado à empresa selecionada e ativá-lo no ACBr?\n\nO ACBrMonitor será reiniciado.')) return;
  try { await apiPost('/api/certificados/ativar?empresa='+empresaAtual, {serial}); alert('Certificado associado à empresa e ativado no Portal.'); carregaCerts(); }
  catch(e){ alert('Erro: '+e.message); }
}
async function excluirCert(thumbprint, serial){
  if(!confirm('EXCLUIR este certificado do Windows?\n\nEle não poderá mais ser usado para assinar notas (por nenhum sistema).')) return;
  try { await apiPost('/api/certificados/excluir', {thumbprint, serial}); carregaCerts(); }
  catch(e){ alert('Erro: '+e.message); }
}

async function pgEmpresa(){
  $('#pagina').innerHTML = '<div class="painel"><div class="vazio">Carregando dados da empresa...</div></div>';

  try{
    const d = await api('/api/empresa-config');
    const crtNomes = {
      '1':'Simples Nacional',
      '2':'Simples Nacional — excesso de sublimite',
      '3':'Regime Normal'
    };
    const crtTexto = crtNomes[String(d.crt)] || d.crt || '';

    $('#pagina').innerHTML = `
      <div class="topo">
        <div>
          <h1>Empresa</h1>
          <p>Dados cadastrais da empresa selecionada</p>
        </div>
        <button type="button" class="btn" id="btnSalvarEmpresa" onclick="salvarEmpresa()">Salvar alterações</button>
      </div>

      <div class="cad-sucesso" id="empresaSucesso" style="display:none"></div>
      ${d.perfil_retorno?'<div class="aviso-leitura">Retorno de conserto: a emissão usa o perfil conferido no XML autorizado do ERP, com CRT '+esc(d.perfil_retorno.crt)+' e endereço atualizado. O formulário abaixo mostra o cadastro legado preservado. Para revisar o perfil de emissão, use o XML autorizado mais recente.</div>':''}
      <div class="login-erro" id="empresaErro" style="display:none;margin-bottom:12px"></div>

      <div class="painel">
        <div style="padding:18px">
          <div class="grid2">
            <div class="campo">
              <label>Nome fantasia *</label>
              <input id="empFantasia" maxlength="100" value="${esc(d.fantasia)}">
            </div>

            <div class="campo">
              <label>Razão social *</label>
              <input id="empRazao" maxlength="100" value="${esc(d.razao)}">
            </div>

            <div class="campo">
              <label>CNPJ *</label>
              <input id="empCnpj" maxlength="50" value="${esc(d.cnpj)}">
            </div>

            <div class="campo">
              <label>Inscrição estadual</label>
              <input id="empIe" maxlength="50" value="${esc(d.ie)}">
            </div>

            <div class="campo">
              <label>Inscrição municipal</label>
              <input id="empIm" maxlength="50" value="${esc(d.im)}">
            </div>

            <div class="campo">
              <label>CNAE</label>
              <input id="empCnae" maxlength="250" value="${esc(d.cnae)}">
            </div>

            <div class="campo">
              <label>Endereço *</label>
              <input id="empEndereco" maxlength="50" value="${esc(d.endereco)}">
            </div>

            <div class="campo">
              <label>Bairro *</label>
              <input id="empBairro" maxlength="50" value="${esc(d.bairro)}">
            </div>

            <div class="campo">
              <label>Cidade *</label>
              <input id="empCidade" maxlength="50" value="${esc(d.cidade)}">
            </div>

            <div class="campo">
              <label>UF *</label>
              <input id="empUf" maxlength="2" value="${esc(d.uf)}">
            </div>

            <div class="campo">
              <label>CEP *</label>
              <input id="empCep" maxlength="50" value="${esc(d.cep)}">
            </div>

            <div class="campo">
              <label>Código IBGE do município *</label>
              <input id="empCodmun" maxlength="7" value="${esc(d.codmun)}">
            </div>

            <div class="campo">
              <label>Telefone</label>
              <input id="empTelefone" maxlength="50" value="${esc(d.telefone)}">
            </div>

            <div class="campo">
              <label>E-mail</label>
              <input id="empEmail" type="email" maxlength="100" value="${esc(d.email)}">
            </div>

            <div class="campo">
              <label>Contato</label>
              <input id="empContato" maxlength="100" value="${esc(d.contato)}">
            </div>
          </div>

          <div class="aviso-leitura" style="margin-top:18px">
            <b>Configuração fiscal protegida</b><br><br>
            Regime tributário: <b>${esc(crtTexto)}</b><br>
            Número atual: <b>${esc(d.numero_atual)}</b><br>
            Próxima NF-e: <b>${esc(d.proxima_nfe)}</b><br>
            Série: <b>${esc(d.serie)}</b>
          </div>

          <div style="margin-top:16px;color:var(--cinza-500);font-size:12px">
            Os campos marcados com * são obrigatórios. As alterações somente serão aplicadas ao clicar em <b>Salvar alterações</b>.
          </div>
        </div>
      </div>`;
  }catch(e){
    $('#pagina').innerHTML = `<div class="aviso-leitura">Não foi possível carregar os dados da empresa: ${esc(e.message)}</div>`;
  }
}

function valorEmpresa(id){
  const campo = $(id);
  return campo ? campo.value.trim() : '';
}

async function salvarEmpresa(){
  const botao = $('#btnSalvarEmpresa');
  const sucesso = $('#empresaSucesso');
  const erro = $('#empresaErro');

  sucesso.style.display = 'none';
  erro.style.display = 'none';
  botao.disabled = true;
  botao.textContent = 'Salvando...';

  try{
    const resposta = await apiPost(
      '/api/empresa-config?empresa=' + encodeURIComponent(empresaAtual),
      {
        fantasia: valorEmpresa('#empFantasia'),
        razao: valorEmpresa('#empRazao'),
        cnpj: valorEmpresa('#empCnpj'),
        ie: valorEmpresa('#empIe'),
        im: valorEmpresa('#empIm'),
        cnae: valorEmpresa('#empCnae'),
        endereco: valorEmpresa('#empEndereco'),
        bairro: valorEmpresa('#empBairro'),
        cidade: valorEmpresa('#empCidade'),
        uf: valorEmpresa('#empUf').toUpperCase(),
        cep: valorEmpresa('#empCep'),
        codmun: valorEmpresa('#empCodmun'),
        telefone: valorEmpresa('#empTelefone'),
        email: valorEmpresa('#empEmail'),
        contato: valorEmpresa('#empContato')
      }
    );

    sucesso.textContent = resposta.mensagem || 'Dados da empresa salvos com sucesso.';
    sucesso.style.display = 'block';
    sucesso.scrollIntoView({block:'nearest'});
  }catch(e){
    erro.textContent = e.message;
    erro.style.display = 'block';
    erro.scrollIntoView({block:'nearest'});
  }finally{
    botao.disabled = false;
    botao.textContent = 'Salvar alterações';
  }
}

async function pgArmazenamento(){
  $('#pagina').innerHTML = '<div class="painel"><div class="vazio">Carregando armazenamento...</div></div>';
  try{
    const d = await api('/api/armazenamento-config');
    const estado = d.pasta_backups_existe ? 'Pasta localizada e disponível.' : 'A pasta ainda não foi localizada.';
    $('#pagina').innerHTML = `
      <div class="topo"><div><h1>Armazenamento</h1><p>Localização do programa, dados compartilhados e backups</p></div></div>
      <div class="cad-sucesso" id="armSucesso" style="display:none"></div>
      <div class="login-erro" id="armErro" style="display:none;margin-bottom:12px"></div>
      <div class="painel"><div style="padding:18px">
        <div class="campo"><label>Pasta do programa</label><input value="${esc(d.programa || '')}" readonly></div>
        <div class="campo" style="margin-top:14px"><label>Local atual dos dados</label><input id="armDadosRoot" value="${esc(d.dados_root || d.dados_compartilhados || '')}"></div>
        <div style="margin-top:7px;color:var(--cinza-500);font-size:12px">${d.dados_sincronizados ? 'Local sincronizado detectado.' : 'Local não sincronizado. O OLV Fiscal funciona normalmente neste computador.'}</div>
        <div style="margin-top:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <button type="button" class="btn" id="btnAlterarDadosRoot" onclick="alterarLocalDados()">Alterar local dos dados</button>
          <span style="color:var(--cinza-600);font-size:12px">A pasta deve conter a estrutura completa do OLV Fiscal.</span>
        </div>
        <div class="campo" style="margin-top:14px"><label>Pasta de backups</label><input id="armPastaBackups" value="${esc(d.pasta_backups || '')}"></div>
        <div style="margin-top:7px;color:var(--cinza-500);font-size:12px">${esc(estado)}</div>
        <div style="margin-top:16px"><button type="button" class="btn" id="btnSalvarArmazenamento" onclick="salvarArmazenamento()">Validar e salvar caminho</button></div>
        <div class="painel" style="margin-top:18px;border:1px solid var(--cinza-200)">
          <div style="padding:18px">
            <h3 style="margin:0 0 6px">Backup do OLV Fiscal</h3>
            <p style="margin:0;color:var(--cinza-600)">Crie uma cópia validada dos bancos, configurações e documentos fiscais.</p>
            <div style="margin-top:16px"><button type="button" class="btn" id="btnMostrarBackup" onclick="mostrarOpcoesBackup()">Fazer backup</button></div>
            <div id="armBackupOpcoes" style="display:none;margin-top:18px">
              <div class="campo"><label><input type="radio" name="armTipoBackup" value="Rapido" checked onchange="atualizarTipoBackup()"> <b>Backup rápido — recomendado</b></label><div style="margin:5px 0 0 24px;color:var(--cinza-600);font-size:13px">Bancos, configurações, controle e auditoria. O teste ocupou 17,61 MB.</div></div>
              <div class="campo" style="margin-top:14px"><label><input type="radio" name="armTipoBackup" value="Completo" onchange="atualizarTipoBackup()"> <b>Backup completo</b></label><div style="margin:5px 0 0 24px;color:var(--cinza-600);font-size:13px">Programa, ACBr, bancos, XML, PDF, configurações, controle e auditoria.</div></div>
              <div class="campo" style="margin-top:14px"><label><input type="radio" name="armTipoBackup" value="Personalizado" onchange="atualizarTipoBackup()"> <b>Backup personalizado</b></label><div style="margin:5px 0 0 24px;color:var(--cinza-600);font-size:13px">Escolha exatamente quais componentes serão incluídos.</div></div>
              <div id="armBackupComponentes" style="display:none;margin:14px 0 0 24px;padding:12px;border:1px solid var(--cinza-200);border-radius:7px">
                <label style="display:block;margin:6px 0"><input type="checkbox" value="Bancos"> Bancos de dados</label>
                <label style="display:block;margin:6px 0"><input type="checkbox" value="XML"> Arquivos XML</label>
                <label style="display:block;margin:6px 0"><input type="checkbox" value="PDF"> Arquivos PDF</label>
                <label style="display:block;margin:6px 0"><input type="checkbox" value="Programa"> Programa</label>
                <label style="display:block;margin:6px 0"><input type="checkbox" value="ACBr"> ACBrMonitorPLUS</label>
                <label style="display:block;margin:6px 0"><input type="checkbox" value="Configuracao"> Configurações e usuários</label>
                <label style="display:block;margin:6px 0"><input type="checkbox" value="Controle"> Controle compartilhado</label>
                <label style="display:block;margin:6px 0"><input type="checkbox" value="Auditoria"> Auditoria e registros</label>
              </div>
              <div class="aviso-leitura" style="margin-top:16px"><b>Acompanhamento seguro</b><br><br>O OLV Fiscal permanecerá aberto. O andamento será exibido nesta tela até a validação final do arquivo ZIP.</div>
              <div class="login-erro" id="armBackupErro" style="display:none;margin-top:12px"></div>
              <div style="margin-top:16px"><button type="button" class="btn" id="btnIniciarBackup" onclick="iniciarBackup()">Iniciar backup</button></div>
            </div>
            <div id="armBackupStatus" style="margin-top:16px"></div>
<div style="margin-top:22px;padding-top:18px;border-top:1px solid var(--cinza-200)">
  <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
    <div><h3 style="margin:0 0 5px">Backups disponíveis</h3><div style="color:var(--cinza-600);font-size:13px">Arquivos localizados na pasta configurada, com manifesto e integridade verificados.</div></div>
    <button type="button" class="btn-link" onclick="carregarBackupsDisponiveis()">Atualizar lista</button>
  </div>
  <div id="armRestauracaoStatus" style="margin-top:14px"></div>
  <div id="armBackupLista" style="margin-top:14px"><div class="vazio">Carregando backups...</div></div>
</div>
          </div>
        </div>
        <div class="aviso-leitura" style="margin-top:18px"><b>Troca segura do local dos dados</b><br><br>O OLV Fiscal valida bancos, configurações e pastas antes da troca. Nenhum dado é movido ou copiado. A alteração grava somente config_local.json e exige reiniciar o OLV Fiscal.</div>
      </div></div>`;
    carregarStatusBackup();
    carregarBackupsDisponiveis();
    carregarStatusRestauracao();
  }catch(e){
    $('#pagina').innerHTML = `<div class="aviso-leitura">Não foi possível carregar o armazenamento: ${esc(e.message)}</div>`;
  }
}

async function alterarLocalDados(){
  const botao = $('#btnAlterarDadosRoot');
  const sucesso = $('#armSucesso');
  const erro = $('#armErro');
  const caminho = ($('#armDadosRoot').value || '').trim();
  sucesso.style.display = 'none'; erro.style.display = 'none';
  if(!caminho){ erro.textContent = 'Informe a pasta de dados existente.'; erro.style.display = 'block'; return; }
  const confirmar = window.confirm('O OLV Fiscal validará a pasta informada e alterará somente config_local.json. Nenhum banco será movido ou copiado. Continuar?');
  if(!confirmar) return;
  botao.disabled = true; botao.textContent = 'Validando estrutura...';
  try{
    const r = await apiPost('/api/admin/alterar-local-dados', {dados_root: caminho});
    $('#armDadosRoot').value = r.dados_root;
    let mensagem = r.mensagem || 'Local dos dados alterado. Reinicie o OLV Fiscal para aplicar.';
    if(r.aviso) mensagem += '\n\n' + r.aviso;
    sucesso.style.whiteSpace = 'pre-line';
    sucesso.textContent = mensagem;
    sucesso.style.display = 'block';
    sucesso.scrollIntoView({block:'nearest'});
  }catch(e){
    erro.textContent = e.message;
    erro.style.display = 'block';
    erro.scrollIntoView({block:'nearest'});
  }finally{
    botao.disabled = false; botao.textContent = 'Alterar local dos dados';
  }
}
async function salvarArmazenamento(){
  const botao = $('#btnSalvarArmazenamento');
  const sucesso = $('#armSucesso');
  const erro = $('#armErro');
  sucesso.style.display = 'none'; erro.style.display = 'none';
  botao.disabled = true; botao.textContent = 'Validando...';
  try{
    const r = await apiPost('/api/armazenamento-config', {pasta_backups: $('#armPastaBackups').value.trim()});
    $('#armPastaBackups').value = r.pasta_backups;
    sucesso.textContent = r.mensagem || 'Pasta de backups atualizada com sucesso.';
    sucesso.style.display = 'block';
  }catch(e){
    erro.textContent = e.message; erro.style.display = 'block';
  }finally{
    botao.disabled = false; botao.textContent = 'Validar e salvar caminho';
  }
}

function mostrarOpcoesBackup(){
  const area = $("#armBackupOpcoes");
  const botao = $("#btnMostrarBackup");
  const abrir = area.style.display === "none";
  area.style.display = abrir ? "block" : "none";
  botao.textContent = abrir ? "Ocultar opções" : "Fazer backup";
  if(abrir){ atualizarTipoBackup(); carregarStatusBackup(); }
}

function atualizarTipoBackup(){
  const selecionado = document.querySelector('input[name="armTipoBackup"]:checked');
  const personalizados = $("#armBackupComponentes");
  if(personalizados) personalizados.style.display = selecionado && selecionado.value === "Personalizado" ? "block" : "none";
}

async function carregarStatusBackup(){
  const area = $("#armBackupStatus");
  if(!area) return;
  clearTimeout(window._olvBackupMonitor);
  try{
    const d = await api("/api/backup-status");
    const ativo = ["iniciando","aguardando","executando","compactando","validando"].includes(d.estado);
    let progresso = Number(d.progresso);
    if(!Number.isFinite(progresso)) progresso = d.estado === "concluido" ? 100 : 0;
    progresso = Math.max(0, Math.min(100, progresso));
    if(!ativo){ area.innerHTML=""; area.style.display="none"; const botaoOculto=$("#btnIniciarBackup"); if(botaoOculto){botaoOculto.disabled=false;botaoOculto.textContent="Iniciar backup";} carregarBackupsDisponiveis(); return; }
    area.style.display="block";
    const nomes = {nunca_executado:"Nenhum backup realizado pelo botão.",aguardando:"Verificando os bancos de dados.",executando:"Copiando os componentes selecionados.",compactando:"Compactando o arquivo ZIP.",validando:"Validando o conteúdo e a integridade.",concluido:"Backup concluído e validado.",erro:"O backup apresentou erro."};
    const arquivo = d.arquivo ? `<div style="margin-top:7px;word-break:break-all"><b>Arquivo:</b> ${esc(d.arquivo)}</div>` : "";
    const quando = d.atualizado_em ? `<div style="margin-top:5px"><b>Atualizado:</b> ${esc(d.atualizado_em.replace("T"," "))}</div>` : "";
    const tipo = d.tipo ? `<div style="margin-top:5px"><b>Tipo:</b> ${esc(d.tipo)}</div>` : "";
    area.innerHTML = `<div style="padding:14px;border:1px solid var(--cinza-200);border-radius:8px"><div style="display:flex;justify-content:space-between;gap:12px"><b>${esc(nomes[d.estado] || d.estado || "Estado desconhecido")}</b><b>${progresso}%</b></div><progress max="100" value="${progresso}" style="width:100%;height:18px;margin-top:10px"></progress>${d.mensagem ? `<div style="margin-top:7px">${esc(d.mensagem)}</div>` : ""}${tipo}${quando}${arquivo}</div>`;
    const botao = $("#btnIniciarBackup");
    if(botao){ botao.disabled = ativo; botao.textContent = ativo ? "Backup em andamento..." : "Iniciar backup"; }
    if(ativo){
      window._olvBackupMonitor = setTimeout(carregarStatusBackup, 1500);
    }else if(d.estado === "concluido" || d.estado === "erro"){
      carregarBackupsDisponiveis();
    carregarStatusRestauracao();
    }
  }catch(e){
    area.textContent = "Não foi possível consultar o andamento: " + e.message;
  }
}

async function carregarBackupsDisponiveis(){
  const area = $("#armBackupLista");
  if(!area) return;

  area.innerHTML = '<div class="vazio">Validando a integridade dos backups...</div>';

  try{
    const d = await api(`/api/backups-disponiveis?_=${Date.now()}`);
    const itens = Array.isArray(d.itens) ? d.itens : [];

    if(itens.length === 0){
      area.innerHTML = `<div class="vazio">Nenhum arquivo ZIP foi encontrado em ${esc(d.pasta || "")}.</div>`;
      return;
    }

    const linhas = itens.map(b=>{
      const componentes = Array.isArray(b.componentes) && b.componentes.length
        ? b.componentes.join(", ")
        : "Não informados";

      let situacao = "Não restaurável";
      if(!b.manifesto_valido){
        situacao = b.erro_validacao || "Manifesto inválido";
      }else if(!b.hash_disponivel){
        situacao = "SHA-256 não encontrado";
      }else if(!b.hash_valido){
        situacao = b.hash_erro || "Falha na integridade SHA-256";
      }else{
        situacao = "Íntegro — SHA-256 conferido";
      }

      const restaurar = b.restauravel
        ? `<button type="button" class="btn-link" onclick='iniciarRestauracao(${JSON.stringify(b.caminho_relativo)},${JSON.stringify(b.nome)})'>Restaurar</button>`
        : '<span style="color:var(--cinza-500)">Indisponível</span>';

      const excluir = `<button type="button" class="btn-link" style="color:#b42318" onclick='excluirBackup(${JSON.stringify(b.caminho_relativo)},${JSON.stringify(b.nome)})'>Excluir</button>`;

      return `<tr>
        <td>${esc((b.criado_em || b.modificado_em || "").replace("T"," "))}</td>
        <td><b>${esc(b.nome)}</b><br><small class="mono">${esc(b.caminho_relativo || b.nome)}</small></td>
        <td>${esc(b.tipo || "Não identificado")}</td>
        <td>${esc(String(b.tamanho_mb || 0).replace(".",","))} MB</td>
        <td>${esc(componentes)}</td>
        <td>${esc(situacao)}</td>
        <td><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">${restaurar}${excluir}</div></td>
      </tr>`;
    }).join("");

    area.innerHTML = `
      <div style="margin-bottom:10px">
        <b>${itens.length}</b> backup(s) encontrado(s) e verificado(s) na pasta configurada.
      </div>
      <div class="tabela-rolagem">
        <table>
          <thead>
            <tr>
              <th>Data</th>
              <th>Arquivo</th>
              <th>Tipo</th>
              <th>Tamanho</th>
              <th>Componentes</th>
              <th>Integridade</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>${linhas}</tbody>
        </table>
      </div>`;
  }catch(e){
    area.innerHTML = `<div class="login-erro">Não foi possível validar os backups: ${esc(e.message)}</div>`;
  }
}

async function excluirBackup(caminhoRelativo,nome){
  const confirmado = confirm(
    `Excluir definitivamente o backup abaixo?\n\n${nome}\n\nO arquivo ZIP e seu SHA-256 serão removidos.`
  );
  if(!confirmado) return;

  try{
    const r = await apiPost("/api/backup-excluir", {
      caminho_relativo: caminhoRelativo
    });
    toast(r.mensagem || "Backup excluído com sucesso.");
    await carregarBackupsDisponiveis();
  }catch(e){
    alert(e.message || "Não foi possível excluir o backup.");
  }
}

async function carregarStatusRestauracao(){
  const area = $("#armRestauracaoStatus");
  if(!area) return;
  try{
    const d = await api("/api/restauracao-status");
    if(d.estado === "nunca_executada"){ area.innerHTML = ""; return; }
    const restauracaoAtiva=["aguardando","validando","protegendo","restaurando","verificando","rollback"].includes(d.estado);
    if(!restauracaoAtiva){area.innerHTML="";return;}
    const nomes = {aguardando:"Restauração aguardando fechamento.",validando:"Validando backup.",validado:"Backup validado.",protegendo:"Criando backup de segurança.",restaurando:"Restauração em andamento.",verificando:"Verificando arquivos restaurados.",concluido:"Última restauração concluída.",rollback:"Executando rollback.",erro:"Restauração cancelada e estado anterior recuperado.",erro_critico:"Erro crítico na restauração."};
    const progresso = Math.max(0,Math.min(100,Number(d.progresso)||0));
    area.innerHTML = `<div style="padding:14px;border:1px solid var(--cinza-200);border-radius:8px;margin-bottom:14px"><div style="display:flex;justify-content:space-between;gap:12px"><b>${esc(nomes[d.estado] || d.estado)}</b><b>${progresso}%</b></div><progress max="100" value="${progresso}" style="width:100%;height:18px;margin-top:10px"></progress>${d.mensagem ? `<div style="margin-top:7px">${esc(d.mensagem)}</div>` : ""}${d.backup_seguranca ? `<div style="margin-top:7px;word-break:break-all"><b>Backup de segurança:</b> ${esc(d.backup_seguranca)}</div>` : ""}</div>`;
  }catch(e){
    area.innerHTML = `<div class="login-erro">Não foi possível consultar a restauração: ${esc(e.message)}</div>`;
  }
}

async function iniciarRestauracao(caminhoRelativo,nome){
  const confirmacao = `Restaurar o backup ${nome}? Antes da alteração será criado automaticamente um backup do estado atual. O OLV Fiscal e o ACBr serão fechados.`;
  if(!window.confirm(confirmacao)) return;
  try{
    const r = await apiPost("/api/restauracao-iniciar", {nome,caminho_relativo:caminhoRelativo});
    document.body.innerHTML = `<div style="min-height:100vh;display:flex;align-items:center;justify-content:center;padding:30px;font-family:Arial,sans-serif"><div style="max-width:650px;text-align:center"><h2>Restauração iniciada</h2><p>${esc(r.mensagem)}</p><p>Após a conclusão, abra novamente o OLV Fiscal e consulte esta Central.</p></div></div>`;
  }catch(e){
    window.alert("Não foi possível iniciar a restauração: " + e.message);
  }
}

async function iniciarBackup(){
  const erro = $("#armBackupErro");
  const botao = $("#btnIniciarBackup");
  erro.style.display = "none";
  const selecionado = document.querySelector('input[name="armTipoBackup"]:checked');
  const tipo = selecionado ? selecionado.value : "Rapido";
  const componentes = tipo === "Personalizado" ? Array.from(document.querySelectorAll("#armBackupComponentes input:checked")).map(x=>x.value) : [];
  if(tipo === "Personalizado" && componentes.length === 0){
    erro.textContent = "Escolha pelo menos um componente.";
    erro.style.display = "block";
    return;
  }
  const descricao = tipo === "Rapido" ? "bancos, configurações, controle e auditoria" : tipo === "Completo" ? "programa, ACBr e todos os dados fiscais" : componentes.join(", ");
  if(!window.confirm(`Será criado um backup ${tipo.toLowerCase()} contendo: ${descricao}. O sistema permanecerá aberto e mostrará o progresso. Continuar?`)) return;
  botao.disabled = true;
  botao.textContent = "Iniciando...";
  try{
    await apiPost("/api/backup-iniciar", {tipo, componentes});
    $("#armBackupOpcoes").style.display = "block";
    await carregarStatusBackup();
  }catch(e){
    erro.textContent = e.message;
    erro.style.display = "block";
    botao.disabled = false;
    botao.textContent = "Iniciar backup";
  }
}

let coordenadorUrlSugerida='';
async function pgSessoes(){
  $('#pagina').innerHTML=`<div class="topo"><div><h1>Sessões e celular</h1><p>Controle exclusivo de edição e acesso móvel somente para consulta</p></div></div><div class="painel"><div id="sessoesConteudo" class="vazio">Carregando…</div></div>`;
  const alvo=$('#sessoesConteudo');
  try{
    const d=await api('/api/admin/coordenador/status');
    coordenadorUrlSugerida=d.url_sugerida||d.url||'';
    if(!d.configurado){
      alvo.className='';
      alvo.innerHTML=`<div class="aviso-leitura"><b>Controle central ainda não configurado.</b><br>Ative no computador que permanecerá ligado durante o uso do OLV Fiscal. Os demais computadores receberão a configuração pela pasta de dados, mas os sinais de presença não dependem da sincronização do OneDrive.</div><div style="padding:18px"><button class="btn" onclick="ativarCoordenador()">Usar este computador como coordenador</button></div>`;
      return;
    }
    const sessoes=d.sessoes||[];
    alvo.className='';
    alvo.innerHTML=`<div style="padding:18px"><div class="info-grid"><div class="info-item"><div class="k">Coordenador</div><div class="v">${esc(d.computador_coordenador)}</div></div><div class="info-item"><div class="k">Endereço interno</div><div class="v mono">${esc(d.url)}</div></div><div class="info-item"><div class="k">Situação</div><div class="v">${d.disponivel?'Disponível':'Indisponível'}</div></div><div class="info-item"><div class="k">Aplicativo móvel</div><div class="v mono">${esc(d.mobile_url||'')}</div></div></div>${d.este_e_coordenador?'':'<div class="aviso-leitura" style="margin-top:14px">Este computador usa o coordenador '+esc(d.computador_coordenador)+'.</div>'}<h3 style="margin-top:22px">Sessões ativas</h3><div class="sessao-grade">${sessoes.length?sessoes.map(s=>`<div class="sessao-item"><b>${esc(s.nome_usuario||s.usuario)}</b><br><span>${esc(s.computador)}</span><br><span>${esc(s.empresa_id)} · ${s.edicao?'<b>EDIÇÃO</b>':'somente leitura'}${s.tipo_cliente==='mobile'?' · celular':''}</span></div>`).join(''):'<div class="vazio">Nenhuma sessão ativa.</div>'}</div><div class="aviso-leitura" style="margin-top:18px"><b>Celular:</b> conectado ao mesmo Wi‑Fi, abra o endereço acima terminado em <span class="mono">/mobile</span>. O acesso móvel é sempre somente leitura. Para instalar como PWA completa será necessário HTTPS seguro.</div></div>`;
  }catch(e){alvo.className='';alvo.innerHTML=`<div class="aviso-leitura">${esc(e.message)}</div>`;}
}
async function ativarCoordenador(){
  if(!confirm('Usar este computador como coordenador central das sessões?\n\nEle deverá permanecer ligado enquanto os outros computadores estiverem usando o OLV Fiscal.'))return;
  const url=prompt('Endereço interno deste computador para os outros equipamentos:',coordenadorUrlSugerida||'');
  if(url===null)return;
  try{const r=await apiPost('/api/admin/coordenador/ativar',{url:url.trim(),expiracao_segundos:60});window.SESSAO.coordenacao=r.coordenacao;aplicarSessaoNaInterface(window.SESSAO);await pgSessoes();}
  catch(e){alert('Não foi possível ativar o coordenador: '+e.message);}
}

function pgSeguranca(){
  const usuario = (SESSAO && (SESSAO.nome || SESSAO.usuario)) || '';

  $('#pagina').innerHTML = `
    <div class="topo">
      <div>
        <h1>Segurança</h1>
        <p>Senha e segurança da conta atual</p>
      </div>
    </div>
    <div class="painel">
      <div style="padding:18px">
        <div class="info-grid">
          <div class="info-item">
            <div class="k">Usuário conectado</div>
            <div class="v">${esc(usuario)}</div>
          </div>
        </div>
        <div style="margin-top:18px">
          <button type="button" class="btn" onclick="trocarSenha()">Alterar minha senha</button>
        </div>
      </div>
    </div>`;
}
const paginas = {
  dashboard: pgDashboard,
  importar: pgImportar,
  devolucao: pgDevolucao,
  naturezas: () => pgNaturezas('nat'),
  regras: () => pgNaturezas('regra'),
  empresa: pgEmpresa,
  armazenamento: pgArmazenamento,
  certificado: pgCertificado,
  usuarios: pgUsuarios,
  seguranca: pgSeguranca,
  entradas: () => pgNotas('entrada'),
  emitidas: () => pgNotas('saida'),  rascunhos: pgRascunhos,
  cadastros: () => pgCadastrosUnificados(),
  'cad-clientes': () => pgCadastrosUnificados('cliente'),
  'cad-fornecedores': () => pgCadastrosUnificados('fornecedor'),
  'cad-transportadoras': () => pgCadastrosUnificados('transportadora'),
  'cad-categorias': () => pgCatalogoCadastros('categorias'),
  'cad-grupos': () => pgCatalogoCadastros('grupos'),
  clientes: () => pgCadastrosUnificados('cliente'),
  transportadoras: () => pgCadastrosUnificados('transportadora'),
};
