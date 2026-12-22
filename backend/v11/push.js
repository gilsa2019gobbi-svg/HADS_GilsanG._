"use strict";
const crypto = require("node:crypto");
const webpush = require("web-push");
const PREFIX = "/api/v11/push";
const ROLE = `(u.perfil='admin' OR (p.ativo AND b.ativo AND p.barbeiro_id=$2))`;
const JOINS = `JOIN public.usuarios u ON u.id=d.usuario_id AND u.sessao_versao=d.sessao_versao
 LEFT JOIN public.permissoes_usuarios p ON p.usuario_id=u.id
 LEFT JOIN public.barbeiros b ON b.id=p.barbeiro_id`;
const kinds = {novo:"novos",cancelamento:"cancelamentos",lembrete:"lembretes"};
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
function payload(kind,date){
 const title={novo:"Novo agendamento",cancelamento:"Agendamento cancelado",lembrete:"Próximo atendimento",teste:"Notificações ativadas"}[kind];
 const time=date?new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(new Date(date)):"";
 return {title,body:time?time+" • Abra a agenda para conferir.":"Seu dispositivo pode receber avisos da Bilhalva.",url:"/gestao-v11.html"};
}
function mountPush(app,{pool,autenticar,env=process.env,send=webpush.sendNotification}){
 const cfg=config(env);
 const enabled=async()=>{if(!cfg)return false;try{await pool.query("SELECT 1 FROM public.push_dispositivos LIMIT 0");return true;}catch{return false;}};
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
 const guard=[autenticar,staff];
 const deliver=(d,body)=>send({endpoint:d.endpoint,keys:{p256dh:d.p256dh,auth:d.auth}},JSON.stringify(body),{vapidDetails:cfg,TTL:300,urgency:"high",timeout:8000});
 app.get(PREFIX+"/config",...guard,wrap(async(req,res)=>res.json({enabled:await enabled(),publicKey:cfg?.publicKey||null})));
 app.post(PREFIX+"/state",...guard,wrap(async(req,res)=>{
  const endpoint=req.body?.endpoint;
  if(!validEndpoint(endpoint))return res.status(400).json({mensagem:"Dispositivo inválido."});
  const {rows:[d]}=await pool.query("SELECT novos,cancelamentos,lembretes FROM public.push_dispositivos WHERE endpoint=$1 AND usuario_id=$2 AND sessao_versao=$3",[endpoint,req.pushUser.id,req.pushUser.sessao_versao]);
  res.json({active:!!d,preferences:d||null});
 }));
 app.put(PREFIX+"/subscription",...guard,wrap(async(req,res)=>{
  const {subscription:s,preferences:p}=req.body||{};
  if(!cfg)return res.status(503).json({mensagem:"Envio ainda indisponível."});
  if(!validSubscription(s)||!p||Object.keys(kinds).some(k=>typeof p[kinds[k]]!=="boolean")||!Object.values(kinds).some(k=>p[k]))return res.status(400).json({mensagem:"Selecione ao menos um aviso e autorize o dispositivo."});
  // Do not allow a different account to claim another account's subscription.
  const {rowCount}=await pool.query(`INSERT INTO public.push_dispositivos(usuario_id,sessao_versao,endpoint,p256dh,auth,novos,cancelamentos,lembretes)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8)
   ON CONFLICT(endpoint) DO UPDATE SET sessao_versao=excluded.sessao_versao,p256dh=excluded.p256dh,auth=excluded.auth,novos=excluded.novos,cancelamentos=excluded.cancelamentos,lembretes=excluded.lembretes
   WHERE push_dispositivos.usuario_id=excluded.usuario_id`,[req.pushUser.id,req.pushUser.sessao_versao,s.endpoint,s.keys.p256dh,s.keys.auth,p.novos,p.cancelamentos,p.lembretes]);
  if(!rowCount)return res.status(409).json({mensagem:"Este dispositivo está vinculado a outra conta. Desative os avisos naquela conta primeiro."});
  if(p.lembretes)await pool.query(`INSERT INTO public.push_fila(dispositivo_id,usuario_id,agendamento_id,tipo,data_hora,barbeiro_id,enviar_em)
   SELECT d.id,d.usuario_id,a.id,'lembrete',a.data_hora,a.barbeiro_id,a.data_hora-interval '30 minutes'
   FROM public.push_dispositivos d ${JOINS} CROSS JOIN public.agendamentos a
   WHERE d.endpoint=$1 AND d.usuario_id=$2 AND (u.perfil='admin' OR (p.ativo AND b.ativo AND p.barbeiro_id=a.barbeiro_id))
    AND a.status='agendado' AND a.data_hora>now()+interval '30 minutes' AND a.data_hora<now()+interval '30 days'
   ON CONFLICT DO NOTHING`,[s.endpoint,req.pushUser.id]);
  res.json({mensagem:"Avisos salvos neste dispositivo."});
 }));
 app.delete(PREFIX+"/subscription",...guard,wrap(async(req,res)=>{
  if(!validEndpoint(req.body?.endpoint))return res.status(400).json({mensagem:"Dispositivo inválido."});
  await pool.query("DELETE FROM public.push_dispositivos WHERE endpoint=$1 AND usuario_id=$2",[req.body.endpoint,req.pushUser.id]);res.json({mensagem:"Avisos desativados neste dispositivo."});
 }));
 app.post(PREFIX+"/test",...guard,wrap(async(req,res)=>{
  if(!cfg||!validEndpoint(req.body?.endpoint))return res.status(400).json({mensagem:"Ative os avisos primeiro."});
  const {rows:[d]}=await pool.query(`UPDATE public.push_dispositivos SET teste_em=now()
   WHERE endpoint=$1 AND usuario_id=$2 AND sessao_versao=$3 AND (teste_em IS NULL OR teste_em<now()-interval '1 minute') RETURNING *`,[req.body.endpoint,req.pushUser.id,req.pushUser.sessao_versao]);
  if(!d)return res.status(429).json({mensagem:"Ative os avisos ou aguarde um minuto."});
  try{await deliver(d,payload("teste"));res.json({mensagem:"Notificação de teste enviada ao serviço de entrega."});}
  catch(e){if([404,410].includes(e.statusCode))await pool.query("DELETE FROM public.push_dispositivos WHERE id=$1",[d.id]);res.status(502).json({mensagem:"Não foi possível enviar o teste. Reative as notificações."});}
 }));
 async function enqueue(id,kind){
  if(!cfg||!["novo","cancelamento"].includes(kind))return;
  try{
   const {rows:[a]}=await pool.query("SELECT id,barbeiro_id,data_hora,status FROM public.agendamentos WHERE id=$1",[id]);
   if(!a|| (kind==="novo"?a.status!=="agendado":a.status!=="cancelado"))return;
   if(kind==="cancelamento")await pool.query("UPDATE public.push_fila SET estado='ignorado' WHERE agendamento_id=$1 AND estado='pendente' AND tipo IN ('novo','lembrete')",[id]);
   for(const type of kind==="novo"?["novo","lembrete"]:["cancelamento"]){
    const at=type==="lembrete"?new Date(new Date(a.data_hora).getTime()-30*60000):new Date();
    if(type==="lembrete"&&at<=new Date())continue;
    await pool.query(`INSERT INTO public.push_fila(dispositivo_id,usuario_id,agendamento_id,tipo,data_hora,barbeiro_id,enviar_em)
     SELECT d.id,d.usuario_id,$1,$3,$4,$2,$5 FROM public.push_dispositivos d ${JOINS}
     WHERE ${ROLE} AND d.${kinds[type]} ON CONFLICT DO NOTHING`,[id,a.barbeiro_id,type,a.data_hora,at]);
   }
   void tick();
  }catch(e){console.error("Fila Web Push:",e.code||e.name);}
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
     const {rows:[d]}=await pool.query(`SELECT d.endpoint,d.p256dh,d.auth,a.status,a.data_hora,a.barbeiro_id
      FROM public.push_dispositivos d ${JOINS} JOIN public.agendamentos a ON a.id=$3
      WHERE d.id=$1 AND ${ROLE} AND d.usuario_id=$4 AND d.${kinds[j.tipo]}`,[j.dispositivo_id,j.barbeiro_id,j.agendamento_id,j.usuario_id]);
     if(!d||!validEndpoint(d.endpoint)||String(d.barbeiro_id)!==String(j.barbeiro_id)||+new Date(d.data_hora)!==+new Date(j.data_hora)||
      (j.tipo==="cancelamento"?d.status!=="cancelado":d.status!=="agendado"||+new Date(d.data_hora)<=Date.now())||
      Date.now()-new Date(j.enviar_em)>10*60000){await settle("ignorado");return;}
     await deliver(d,payload(j.tipo,j.data_hora));await settle("enviado");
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
 return {enqueue,tick};
}
module.exports={mountPush,validEndpoint,validSubscription,config,payload};
