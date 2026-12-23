"use strict";
const crypto = require("node:crypto");
const webpush = require("web-push");
const PREFIX = "/api/v11/push";
const ROLE = `(u.perfil='admin' OR (p.ativo AND b.ativo AND p.barbeiro_id=$2))`;
const JOINS = `JOIN public.usuarios u ON u.id=d.usuario_id AND u.sessao_versao=d.sessao_versao
 LEFT JOIN public.permissoes_usuarios p ON p.usuario_id=u.id
 LEFT JOIN public.barbeiros b ON b.id=p.barbeiro_id`;
const kinds = {novo:"novos",reagendamento:"novos",cancelamento:"cancelamentos",lembrete:"lembretes",vaga_lista:"novos"};
function validEndpoint(value){
 if(typeof value!=="string"||value.length>2048)return false;
 try{
  const u=new URL(value);
  return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.hash&&
   ["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"].includes(u.hostname)&&u.pathname.length>1;
 }catch{return false;}
}
function validKey(s,n){
 if(typeof s!=="string"||!/^[-_A-Za-z0-9]+$/.test(s))return false;
 const b=Buffer.from(s,"base64url");
 return b.length===n&&b.toString("base64url")===s;
}
function validSubscription(s){
 if(!s||!validEndpoint(s.endpoint)||!validKey(s.keys?.p256dh,65)||!validKey(s.keys?.auth,16))return false;
 try{crypto.ECDH.convertKey(Buffer.from(s.keys.p256dh,"base64url"),"prime256v1");return true;}catch{return false;}
}
function config(env=process.env){
 try{
  const raw=env.BILHALVA_WEB_PUSH_PRIVATE_KEY;
  if(!validKey(raw,32))return null;
  const key=crypto.createECDH("prime256v1");key.setPrivateKey(Buffer.from(raw,"base64url"));
  return {publicKey:key.getPublicKey().toString("base64url"),privateKey:raw,subject:"https://hads-gilsang.onrender.com/"};
 }catch{return null;}
}
function payload(kind,date,scope="equipe"){
 const title={novo:"Novo agendamento",reagendamento:"Horário alterado",cancelamento:"Agendamento cancelado",lembrete:"Próximo atendimento",vaga_lista:"Vaga liberada na lista de espera",teste:"Notificações ativadas"}[kind];
 const time=date?new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(new Date(date)):"";
 if(scope==="cliente"){
  if(kind==="vaga_lista")return {title,body:time?time+" • Confirme na sua área em até 10 minutos.":"Confirme a vaga na sua área em até 10 minutos.",url:"/meus-agendamentos.html#lista-espera-cliente"};
  const clienteTitle={novo:"Agendamento confirmado",reagendamento:"Seu horário foi alterado",cancelamento:"Seu agendamento foi cancelado",lembrete:"Seu atendimento está chegando",teste:"Notificações ativadas"}[kind];
  return {title:clienteTitle,body:time?time+" • Consulte seus agendamentos.":"Seu dispositivo pode receber avisos da Bilhalva.",url:"/meus-agendamentos.html"};
 }
 return {title,body:time?time+" • Abra a agenda para conferir.":"Seu dispositivo pode receber avisos da Bilhalva.",url:"/gestao-v11.html"};
}
function mountPush(app,{pool,autenticar,env=process.env,send=webpush.sendNotification}){
 const cfg=config(env);
 const enabled=async()=>{if(!cfg)return false;try{await pool.query("SELECT cliente_novos,cliente_cancelamentos,cliente_lembretes FROM public.push_dispositivos LIMIT 0");return true;}catch{return false;}};
 const staff=async(req,res,next)=>{
  try{
   const {rows:[u]}=await pool.query(`SELECT u.id,u.sessao_versao FROM public.usuarios u
    LEFT JOIN public.permissoes_usuarios p ON p.usuario_id=u.id AND p.ativo
    LEFT JOIN public.barbeiros b ON b.id=p.barbeiro_id AND b.ativo
    WHERE u.id=$1 AND (u.perfil='admin' OR b.id IS NOT NULL)`,[req.usuario.id]);
   if(!u)return res.status(403).json({mensagem:"Acesso exclusivo da equipe."});
   req.pushUser=u;next();
  }catch(e){res.status(503).json({mensagem:"Notificações indisponíveis."});}
 };
 const wrap=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){console.error("Web Push:",e.code||e.name);res.status(503).json({mensagem:"Não foi possível concluir. Tente novamente."});}};
 const customer=async(req,res,next)=>{
  try{
   const {rows:[u]}=await pool.query("SELECT id,sessao_versao FROM public.usuarios WHERE id=$1",[req.usuario.id]);
   if(!u)return res.status(401).json({mensagem:"Entre na sua conta."});
   req.pushUser=u;next();
  }catch(e){res.status(503).json({mensagem:"Notificações indisponíveis."});}
 };
 const deliver=(d,body)=>send({endpoint:d.endpoint,keys:{p256dh:d.p256dh,auth:d.auth}},JSON.stringify(body),{vapidDetails:cfg,TTL:300,urgency:"high",timeout:8000});
 for(const scope of ["equipe","cliente"]){
  const client=scope==="cliente";
  const prefix=PREFIX+(client?"/cliente":"");
  const guard=[autenticar,client?customer:staff];
  const preferences=[...new Set(Object.values(kinds))];
  const columns=preferences.map(k=>client?"cliente_"+k:k);
  const others=preferences.map(k=>client?k:"cliente_"+k);
  const fields=columns.map((c,i)=>c+" AS "+preferences[i]).join(",");
  const active=columns.join(" OR "),otherActive=others.join(" OR ");
  app.get(prefix+"/config",...guard,wrap(async(req,res)=>res.json({enabled:await enabled(),publicKey:cfg?.publicKey||null})));
  app.post(prefix+"/state",...guard,wrap(async(req,res)=>{
   const endpoint=req.body?.endpoint;
   if(!validEndpoint(endpoint))return res.status(400).json({mensagem:"Dispositivo inválido."});
   const {rows:[d]}=await pool.query(`SELECT ${fields},(${active}) AS active FROM public.push_dispositivos WHERE endpoint=$1 AND usuario_id=$2 AND sessao_versao=$3`,[endpoint,req.pushUser.id,req.pushUser.sessao_versao]);
   res.json({active:!!d?.active,preferences:d?.active?{novos:d.novos,cancelamentos:d.cancelamentos,lembretes:d.lembretes}:null});
  }));
  app.put(prefix+"/subscription",...guard,wrap(async(req,res)=>{
   const {subscription:s,preferences:p}=req.body||{};
   if(!cfg)return res.status(503).json({mensagem:"Envio ainda indisponível."});
   if(!validSubscription(s)||!p||Object.values(kinds).some(k=>typeof p[k]!=="boolean")||!Object.values(kinds).some(k=>p[k]))return res.status(400).json({mensagem:"Selecione ao menos um aviso e autorize o dispositivo."});
   // One browser subscription belongs to one authenticated account; the two sets of consent are independent.
   const {rowCount}=await pool.query(`INSERT INTO public.push_dispositivos(usuario_id,sessao_versao,endpoint,p256dh,auth,${columns.join(",")},${others.join(",")})
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,false,false,false)
    ON CONFLICT(endpoint) DO UPDATE SET sessao_versao=excluded.sessao_versao,p256dh=excluded.p256dh,auth=excluded.auth,${columns.map(c=>c+"=excluded."+c).join(",")}
    WHERE push_dispositivos.usuario_id=excluded.usuario_id`,[req.pushUser.id,req.pushUser.sessao_versao,s.endpoint,s.keys.p256dh,s.keys.auth,p.novos,p.cancelamentos,p.lembretes]);
   if(!rowCount)return res.status(409).json({mensagem:"Este dispositivo está vinculado a outra conta. Desative os avisos naquela conta primeiro."});
   if(p.lembretes){
    const recipients=client?"a.usuario_id=d.usuario_id":"(u.perfil='admin' OR (p.ativo AND b.ativo AND p.barbeiro_id=a.barbeiro_id))";
    await pool.query(`INSERT INTO public.push_fila(dispositivo_id,usuario_id,agendamento_id,tipo,data_hora,barbeiro_id,enviar_em)
     SELECT d.id,d.usuario_id,a.id,'lembrete',a.data_hora,a.barbeiro_id,a.data_hora-interval '30 minutes'
     FROM public.push_dispositivos d ${JOINS} CROSS JOIN public.agendamentos a
     WHERE d.endpoint=$1 AND d.usuario_id=$2 AND ${recipients} AND d.${columns[2]}
      AND a.status='agendado' AND a.data_hora>now()+interval '30 minutes' ${client?"":"AND a.data_hora<now()+interval '30 days'"}
     ON CONFLICT DO NOTHING`,[s.endpoint,req.pushUser.id]);
   }
   res.json({mensagem:"Avisos salvos neste dispositivo."});
  }));
  app.delete(prefix+"/subscription",...guard,wrap(async(req,res)=>{
   if(!validEndpoint(req.body?.endpoint))return res.status(400).json({mensagem:"Dispositivo inválido."});
   const {rows:[d]}=await pool.query(`UPDATE public.push_dispositivos SET ${columns.map(c=>c+"=false").join(",")}
    WHERE endpoint=$1 AND usuario_id=$2 RETURNING id,(${otherActive}) AS keep`,[req.body.endpoint,req.pushUser.id]);
   // If the other channel is still opted in, never unsubscribe the shared browser endpoint.
   // If the endpoint was not owned by this account, also leave its browser inscription alone.
   if(d&&!d.keep)await pool.query(`DELETE FROM public.push_dispositivos WHERE id=$1 AND NOT (novos OR cancelamentos OR lembretes OR cliente_novos OR cliente_cancelamentos OR cliente_lembretes)`,[d.id]);
   res.json({mensagem:"Avisos desativados neste dispositivo.",keepSubscription:!d||d.keep});
  }));
  app.post(prefix+"/test",...guard,wrap(async(req,res)=>{
   if(!cfg||!validEndpoint(req.body?.endpoint))return res.status(400).json({mensagem:"Ative os avisos primeiro."});
   const {rows:[d]}=await pool.query(`UPDATE public.push_dispositivos SET teste_em=now()
    WHERE endpoint=$1 AND usuario_id=$2 AND sessao_versao=$3 AND (${active}) AND (teste_em IS NULL OR teste_em<now()-interval '1 minute') RETURNING *`,[req.body.endpoint,req.pushUser.id,req.pushUser.sessao_versao]);
   if(!d)return res.status(429).json({mensagem:"Ative os avisos ou aguarde um minuto."});
   try{await deliver(d,payload("teste",null,scope));res.json({mensagem:"Notificação de teste enviada ao serviço de entrega."});}
   catch(e){if([404,410].includes(e.statusCode))await pool.query("DELETE FROM public.push_dispositivos WHERE id=$1",[d.id]);res.status(502).json({mensagem:"Não foi possível enviar o teste. Reative as notificações."});}
  }));
 }
 async function enqueue(id,kind){
  if(!cfg||!["novo","reagendamento","cancelamento"].includes(kind))return;
  try{
   const {rows:[a]}=await pool.query("SELECT id,usuario_id,barbeiro_id,data_hora,status FROM public.agendamentos WHERE id=$1",[id]);
   if(!a||a.status!==(kind==="cancelamento"?"cancelado":"agendado"))return;
   if(kind==="cancelamento"||kind==="reagendamento")await pool.query("UPDATE public.push_fila SET estado='ignorado' WHERE agendamento_id=$1 AND estado='pendente' AND tipo IN ('novo','reagendamento','lembrete')",[id]);
   const eventTypes=kind==="novo"?["novo","lembrete"]:kind==="cancelamento"?["cancelamento"]:["reagendamento","lembrete"];
   for(const type of eventTypes){
    const at=type==="lembrete"?new Date(new Date(a.data_hora).getTime()-30*60000):new Date();
    if(type==="lembrete"&&at<=new Date())continue;
    await pool.query(`INSERT INTO public.push_fila(dispositivo_id,usuario_id,agendamento_id,tipo,data_hora,barbeiro_id,enviar_em)
     SELECT d.id,d.usuario_id,$1,$3,$4,$2,$5 FROM public.push_dispositivos d ${JOINS}
     WHERE ((${ROLE} AND d.${kinds[type]}) OR (d.usuario_id=$6 AND d.cliente_${kinds[type]})) ON CONFLICT(dispositivo_id,agendamento_id,tipo)
     DO UPDATE SET estado='pendente',data_hora=excluded.data_hora,barbeiro_id=excluded.barbeiro_id,enviar_em=excluded.enviar_em,tentativas=0,processamento_em=NULL
     WHERE push_fila.data_hora<>excluded.data_hora OR push_fila.barbeiro_id<>excluded.barbeiro_id`,[id,a.barbeiro_id,type,a.data_hora,at,a.usuario_id]);
   }
   void tick();
  }catch(e){console.error("Fila Web Push:",e.code||e.name);}
 }
 async function enqueueWaitlist(user,appointmentId,date){
  if(!cfg)return;
  try{
   const {rows:[a]}=await pool.query("SELECT id,barbeiro_id,data_hora,status FROM public.agendamentos WHERE id=$1",[appointmentId]);
   if(!a||a.status!=="cancelado"||+new Date(a.data_hora)!==+new Date(date)||new Date(date)<=new Date())return;
   await pool.query(`INSERT INTO public.push_fila(dispositivo_id,usuario_id,agendamento_id,tipo,data_hora,barbeiro_id,enviar_em)
    SELECT d.id,d.usuario_id,$1,'vaga_lista',$2,$3,now() FROM public.push_dispositivos d
    JOIN public.usuarios u ON u.id=d.usuario_id AND u.sessao_versao=d.sessao_versao
    WHERE d.usuario_id=$4 AND d.cliente_novos ON CONFLICT DO NOTHING`,[appointmentId,date,a.barbeiro_id,user]);
   void tick();
  }catch(e){console.error("Aviso de vaga da lista de espera:",e.code||e.name);}
 }
 let running=false;
 async function tick(){
  if(!cfg||running)return;running=true;
  try{
   await pool.query(`UPDATE public.push_fila SET estado=CASE WHEN tentativas>=3 THEN 'falha' ELSE 'pendente' END,processamento_em=NULL
    WHERE estado='processando' AND processamento_em<now()-interval '2 minutes'`);
   const {rows:jobs}=await pool.query(`WITH pick AS (SELECT id FROM public.push_fila WHERE estado='pendente' AND enviar_em<=now() AND tentativas<3 ORDER BY enviar_em,id LIMIT 10 FOR UPDATE SKIP LOCKED)
    UPDATE public.push_fila j SET estado='processando',tentativas=j.tentativas+1,processamento_em=now() FROM pick WHERE j.id=pick.id RETURNING j.*`);
   await Promise.allSettled(jobs.map(async j=>{
    const settle=(state,retry=false)=>pool.query(`UPDATE public.push_fila SET estado=$2,processamento_em=NULL,enviar_em=CASE WHEN $3 THEN now()+interval '30 seconds' ELSE enviar_em END WHERE id=$1 AND estado='processando'`,[j.id,state,retry]);
    try{
     const {rows:[d]}=await pool.query(`SELECT d.endpoint,d.p256dh,d.auth,a.status,a.data_hora,a.barbeiro_id,a.usuario_id AS dono_agendamento,
      CASE WHEN (a.usuario_id=d.usuario_id AND d.cliente_${kinds[j.tipo]}) OR ($5::text='vaga_lista' AND d.cliente_novos) THEN 'cliente' ELSE 'equipe' END AS canal
      FROM public.push_dispositivos d ${JOINS} JOIN public.agendamentos a ON a.id=$3
      WHERE d.id=$1 AND d.usuario_id=$4 AND ($5::text<>'vaga_lista' OR (d.cliente_novos AND EXISTS(
       SELECT FROM public.bilhalva_lista_espera w WHERE w.usuario_id=d.usuario_id AND w.vaga_agendamento_id=a.id AND w.status='avisado' AND w.oferta_expira_em>now())))
      AND ((${ROLE} AND d.${kinds[j.tipo]}) OR (a.usuario_id=d.usuario_id AND d.cliente_${kinds[j.tipo]}) OR ($5::text='vaga_lista' AND d.cliente_novos))`,[j.dispositivo_id,j.barbeiro_id,j.agendamento_id,j.usuario_id,j.tipo]);
     const isWaitlist=j.tipo==="vaga_lista";
     if(!d||!validEndpoint(d.endpoint)||String(d.barbeiro_id)!==String(j.barbeiro_id)||+new Date(d.data_hora)!==+new Date(j.data_hora)||
      (j.tipo==="cancelamento"||isWaitlist?d.status!=="cancelado"||+new Date(d.data_hora)<=Date.now():d.status!=="agendado"||+new Date(d.data_hora)<=Date.now())||
      Date.now()-new Date(j.enviar_em)>10*60000){await settle("ignorado");return;}
     await deliver(d,isWaitlist?payload("vaga_lista",j.data_hora,"cliente"):payload(j.tipo,j.data_hora,d.canal));await settle("enviado");
    }catch(e){
     if([404,410].includes(e.statusCode)){await pool.query("DELETE FROM public.push_dispositivos WHERE id=$1",[j.dispositivo_id]);return;}
     const retry=j.tentativas<3&&(!e.statusCode||e.statusCode===429||e.statusCode>=500);
     await settle(retry?"pendente":"falha",retry);
    }
   }));
  }catch(e){console.error("Worker Web Push:",e.code||e.name);}
  finally{running=false;}
 }
 if(cfg){const timer=setInterval(tick,15000);timer.unref();}
 return {enqueue,enqueueWaitlist,tick};
}
module.exports={mountPush,validEndpoint,validSubscription,config,payload};
