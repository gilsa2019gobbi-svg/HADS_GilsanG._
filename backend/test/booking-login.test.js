const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const root=path.join(__dirname,"../..");
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const server=read("backend/server.js");
const home=read("index.html");
const auth=server.slice(server.indexOf("async function autenticar("),server.indexOf("// ----- FIM - VALIDAR SESSAO"));
const gate=server.match(/app\.get\("\/agendamento\.html", ([\s\S]*?)\n\}\);/)[1]+"\n}";
test("booking page checks real session before static frontend",async()=>{
 assert.ok(server.indexOf('app.get("/agendamento.html"')<server.indexOf("mountPublicFrontend(app"));
 for(const scenario of ["guest","expired","revoked","valid","outage"]){
  let redirected,status,json,next=false,cache;
  const ctx={obterCookies:()=>scenario==="guest"?{}:{sid:"token"},COOKIE_NAME:"sid",JWT_SECRET:"test",jwt:{verify:()=>{if(scenario==="expired")throw Error();return {id:1,sessao_versao:1}}},pool:{query:async()=>{if(scenario==="outage")throw Error("db");return {rows:[{sessao_versao:scenario==="revoked"?2:1}]}}},console:{error:()=>{}}};
  vm.createContext(ctx);vm.runInContext(auth,ctx);
  const middleware=vm.runInContext("("+gate+")",ctx);
  const res={setHeader:(k,v)=>cache=v,redirect:(s,url)=>redirected=[s,url],status:s=>{status=s;return res},json:b=>json=b};
  await middleware({},res,()=>next=true);
  assert.equal(cache,"private, no-store");
  if(scenario==="valid")assert.equal(next,true);
  else if(scenario==="outage"){assert.equal(status,503);assert.ok(json);}
  else {assert.deepEqual(redirected,[302,"/index.html?agendar=1"]);assert.equal(next,false);}
  if(scenario==="guest"){await ctx.autenticar({},res,()=>assert.fail());assert.equal(status,401);}
 }
});
test("booking login opens modal; customer continues, admin retains dashboard",async()=>{
 const script=home.match(/<!-- INICIO - LOGIN INTEGRADO COM BACKEND -->\s*<script>([\s\S]*?)<\/script>/)[1];
 for(const [search,perfil,expected] of [["?agendar=1","cliente","/agendamento.html"],["?agendar=1","admin","./admin.html"],["","cliente",null]]){
  let init,submit,shown=0,redirect=null,menu=0;
  const fields={formLogin:{addEventListener:(e,f)=>submit=f,querySelector:()=>({}),reset:()=>{}},mensagemLogin:{},loginEmail:{value:"person@example.test"},loginSenha:{value:"test"},modalEntrar:{}};
  const location={search,replace:u=>redirect=u};
  Object.defineProperty(location,"href",{set:u=>redirect=u});
  vm.runInNewContext(script,{document:{addEventListener:(e,f)=>init=f,getElementById:id=>fields[id]},window:{location},bootstrap:{Modal:{getOrCreateInstance:()=>({show:()=>shown++}),getInstance:()=>({hide:()=>{}})}},fetch:async()=>({ok:true,json:async()=>({usuario:{nome:"Teste",perfil}})}),atualizarMenuUsuario:async()=>menu++});
  init();assert.equal(shown,search?1:0);await submit({preventDefault:()=>{}});assert.equal(redirect,expected);assert.equal(menu,expected?0:1);
 }
 assert.match(home,/data-bs-target="#modalCad">\s*Ainda não tenho conta/);
 assert.match(home,/data-bs-target="#modalEntrar">\s*Já tenho conta/);
});
test("successful booking registration prefills login and returns to entry modal",async()=>{
 let init,submit,hidden,shown=0;
 const fields={formCadastro:{addEventListener:(e,f)=>submit=f,querySelector:()=>({}),reset:()=>{}},mensagemCadastro:{},cadNome:{value:"Teste"},cadSobrenome:{value:"Pessoa"},cadWhatsapp:{value:"555555"},cadEmail:{value:"person@example.test"},cadSenha:{value:"test"},modalCad:{classList:{contains:()=>true},addEventListener:(e,f)=>hidden=f},modalEntrar:{},loginEmail:{},mensagemLogin:{}};
 vm.runInNewContext(read("assets/js/cadastro.js"),{document:{addEventListener:(e,f)=>init=f,getElementById:id=>fields[id]},window:{location:{search:"?agendar=1"}},bootstrap:{Modal:{getInstance:()=>({hide:()=>hidden()}),getOrCreateInstance:()=>({show:()=>shown++})}},fetch:async()=>({ok:true,json:async()=>({})}),console});
 init();await submit({preventDefault:()=>{}});assert.equal(fields.loginEmail.value,"person@example.test");assert.equal(shown,1);assert.match(fields.mensagemLogin.textContent,/Conta criada/);
});
