"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),crypto=require("node:crypto"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const {mountPush,validEndpoint,validSubscription,config,payload}=require("../v11/push");
const wp=require("web-push");
const key=crypto.createECDH("prime256v1");do{key.generateKeys();}while(key.getPrivateKey().length!==32);
const env={BILHALVA_WEB_PUSH_PRIVATE_KEY:key.getPrivateKey().toString("base64url")};
const subscription={endpoint:"https://fcm.googleapis.com/fcm/send/example",keys:{p256dh:key.getPublicKey().toString("base64url"),auth:crypto.randomBytes(16).toString("base64url")}};
test("Web Push only sends to known HTTPS delivery providers and valid P-256 keys",()=>{
 assert.ok(validSubscription(subscription));
 for(const endpoint of ["https://127.0.0.1/a","https://fcm.googleapis.com.evil.test/a","http://fcm.googleapis.com/a","https://fcm.googleapis.com:444/a","https://user@fcm.googleapis.com/a"])assert.equal(validEndpoint(endpoint),false);
 assert.equal(validSubscription({...subscription,keys:{...subscription.keys,p256dh:"bad"}}),false);
});
test("VAPID generates encrypted push request with no private key in client config",()=>{
 const cfg=config(env);assert.ok(cfg);assert.equal(cfg.publicKey,key.getPublicKey().toString("base64url"));
 assert.equal(config({}),null);
 const req=wp.generateRequestDetails(subscription,JSON.stringify(payload("novo",new Date())),{vapidDetails:cfg,TTL:300});
 assert.equal(req.endpoint,subscription.endpoint);assert.ok(req.body.length>0);assert.ok(req.headers.Authorization);assert.ok(!JSON.stringify(payload("novo",new Date())).includes(cfg.privateKey));
});
function setup(handler){
 const routes={},queries=[],deliveries=[];
 const app={};for(const method of ["get","post","put","delete"])app[method]=(p,...f)=>routes[method+" "+p]=f;
 const pool={query:async(q,args)=>{queries.push({q,args});return handler(q,args);}};
 const instance=mountPush(app,{pool,autenticar:()=>{},env,send:async(s,p)=>deliveries.push({s,p:JSON.parse(p)})});
 return {routes,queries,deliveries,instance};
}
test("no delivery when the staff permission was revoked or no device matches",async()=>{
 const x=setup(async q=>q.includes("RETURNING j.*")?{rows:[{id:1,dispositivo_id:1,usuario_id:5,agendamento_id:3,barbeiro_id:7,tipo:"novo",data_hora:new Date(Date.now()+60000),enviar_em:new Date(),tentativas:1}]}:{rows:[]});
 await x.instance.tick();
 assert.equal(x.deliveries.length,0);
 assert.ok(x.queries.some(({q})=>q.includes("p.barbeiro_id=$2")&&q.includes("u.sessao_versao=d.sessao_versao")));
 assert.ok(x.queries.some(({args})=>args?.[1]==="ignorado"));
});
test("authorized matching device receives generic reminder without client information",async()=>{
 const time=new Date(Date.now()+60000);
 const job={id:1,dispositivo_id:1,usuario_id:5,agendamento_id:3,barbeiro_id:7,tipo:"lembrete",data_hora:time,enviar_em:new Date(),tentativas:1};
 const x=setup(async q=>q.includes("RETURNING j.*")?{rows:[job]}:q.includes("SELECT d.endpoint")?{rows:[{endpoint:subscription.endpoint,p256dh:subscription.keys.p256dh,auth:subscription.keys.auth,status:"agendado",data_hora:time,barbeiro_id:7}]}:{rows:[]});
 await x.instance.tick();assert.equal(x.deliveries.length,1);assert.equal(x.deliveries[0].p.title,"Próximo atendimento");assert.ok(x.queries.some(({args})=>args?.[1]==="enviado"));
});
test("worker notification opts into vibration and opens only the management page",async()=>{
 const handlers={},shown=[],opened=[];
 const src=fs.readFileSync(path.join(__dirname,"../../sw.js"),"utf8");
 vm.runInNewContext(src,{self:{addEventListener:(n,f)=>handlers[n]=f,registration:{showNotification:async(t,o)=>shown.push({t,o})}},clients:{openWindow:async(u)=>opened.push(u)}});
 let pending;handlers.push({data:{json:()=>({title:"Novo",url:"https://evil.test/"})},waitUntil:p=>pending=p});await pending;
 assert.equal(shown[0].o.vibrate.join(","),"180,100,180");assert.equal(shown[0].o.data.url,"/gestao-v11.html");
 handlers.notificationclick({notification:{close(){}},waitUntil:p=>pending=p});await pending;assert.equal(opened[0],"/gestao-v11.html");
});

