import {CCE_CONDITIONS} from './fiscal-actions.mjs';
export function createFiscalActionPDF({PDFDocument,StandardFonts,rgb}){return async(doc,event)=>{
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold),page=pdf.addPage([595.28,841.89]);let y=792;
 const clean=v=>String(v??'').normalize('NFC').replace(/[^\x20-\x7e\xa0-\xff]/g,' ');
 const text=(value,size=10,strong=false)=>{let line='';for(const word of clean(value).split(/\s+/)){const next=line?line+' '+word:word;if(font.widthOfTextAtSize(next,size)>510&&line){page.drawText(line,{x:42,y,size,font:strong?bold:font});y-=size+5;line=word;}else line=next;}if(line){page.drawText(line,{x:42,y,size,font:strong?bold:font});y-=size+5;}};
 if(doc.environment===2){text('HOMOLOGACAO - SEM VALOR FISCAL',13,true);y-=12;}
 text(event.kind==='CCE'?'CARTA DE CORRECAO ELETRONICA':'EVENTO DE CANCELAMENTO DA NF-e',16,true);y-=16;
 text(doc.payload.issuer.razao||doc.payload.issuer.nome,12,true);text('CNPJ: '+doc.payload.issuer.cnpj);text('NF-e '+doc.number+' / serie '+doc.series+' | Sequencia do evento: '+event.sequence);text('Chave: '+doc.access_key,9);text('Situacao: '+event.status+' | Protocolo do evento: '+(event.protocol||'NAO REGISTRADO'));text('Data do evento: '+event.created_at,9);y-=22;
 text(event.kind==='CCE'?'CORRECAO REGISTRADA':'JUSTIFICATIVA',11,true);text(event.text,10);y-=22;
 if(event.kind==='CCE'){text('CONDICOES DE USO',11,true);text(CCE_CONDITIONS,8);y-=18;}
 if(event.status!=='AUTORIZADO')text('PREVIA - EVENTO AINDA NAO CONFIRMADO PELA SEFAZ',12,true);
 text('Representacao auxiliar do evento. Conserve o XML processado junto a NF-e.',8);
 page.drawText('OLV Fiscal RHCS | 1 / 1',{x:42,y:25,size:8,font,color:rgb(.4,.4,.4)});return pdf.save();
};}
