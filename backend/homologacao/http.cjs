"use strict";
const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const {randomUUID}=require("node:crypto");
const bcrypt=require("bcrypt");
const {Pool}=require("pg");
const {localInstant}=require("../v11/domain");
const url=new URL(process.env.DATABASE_URL||"");
assert.equal(url.hostname,"127.0.0.1");
assert.ok(url.pathname.startsWith("/ms_v11_test"));
assert.equal(process.env.NODE_ENV,"test");
assert.equal(process.env.SUPABASE_URL,"http://127.0.0.1:1");
assert.equal(process.env.V11_NOTIFICATIONS_ENABLED,"false");
const pool=new Pool({connectionString:url.href});
const base="http://127.0.0.1:"+process.env.PORT;
const child=spawn(process.execPath,["server.js"],{stdio:"inherit",env:process.env});
const password="Fixture-pass-2026!";
let cookieAdmin,cookieClient,cookieOther,cookieStaff;
async function req(path,method="GET",body,cookie,expected=200){
 const headers={};
 if(body!==undefined)headers["Content-Type"]="application/json";
 if(cookie)headers.Cookie=cookie;
 const r=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 const raw=await r.text();
 if(expected!==null)assert.equal(r.status,expected,method+" "+path+": "+raw.slice(0,300));
 let data;try{data=JSON.parse(raw)}catch{data=raw}
 return {status:r.status,data,cookie:r.headers.get("set-cookie")?.split(";")[0],headers:r.headers};
}
async function login(email){
 const r=await req("/api/login","POST",{email,senha:password});
 assert.ok(r.cookie?.startsWith("msbarbearias_token="));
 return r.cookie;
}
async function user(name,profile){
 const email=name+"@example.invalid";
 const hash=await bcrypt.hash(password,10);
 return (await pool.query("INSERT INTO public.usuarios(nome,email,senha_hash,perfil) VALUES($1,$2,$3,$4) RETURNING id,email",[name,email,hash,profile])).rows[0];
}

async function browserCheck({client,staff,barber,service,date}){
 const {chromium}=require("playwright");
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  // Block all external network requests; only the disposable local app is used.
  await context.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
  const cookie=token=>({name:"msbarbearias_token",value:token.slice(token.indexOf("=")+1),url:base,httpOnly:true,sameSite:"Lax"});
  const page=await context.newPage();
  await context.addCookies([cookie(cookieAdmin)]);
  await page.goto(base+"/gestao-v11.html");
  await page.locator("#app").waitFor({state:"visible"});
  await page.locator("#data-agenda").fill(date);
  await page.locator("#lista-agenda .item").first().waitFor();
  for(const section of ["config","bloqueios","pacotes","acessos"]){
   await page.locator('[data-tab="'+section+'"]').click();
   await page.locator("#"+section).waitFor({state:"visible"});
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);
   assert.equal(overflow,false,"mobile layout overflow: "+section);
  }
  await page.locator('[data-tab="config"]').click();
  await page.locator("#dias .dia").first().waitFor();
  assert.equal(await page.locator("#dias .dia").count(),7);
  await context.clearCookies();await context.addCookies([cookie(cookieClient)]);
  await page.goto(base+"/agendamento.html");
  await page.locator("#barbeiro option").nth(1).waitFor({state:"attached"});
  await page.locator("#servico option").nth(1).waitFor({state:"attached"});
  await page.locator("#barbeiro").selectOption(String(barber));
  await page.locator("#servico").selectOption(String(service));
  await page.locator("#data").fill(date);
  await page.locator("#horario option").nth(1).waitFor({state:"attached"});
  await page.goto(base+"/meus-agendamentos.html");
  await page.locator("#meus-pacotes summary").click();
  await page.locator("#saldo-pacotes").getByText("4 cortes",{exact:true}).waitFor();
  await context.clearCookies();await context.addCookies([cookie(cookieStaff)]);
  await page.goto(base+"/gestao-v11.html");
  // Staff permission was revoked earlier. The browser must not show admin/agenda.
  await page.waitForFunction(()=>document.getElementById("status").textContent.includes("Acesso não autorizado"));
  assert.equal(await page.locator("#app").isVisible(),false);
  console.log("PASS: mobile Chromium admin modules, booking slots, customer packages and revoked staff");
 }finally{await browser.close();}
}
async function smtpCheck(){
 const net=require("node:net");
 const nodemailer=require("nodemailer");
 const {startNotifications}=require("../v11/notifications");
 const received=[],sockets=new Set();
 const server=net.createServer(socket=>{
   sockets.add(socket);socket.on("close",()=>sockets.delete(socket));socket.on("error",()=>{});
   socket.setEncoding("utf8");socket.write("220 localhost fixture SMTP\r\n");
   let buffer="",dataMode=false,mail="",recipient="";
   socket.on("data",chunk=>{
    buffer+=chunk;let index;
    while((index=buffer.indexOf("\r\n"))>=0){
     const line=buffer.slice(0,index);buffer=buffer.slice(index+2);
     if(dataMode){if(line==="."){received.push({recipient,mail});dataMode=false;socket.write("250 queued locally\r\n");}else mail+=line+"\n";continue;}
     if(/^EHLO |^HELO /i.test(line)){socket.write("250 localhost\r\n");}
     else if(/^MAIL FROM:/i.test(line)){mail="";recipient="";socket.write("250 OK\r\n");}
     else if(/^RCPT TO:/i.test(line)){recipient=line;socket.write("250 OK\r\n");}
     else if(line==="DATA"){dataMode=true;socket.write("354 End data with dot\r\n");}
     else if(line==="QUIT"){socket.end("221 Bye\r\n");}
     else socket.write("250 OK\r\n");
    }
   });
 });
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 let timer;
 try{
  timer=startNotifications({pool,env:{V11_NOTIFICATIONS_ENABLED:"true",V11_NOTIFICATION_TEST_RECIPIENT:"capture@example.invalid",SMTP_FROM:"fixture@example.invalid"},createTransport:()=>nodemailer.createTransport({host:"127.0.0.1",port:server.address().port,secure:false,ignoreTLS:true,connectionTimeout:3000,socketTimeout:5000})});
  let sent=0;
  for(let i=0;i<90;i++){
   sent=(await pool.query("SELECT count(*)::int AS n FROM public.notificacoes WHERE estado='enviado'")).rows[0].n;
   if(sent>0)break;
   await new Promise(r=>setTimeout(r,500));
  }
  assert.ok(sent>0,"notification worker failed to deliver to local SMTP");
  assert.ok(received.length>0);
  assert.ok(received.every(m=>m.recipient.includes("capture@example.invalid")));
  assert.ok(received[0].mail.includes("Message-ID:"));
  console.log("PASS: notification queue delivered to local SMTP with forced test recipient");
 }finally{if(timer)clearInterval(timer);for(const socket of sockets)socket.destroy();await new Promise(r=>server.close(r));}
}

