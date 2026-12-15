const test=require("node:test");
const assert=require("node:assert/strict");
const {id,validDate,instant,normalizeSchedule,slots,packageInput,localInstant}=require("../v11/domain");
const {canSend,notificationMessage,startNotifications}=require("../v11/notifications");
const {mountV11}=require("../v11/routes");

const day={dia:1,ativo:true,abertura:540,fechamento:1080,pausa_inicio:720,pausa_fim:780};
const date="2099-01-05";
const opts={date,day,step:30,duration:60,now:0};
test("valid ids and calendar dates reject malformed values",()=>{
    assert.equal(id("9223372036854775807"),"9223372036854775807");
    for(const invalid of ["0","-1","1 OR 1=1","9223372036854775808",null])assert.throws(()=>id(invalid));
    assert.throws(()=>validDate("2026-02-30"));assert.throws(()=>instant("2026-02-30T10:00:00-03:00"));
    assert.equal(validDate(date),date);
});
test("schedule defaults, lunch break and closed days",()=>{
    const found=slots(opts).map(x=>x.horario);
    assert.ok(found.includes("09:00"));assert.ok(found.includes("11:00"));
    assert.ok(!found.includes("11:30"));assert.ok(!found.includes("12:00"));
    assert.ok(found.includes("13:00"));assert.ok(found.includes("17:00"));assert.ok(!found.includes("17:30"));
    assert.deepEqual(slots({...opts,day:{...day,ativo:false}}),[]);
});
test("slots respect interval overlaps and allow adjacency",()=>{
    const found=slots({...opts,duration:30,busy:[{inicio:localInstant(date,600),fim:localInstant(date,660)}]}).map(x=>x.horario);
    assert.ok(found.includes("09:30"));assert.ok(!found.includes("10:00"));assert.ok(!found.includes("10:30"));assert.ok(found.includes("11:00"));
});
test("availability skips past times and uses Sao Paulo",()=>{
    assert.equal(localInstant("2026-12-14",540).toISOString(),"2026-12-14T12:00:00.000Z");
    assert.ok(!slots({...opts,now:localInstant(date,600).getTime()}).some(x=>x.horario==="10:00"));
    assert.equal(localInstant(date,1440).getTime()-localInstant(date,0).getTime(),86400000);
});
test("schedule validation rejects duplicate days, invalid steps and breaks",()=>{
    const base={nome:"MS Barbearia",intervalo_minutos:30,notificacoes_email:false,dias:Array.from({length:7},(_,dia)=>({...day,dia}))};
    assert.equal(normalizeSchedule(base).dias.length,7);
    assert.throws(()=>normalizeSchedule({...base,intervalo_minutos:7}));
    assert.throws(()=>normalizeSchedule({...base,dias:Array(7).fill(day)}));
    assert.throws(()=>normalizeSchedule({...base,dias:base.dias.map(d=>({...d,pausa_fim:700}))}));
});
test("package validation preserves exact cents and rejects unsafe values",()=>{
    const p={nome:"4 cortes",quantidade:4,preco:100,validade_dias:null,servico_id:null,ativo:true};
    assert.equal(packageInput(p).preco,"100.00");
    assert.throws(()=>packageInput({...p,quantidade:0}));
    assert.throws(()=>packageInput({...p,preco:10.001}));
    assert.throws(()=>packageInput({...p,preco:-1}));
});
test("notification delivery defaults off and excludes obsolete reminders",()=>{
    assert.equal(startNotifications({env:{}}),null);
    assert.equal(canSend({tipo:"lembrete",status:"cancelado",data_hora:date,notificacoes_email:true}),false);
    assert.equal(canSend({tipo:"confirmacao",status:"agendado",data_hora:date,notificacoes_email:false}),false);
    assert.equal(canSend({tipo:"cancelamento",status:"cancelado",data_hora:date,notificacoes_email:true}),true);
    const msg=notificationMessage({id:1,tipo:"cancelamento",data_hora:date,servico:"Corte",barbeiro:"Teste"},"fake@example.invalid","sender@example.invalid");
    assert.equal(msg.to,"fake@example.invalid");assert.ok(msg.text.includes("Corte"));
});
function harness(pool){
    const endpoints=new Map(),auth=()=>{},admin=()=>{};
    const app=Object.fromEntries(["get","post","put","patch","delete"].map(method=>[method,(path,...handlers)=>endpoints.set(method+" "+path,handlers)]));
    mountV11(app,{pool,autenticar:auth,verificarAdmin:admin});
    return {endpoints,auth,admin,call:async(key,req)=>{
        let status=200,payload;
        const res={status(code){status=code;return this;},json(data){payload=data;return this;}};
        await endpoints.get(key).at(-1)(req,res);
        return {status,payload};
    }};
}
test("administrative routes include admin middleware",()=>{
    const h=harness({});
    for(const [key,handlers] of h.endpoints){
        if(key.includes("/api/v11/admin/"))assert.deepEqual(handlers.slice(0,2),[h.auth,h.admin],key);
    }
});
test("unlinked client cannot see management data",async()=>{
    const h=harness({query:async()=>({rows:[]})});
    const response=await h.call("get /api/v11/gestao/agendamentos",{usuario:{id:"1"},query:{data:date}});
    assert.equal(response.status,403);
});
test("staff cannot conclude another barber appointment and transaction rolls back",async()=>{
    const seen=[];
    const db={query:async(sql)=>{
        seen.push(sql);
        if(sql.includes("LEFT JOIN public.permissoes_usuarios"))return {rows:[{perfil:"cliente",barbeiro_id:"2",pode_concluir:true}]};
        if(sql.includes("FROM public.agendamentos WHERE id="))return {rows:[{id:"7",barbeiro_id:"3",status:"agendado",data_hora:"2000-01-01"}]};
        return {rows:[]};
    },release(){seen.push("RELEASE");}};
    const h=harness({connect:async()=>db});
    const response=await h.call("patch /api/v11/gestao/agendamentos/:id/concluir",{usuario:{id:"1"},params:{id:"7"},body:{}});
    assert.equal(response.status,403);
    assert.ok(seen.includes("ROLLBACK"));assert.ok(seen.includes("RELEASE"));assert.ok(!seen.some(q=>q.startsWith("UPDATE public.agendamentos")));
});
test("customer balance query uses the authenticated id",async()=>{
    let bound;
    const h=harness({query:async(sql,args)=>{bound=args;return {rows:[]};}});
    const response=await h.call("get /api/v11/me/pacotes",{usuario:{id:"42"},query:{usuario_id:"99"}});
    assert.equal(response.status,200);assert.deepEqual(bound,["42"]);
});