test("customer payload confirms or cancels only the customer's own appointment link",()=>{
 for(const [kind,title] of [["novo","Agendamento confirmado"],["cancelamento","Seu agendamento foi cancelado"],["lembrete","Seu atendimento está chegando"]]){
  const p=payload(kind,new Date(),"cliente");assert.equal(p.title,title);assert.equal(p.url,"/meus-agendamentos.html");
 }
});
function response(){return {code:200,status(n){this.code=n;return this;},json(d){this.data=d;return this;}};}
async function callRoute(x,method,path,body,uid=9){
 const req={usuario:{id:uid},body},res=response();const [,guard,handler]=x.routes[method+" /api/v11/push/"+path];
 let allowed=false;await guard(req,res,()=>{allowed=true;});if(allowed)await handler(req,res);return res;
}
test("client can opt in without team permissions and new rows do not enable team notices",async()=>{
 const x=setup(async(q,args)=>{
  if(q.startsWith("SELECT id,sessao_versao FROM public.usuarios"))return {rows:[{id:args[0],sessao_versao:0}]};
  return {rowCount:1,rows:[]};
 });
 const res=await callRoute(x,"put","cliente/subscription",{subscription,preferences:{novos:true,cancelamentos:true,lembretes:true}});
 assert.equal(res.code,200);
 const insert=x.queries.find(q=>q.q.includes("INSERT INTO public.push_dispositivos"));
 assert.match(insert.q,/cliente_novos,cliente_cancelamentos,cliente_lembretes,novos,cancelamentos,lembretes/);
 assert.match(insert.q,/VALUES\(\$1,\$2,\$3,\$4,\$5,\$6,\$7,\$8,false,false,false\)/);
 assert.match(insert.q,/WHERE push_dispositivos.usuario_id=excluded.usuario_id/);
 assert.equal(insert.args[0],9);
 assert.ok(x.queries.some(({q})=>q.includes("a.usuario_id=d.usuario_id")&&q.includes("d.cliente_lembretes")));
});
test("disabling customer alerts preserves a device subscribed to team alerts",async()=>{
 const x=setup(async(q,args)=>q.startsWith("SELECT id,sessao_versao")?{rows:[{id:args[0],sessao_versao:0}]}:q.includes("UPDATE public.push_dispositivos")?{rows:[{id:1,keep:true}]}:{rows:[]});
 const res=await callRoute(x,"delete","cliente/subscription",{endpoint:subscription.endpoint});
 assert.equal(res.data.keepSubscription,true);
 assert.ok(!x.queries.some(({q})=>q.startsWith("DELETE FROM public.push_dispositivos")));
 assert.match(x.queries.find(({q})=>q.includes("UPDATE public.push_dispositivos")).q,/SET cliente_novos=false,cliente_cancelamentos=false,cliente_lembretes=false/);
});
test("customer cancellation delivery queries current ownership and opted-in cancellation only",async()=>{
 const time=new Date(Date.now()+60000),job={id:1,dispositivo_id:1,usuario_id:5,agendamento_id:3,barbeiro_id:7,tipo:"cancelamento",data_hora:time,enviar_em:new Date(),tentativas:1};
 const x=setup(async q=>q.includes("RETURNING j.*")?{rows:[job]}:q.includes("SELECT d.endpoint")?{rows:[{endpoint:subscription.endpoint,p256dh:subscription.keys.p256dh,auth:subscription.keys.auth,status:"cancelado",data_hora:time,barbeiro_id:7,canal:"cliente"}]}:{rows:[]});
 await x.instance.tick();assert.equal(x.deliveries.length,1);
 assert.equal(x.deliveries[0].p.url,"/meus-agendamentos.html");
 const query=x.queries.find(({q})=>q.includes("SELECT d.endpoint"));
 assert.match(query.q,/a.usuario_id=d.usuario_id AND d.cliente_cancelamentos/);assert.match(query.q,/d.usuario_id=\$4/);
 assert.equal(query.args[3],5);
});
test("enqueue targets both authorized staff and the appointment owner, never other clients",async()=>{
 const time=new Date(Date.now()+3600000);
 const x=setup(async q=>q.includes("SELECT id,usuario_id,barbeiro_id")?{rows:[{id:3,usuario_id:9,barbeiro_id:7,data_hora:time,status:"agendado"}]}:{rows:[]});
 await x.instance.enqueue(3,"novo");
 const inserts=x.queries.filter(({q})=>q.includes("INSERT INTO public.push_fila"));assert.equal(inserts.length,2);
 for(const i of inserts){assert.match(i.q,/d.usuario_id=\$6 AND d.cliente_/);assert.equal(i.args[5],9);}
});
test("worker opens the customer appointments page only for an allowlisted customer destination",async()=>{
 const handlers={},shown=[],opened=[];
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../../sw.js"),"utf8"),{self:{addEventListener:(n,f)=>handlers[n]=f,registration:{showNotification:async(t,o)=>shown.push({t,o})}},clients:{openWindow:async(u)=>opened.push(u)}});
 let pending;handlers.push({data:{json:()=>({title:"Cancelado",url:"/meus-agendamentos.html"})},waitUntil:p=>pending=p});await pending;
 assert.equal(shown[0].o.data.url,"/meus-agendamentos.html");
 handlers.notificationclick({notification:{close(){},data:shown[0].o.data},waitUntil:p=>pending=p});await pending;assert.equal(opened[0],"/meus-agendamentos.html");
});
