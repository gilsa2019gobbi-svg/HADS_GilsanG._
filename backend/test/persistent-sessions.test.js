"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {createSessions,daysFor,COOKIE_NAME}=require("../persistent-sessions");
const DAY=86400000;
function setup(user={id:"7",perfil:"cliente",sessao_versao:0}) {
 let now=0,blocked=false,version=user.sessao_versao;
 const sessions=new Map(),tokens=new Map();
 const jwt={
   sign(payload,secret,opts){const t="token-"+tokens.size;tokens.set(t,{payload,expires:now+opts.expiresIn*1000});return t;},
   verify(t){const v=tokens.get(t);if(!v||v.expires<=now)throw Error("expired");return v.payload;}
 };
 const pool={async query(sql,args){
   if(sql.startsWith("INSERT")){
     if(blocked||args[2]!==version)return {rowCount:0};
     sessions.set(args[0],{last:now,version});return {rowCount:1};
   }
   if(sql.startsWith("DELETE")){sessions.delete(args[0]);return {rowCount:1};}
   assert.match(sql,/s\.ultimo_uso > clock_timestamp\(\)/);
   assert.match(sql,/NOT u\.bloqueado/);
   assert.match(sql,/s\.sessao_versao=u\.sessao_versao/);
   const s=sessions.get(args[0]);
   if(!s||blocked||s.version!==version||now-s.last>=daysFor(user.perfil,user.equipe)*DAY)return {rows:[]};
   s.last=now;return {rows:[{...user,sessao_versao:version}]};
 }};
 const auth=createSessions({pool,jwt,secret:"test"});
 function response(){return {code:200,status(n){this.code=n;return this;},json(){return this;},cookie(k,v,o){assert.equal(k,COOKIE_NAME);this.token=v;this.opts=o;},clearCookie(){this.cleared=true;}};}
 return {auth,user,response,advance:d=>now+=d*DAY,block:()=>{blocked=true;version++;},change:()=>version++,tokens,sessions,
  async login(){const res=response();assert.equal(await auth.login(res,user),true);return res;},
  async use(token){const res=response();await auth.authenticate({},res,()=>{res.passed=true;},token);return res;}
 };
}
test("prazos por perfil e equipe",()=>{assert.equal(daysFor("cliente",false),60);assert.equal(daysFor("admin",false),30);assert.equal(daysFor("cliente",true),30);});
test("cliente renova o prazo e expira após 60 dias consecutivos",async()=>{
 const s=setup();const r=await s.login();assert.equal(r.opts.maxAge,60*DAY);assert.equal(r.opts.httpOnly,true);
 assert.equal(r.opts.sameSite,"lax");s.advance(59);const a=await s.use(r.token);assert.ok(a.passed);
 s.advance(59);const b=await s.use(a.token);assert.ok(b.passed);s.advance(60);assert.equal((await s.use(b.token)).code,401);
});
test("admin expira após 30 dias e pode renovar antes",async()=>{
 const s=setup({id:"7",perfil:"admin",sessao_versao:0});const r=await s.login();assert.equal(r.opts.maxAge,30*DAY);
 s.advance(29);const a=await s.use(r.token);assert.ok(a.passed);s.advance(30);assert.equal((await s.use(a.token)).code,401);
});
test("logout revoga também token anterior e não afeta outro dispositivo",async()=>{
 const s=setup();const a=await s.login(),b=await s.login();const renewed=await s.use(a.token);
 const res=s.response();await s.auth.logout({},res,renewed.token);assert.ok(res.cleared);
 assert.equal((await s.use(a.token)).code,401);assert.equal((await s.use(renewed.token)).code,401);assert.ok((await s.use(b.token)).passed);
});
test("troca de senha e bloqueio invalidam sessões",async()=>{
 const s=setup();const a=await s.login();s.change();assert.equal((await s.use(a.token)).code,401);
 const t=setup();const b=await t.login();t.block();assert.equal((await t.use(b.token)).code,401);
 assert.equal(await t.auth.login(t.response(),t.user),false);
});
test("sessão antiga sem identificador persistente é rejeitada",async()=>{
 const s=setup();s.tokens.set("legacy",{payload:{id:"7",sessao_versao:0},expires:DAY});assert.equal((await s.use("legacy")).code,401);
});