async function run(){
 const db=(await pool.query("SELECT current_database() AS name")).rows[0];
 assert.ok(db.name.startsWith("ms_v11_test"));
 for(let i=0;i<40;i++){try{await req("/api/db-health");break}catch(e){if(i===39)throw e;await new Promise(r=>setTimeout(r,250));}}
 const admin=await user("admin","admin"),client=await user("cliente","cliente"),other=await user("outro","cliente"),staff=await user("barbeiro","cliente");
 const barber=(await pool.query("INSERT INTO public.barbeiros(nome) VALUES('Barbeiro teste') RETURNING id")).rows[0].id;
 const barber2=(await pool.query("INSERT INTO public.barbeiros(nome) VALUES('Outro barbeiro') RETURNING id")).rows[0].id;
 const service=(await pool.query("INSERT INTO public.servicos(nome,preco,duracao_minutos) VALUES('Corte teste',25,30) RETURNING id")).rows[0].id;
 cookieAdmin=await login(admin.email);cookieClient=await login(client.email);cookieOther=await login(other.email);cookieStaff=await login(staff.email);
 await req("/api/v11/admin/configuracao","GET",undefined,undefined,401);
 await req("/api/v11/admin/configuracao","GET",undefined,cookieClient,403);
 await req("/api/v11/gestao/me","GET",undefined,cookieStaff,403);
 await req("/backend/server.js","GET",undefined,undefined,404);
 await req("/backend/.env","GET",undefined,undefined,404);
 const page=await req("/gestao-v11.html");assert.ok(page.headers.get("x-content-type-options"));
 console.log("PASS: login, unauthorized routes and static-file boundary");
 const cfg=(await req("/api/v11/admin/configuracao","GET",undefined,cookieAdmin)).data;
 cfg.notificacoes_email=true;cfg.intervalo_minutos=30;
 cfg.dias=cfg.dias.map(d=>({...d,ativo:true,abertura:540,fechamento:1080,pausa_inicio:720,pausa_fim:780}));
 await req("/api/v11/admin/configuracao","PUT",cfg,cookieAdmin);
 const date="2099-01-05";
 const avail=async(b=barber)=>(await req("/api/v11/disponibilidade?"+new URLSearchParams({barbeiro_id:b,servico_id:service,data:date}))).data.horarios;
 let slots=await avail();assert.ok(slots.some(x=>x.horario==="09:00"));assert.ok(!slots.some(x=>x.horario==="12:00"));
 const when=slots.find(x=>x.horario==="09:00").data_hora;
 const body={barbeiro_id:barber,servico_id:service,data_hora:when};
 const results=await Promise.all([req("/api/agendamentos","POST",body,cookieClient,null),req("/api/agendamentos","POST",body,cookieOther,null)]);
 assert.deepEqual(results.map(r=>r.status).sort((a,b)=>a-b),[201,409]);
 const created=results.find(x=>x.status===201).data.agendamento;
 const ownerCookie=String(created.usuario_id)===String(client.id)?cookieClient:cookieOther;
 const notOwner=ownerCookie===cookieClient?cookieOther:cookieClient;
 await req("/api/agendamentos/"+created.id+"/cancelar","PATCH",undefined,notOwner,404);
 await req("/api/v11/admin/bloqueios","POST",{barbeiro_id:barber,inicio:when,fim:localInstant(date,600).toISOString(),motivo:"Conflito"},cookieAdmin,409);
 await req("/api/agendamentos/"+created.id+"/cancelar","PATCH",undefined,ownerCookie);
 await req("/api/v11/admin/bloqueios","POST",{barbeiro_id:barber,inicio:when,fim:localInstant(date,600).toISOString(),motivo:"Folga"},cookieAdmin,201);
 assert.ok(!(await avail()).some(x=>x.horario==="09:00"));
 assert.ok((await avail(barber2)).some(x=>x.horario==="09:00"));
 console.log("PASS: weekly hours, lunch, concurrent booking, cancel ownership and blocks");
 await req("/api/v11/admin/acessos/"+staff.id,"PUT",{barbeiro_id:barber,ativo:true,pode_agendar:true,pode_concluir:true},cookieAdmin);
 const staffAccess=(await req("/api/v11/gestao/me","GET",undefined,cookieStaff)).data.acesso;
 assert.equal(String(staffAccess.barbeiro_id),String(barber));
 const next=localInstant(date,630).toISOString();
 await req("/api/v11/gestao/agendamentos","POST",{usuario_id:client.id,barbeiro_id:barber2,servico_id:service,data_hora:next},cookieStaff,403);
 await req("/api/v11/gestao/agendamentos","POST",{usuario_id:client.id,barbeiro_id:barber,servico_id:service,data_hora:next},cookieStaff,201);
 const pkg=(await req("/api/v11/admin/pacotes","POST",{nome:"4 cortes",quantidade:4,preco:100,validade_dias:null,servico_id:service,ativo:true},cookieAdmin,201)).data.pacote;
 const key=randomUUID();
 const purchase={pacote_id:pkg.id,chave:key};
 const p1=(await req("/api/v11/admin/clientes/"+client.id+"/pacotes","POST",purchase,cookieAdmin,201)).data.pacote_cliente;
 const p2=(await req("/api/v11/admin/clientes/"+client.id+"/pacotes","POST",purchase,cookieAdmin,201)).data.pacote_cliente;
 assert.equal(String(p1.id),String(p2.id));
 await req("/api/v11/admin/pacotes/"+pkg.id,"PUT",{nome:"5 cortes",quantidade:5,preco:120,validade_dias:null,servico_id:service,ativo:true},cookieAdmin);
 const balance=async()=>(await req("/api/v11/me/pacotes","GET",undefined,cookieClient)).data.pacotes.find(x=>String(x.id)===String(p1.id));
 assert.equal((await balance()).quantidade,4);assert.equal((await balance()).saldo,4);
 assert.equal((await req("/api/v11/me/pacotes","GET",undefined,cookieOther)).data.pacotes.length,0);
 const past=(await pool.query("INSERT INTO public.agendamentos(usuario_id,barbeiro_id,servico_id,data_hora,duracao_minutos,preco_servico) VALUES($1,$2,$3,now()-interval '1 day',30,25) RETURNING id",[client.id,barber,service])).rows[0].id;
 await req("/api/v11/gestao/agendamentos/"+past+"/concluir","PATCH",{pacote_cliente_id:p1.id},cookieStaff);
 assert.equal((await balance()).saldo,3);
 await req("/api/v11/gestao/agendamentos/"+past+"/concluir","PATCH",{pacote_cliente_id:p1.id},cookieStaff,409);
 await req("/api/v11/admin/agendamentos/"+past+"/estornar","POST",undefined,cookieAdmin);
 assert.equal((await balance()).saldo,4);
 await req("/api/v11/admin/agendamentos/"+past+"/estornar","POST",undefined,cookieAdmin,409);
 await req("/api/v11/admin/acessos/"+staff.id,"DELETE",undefined,cookieAdmin);
 await req("/api/v11/gestao/me","GET",undefined,cookieStaff,403);
 const pending=(await pool.query("SELECT count(*)::int AS n FROM public.notificacoes WHERE estado='pendente'")).rows[0].n;
 assert.ok(pending>0);
 const sent=(await pool.query("SELECT count(*)::int AS n FROM public.notificacoes WHERE estado='enviado'")).rows[0].n;
 assert.equal(sent,0);
 console.log("PASS: delegated permission, manual booking, package snapshot, idempotency, consumption, refund, revocation and disabled delivery");
 await browserCheck({client,staff,barber,service,date});
 await smtpCheck();
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{child.kill("SIGTERM");await pool.end();});
