import { stockEvents } from './estoque.mjs';
import { compareEvents } from './conciliar.mjs';

const endpoint='https://kvfjjtkwxxbvzlicwnrz.supabase.co/functions/v1/reparos-tecnicos-hml-api/api/conferencia';
const problem=(message,status)=>Object.assign(new Error(message),{status});

export function connection({renewToken,permitted,revoke,readStock}) {
  let mode='demo',reading=0,period={};
  async function call(suffix='',data) {
    const send=async force=>{
      const token=await renewToken(force);
      if(!token) throw problem('Entre pelo Portal Livion.',401);
      return fetch(endpoint+suffix,{
        method:data?'POST':'GET',cache:'no-store',credentials:'omit',redirect:'error',
        referrerPolicy:'no-referrer',signal:AbortSignal.timeout(25000),
        headers:{Authorization:'Bearer '+token,...(data?{'Content-Type':'application/json'}:{})},
        body:data ? JSON.stringify(data) : undefined
      });
    };
    let result=await send(false);
    if(!data && result.status===401) result=await send(true);
    if([401,403].includes(result.status)){
      revoke();
      throw problem('Sessão sem acesso à conferência.',result.status);
    }
    const payload=await result.json().catch(()=>null);
    if(!result.ok || !payload)throw problem(payload?.error||'Conferência indisponível. Tente atualizar.',result.status);
    return payload;
  }
  const params=dates=>'?'+new URLSearchParams(dates);
  async function load(next,dates) {
    const seq=++reading;
    if(!permitted()) throw problem('Abra novamente pelo Portal.',403);
    mode=next;
    period=dates;
    if(next==='demo') return call(params(dates));
    const access=await call('/acesso');
    if(!access.allowed || !permitted())throw problem('Acesso não liberado.',403);
    // A mesma fonte e normalização do relatório de movimentações da tela de estoque.
    // Somente o dispositivo do operador lê os solicitantes. A API de reparos não recebe a lista.
    const [data,simulation]=await Promise.all([readStock(),call(params(dates))]);
    if(seq!==reading || !permitted()) throw problem('Atualize a consulta.',409);
    if(!data?.user?.administrator ||
      !Array.isArray(data.recent) || !Array.isArray(data.stock) || !Array.isArray(data.requesters))
      throw problem('Não foi possível validar as saídas do Estoque.',403);
    const events=stockEvents(data);
    const report=compareEvents({...events,available:false},dates);
    for(const row of report.rows) {
      row.returned=null;
      // Uma hipótese só é calculada após escolha explícita na tela. Nunca se liga
      // um nome de teste ao solicitante real nem se envia sua identidade ao reparo.
      row.tests=simulation.rows.filter(r=>r.productId===row.productId && r.unit===row.unit &&
        r.uses.length && r.uses.every(use=>/^RT-\d+$/.test(use.id)));
    }
    report.rows.sort((a,b)=>b.withdrawals.at(-1).at.localeCompare(a.withdrawals.at(-1).at));
    report.alerts.unshift('Apenas consulta. Não há registro padronizado de devolução vinculada no Estoque. Estornos não são devoluções.');
    return report;
  }
  async function save(data) {
    if(!permitted() || mode!=='demo') throw problem('Somente a simulação aceita justificativas.',403);
    return call(params(period),data);
  }
  return {load,save,check:()=>call('/acesso')};
}
