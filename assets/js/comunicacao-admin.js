"use strict";
document.addEventListener("DOMContentLoaded",()=>{
 const el=id=>document.getElementById(id), list=el("com-lista-retorno"), sends=el("com-lista-envios"), queue=el("com-lista-espera");
 if(!list||!sends||!queue)return;
 const moneyDate=value=>value?new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short"}).format(new Date(value)):"—";
 const moneyDateTime=value=>value?new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(new Date(value)):"—";
 const titleStatus=value=>({pendente:"Pendente",processando:"Em processamento",enviado:"Enviado",falha:"Falhou",ignorado:"Ignorado",cancelado:"Cancelado"}[value]||value||"—");
 const waitStatus=value=>({aguardando:"Aguardando vaga",avisado:"Vaga oferecida ao cliente",reservado:"Agendamento confirmado",cancelado:"Saiu da lista",expirado:"Prazo encerrado"}[value]||value||"—");
 const say=(message,error=false)=>{const box=el("com-aviso");box.textContent=message;box.className=message?(error?"alert alert-danger":"alert alert-info"):"";};
 async function api(path){const r=await fetch(path,{credentials:"same-origin",cache:"no-store"});const d=await r.json();if(!r.ok)throw Error(d.mensagem||"Falha na consulta.");return d;}
 function empty(target,message){target.replaceChildren(Object.assign(document.createElement("p"),{textContent:message}));}
 function renderClients(rows){
  list.replaceChildren();
  if(!rows.length){empty(list,"Nenhum cliente aguardando retorno neste momento.");return;}
  for(const c of rows){
   const card=document.createElement("article");card.className="com-card";
   const info=document.createElement("div"),name=document.createElement("strong"),meta=document.createElement("p");
   name.textContent=c.nome;meta.textContent="Última visita "+moneyDate(c.ultima_visita)+" · "+c.dias_sem_voltar+" dias sem voltar · "+c.atendimentos+" atendimentos";
   info.append(name,meta);card.append(info);
   const digits=String(c.whatsapp||"").replace(/\D/g,"");
   if(digits){
    const number=digits.startsWith("55")?digits:"55"+digits;
    const msg="Olá, "+c.nome+"! Aqui é da Barbearia Bilhalva. Já faz um tempinho desde seu último atendimento. Temos horários disponíveis. Se quiser, veja os horários pelo nosso site.";
    const link=document.createElement("a");link.className="com-whatsapp";link.href="https://wa.me/"+number+"?text="+encodeURIComponent(msg);link.target="_blank";link.rel="noopener noreferrer";link.textContent="Preparar convite no WhatsApp";card.append(link);
   }else card.append(Object.assign(document.createElement("span"),{className:"com-no-phone",textContent:"WhatsApp não cadastrado"}));
   list.append(card);
  }
 }
 function renderSends(rows){
  sends.replaceChildren();
  if(!rows.length){empty(sends,"Ainda não há avisos registrados.");return;}
  for(const r of rows){
   const card=document.createElement("article");card.className="com-card com-send";
   const left=document.createElement("div"),name=document.createElement("strong"),meta=document.createElement("p");
   name.textContent=(r.cliente||"Cliente")+" · "+(r.servico||"Atendimento");
   meta.textContent=(r.canal||"")+" · "+moneyDate(r.enviar_em)+" · "+titleStatus(r.status);
   left.append(name,meta);const badge=document.createElement("span");badge.className="com-status status-"+String(r.status||"").toLowerCase();badge.textContent=titleStatus(r.status);card.append(left,badge);sends.append(card);
  }
 }
 function renderWaitlist(rows){
  queue.replaceChildren();
  if(!rows.length){empty(queue,"Nenhum cliente aguardando vaga neste momento.");return;}
  for(const item of rows){
   const card=document.createElement("article");card.className="com-card";
   const info=document.createElement("div"),name=document.createElement("strong"),meta=document.createElement("p"),state=document.createElement("p");
   name.textContent=item.nome||"Cliente";
   meta.textContent=(item.servico||"Serviço")+" · "+moneyDate(item.data_desejada.slice(0,10)+"T12:00:00-03:00")+" · "+(item.barbeiro||"qualquer profissional");
   state.textContent=waitStatus(item.status)+(item.vaga_data_hora?" · "+moneyDateTime(item.vaga_data_hora):"");
   info.append(name,meta,state);card.append(info);
   if(item.status==="avisado"&&item.whatsapp){
    const digits=String(item.whatsapp).replace(/\D/g,"");
    if(digits){const msg="Olá, "+(item.nome||"tudo bem")+"! Abriu um horário para "+item.servico+" em "+moneyDateTime(item.vaga_data_hora)+" na Barbearia Bilhalva. Para garantir, confirme na sua área do cliente dentro do prazo exibido.";const link=document.createElement("a");link.className="com-whatsapp";link.href="https://wa.me/"+(digits.startsWith("55")?digits:"55"+digits)+"?text="+encodeURIComponent(msg);link.target="_blank";link.rel="noopener noreferrer";link.textContent="Preparar aviso no WhatsApp";card.append(link);}
   }
   queue.append(card);
  }
 }
 async function refresh(){
  say("Atualizando dados...");
  list.setAttribute("aria-busy","true");sends.setAttribute("aria-busy","true");
  try{
   const days=el("com-periodo").value;
   const [clients,logs,waiting]=await Promise.all([api("/api/v11/admin/comunicacao/retorno?dias="+days),api("/api/v11/admin/comunicacao/envios"),api("/api/v11/admin/comunicacao/lista-espera")]);
   renderClients(clients.clientes||[]);renderSends(logs.envios||[]);renderWaitlist(waiting.lista||[]);
   el("com-retorno").textContent=(clients.clientes||[]).length;
   const rows=logs.envios||[];
   el("com-enviados").textContent=rows.filter(r=>r.status==="enviado").length;
   el("com-pendentes").textContent=rows.filter(r=>["pendente","processando"].includes(r.status)).length;
   el("com-falhas").textContent=rows.filter(r=>r.status==="falha").length;
   el("com-espera").textContent=(waiting.lista||[]).length;
   say("");
  }catch(e){say(e.message,true);empty(list,"Não foi possível carregar os clientes.");empty(sends,"Não foi possível carregar os avisos.");empty(queue,"Não foi possível carregar a lista de espera.");}
  finally{list.removeAttribute("aria-busy");sends.removeAttribute("aria-busy");}
 }
 el("com-atualizar").addEventListener("click",refresh);
 el("com-periodo").addEventListener("change",refresh);
 document.querySelector('#menu-admin [data-secao="mensagens"]')?.addEventListener("click",refresh);
 refresh();
});
