"use strict";
document.addEventListener("DOMContentLoaded",async()=>{
 const panel=document.querySelector("[data-push-settings]");if(!panel)return;
 const get=s=>panel.querySelector(s);
 const prefix="/api/v11/push/"+(panel.dataset.pushScope==="cliente"?"cliente/":"");
 const on=get("[data-push-enable]"),off=get("[data-push-disable]"),test=get("[data-push-test]"),status=get("[data-push-status]");
 const prefs=[...panel.querySelectorAll("[data-push-pref]")];
 const say=message=>{status.textContent=message;};
 const api=async(path,method="GET",body)=>{
  const r=await fetch(prefix+path,{method,credentials:"same-origin",cache:"no-store",...(body===undefined?{}:{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});
  const d=await r.json();if(!r.ok)throw Error(d.mensagem||"Não foi possível concluir.");return d;
 };
 let cfg,sub,reg,active=false,busy=false;
 const buttons=()=>{on.disabled=busy||!cfg?.enabled;off.disabled=busy||!active;test.disabled=busy||!active;on.textContent=active?"Salvar preferências":"Ativar avisos neste dispositivo";};
 function keys(s){return Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),x=>x.charCodeAt(0));}
 async function update(){
  sub=await reg.pushManager.getSubscription();active=false;
  if(sub){const d=await api("state","POST",{endpoint:sub.endpoint});active=d.active;
   if(active)for(const el of prefs)el.checked=d.preferences[el.dataset.pushPref];}
  say(active?"Avisos ativos neste dispositivo.":"Avisos desativados neste dispositivo.");buttons();
 }
 async function run(fn){if(busy)return;busy=true;buttons();try{await fn();}catch(e){say(e.message||"Não foi possível concluir.");}finally{busy=false;buttons();}}
 try{
  cfg=await api("config");panel.hidden=false;
  if(!cfg.enabled){say("Envio indisponível no momento.");buttons();return;}
  if(!window.isSecureContext||!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)){
   say("Este navegador não oferece Web Push. No iPhone, instale o aplicativo pela tela inicial e abra por lá.");cfg.enabled=false;buttons();return;
  }
  reg=await navigator.serviceWorker.register("/sw.js",{scope:"/",updateViaCache:"none"});
  reg=await navigator.serviceWorker.ready;await update();
 }catch(e){if(panel.hidden)return;say(e.message);cfg.enabled=false;buttons();return;}
 on.addEventListener("click",()=>run(async()=>{
  const preferences=Object.fromEntries(prefs.map(el=>[el.dataset.pushPref,el.checked]));
  if(!Object.values(preferences).some(Boolean)){say("Selecione ao menos um aviso ou use Desativar.");return;}
  // Permission is requested only by the user's explicit click.
  const permission=await Notification.requestPermission();
  if(permission!=="granted"){say("Permissão não concedida. Verifique as configurações do navegador.");return;}
  sub=await reg.pushManager.getSubscription();
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keys(cfg.publicKey)});
  await api("subscription","PUT",{subscription:sub.toJSON(),preferences});
  await update();say("Avisos ativados e preferências salvas.");
 }));
 off.addEventListener("click",()=>run(async()=>{
  if(!sub||!active)return;const result=await api("subscription","DELETE",{endpoint:sub.endpoint});if(!result.keepSubscription){await sub.unsubscribe();sub=null;}active=false;say("Avisos desativados neste dispositivo.");
 }));
 test.addEventListener("click",()=>run(async()=>{
  if(!sub||!active)return;const d=await api("test","POST",{endpoint:sub.endpoint});say(d.mensagem);
 }));
});
