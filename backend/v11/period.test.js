"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const {range,summarize,capacity}=require("./period");
const {mountReports,consolidarRelatorio}=require("./reports");
const team=[{id:1,nome:"José",ativo:true}];
const schedule=Array.from({length:7},(_,dia)=>({dia,ativo:true,abertura:540,fechamento:1080,pausa_inicio:720,pausa_fim:780}));
const r=range({periodo:"mes",data:"2026-12-04"});
const now=new Date("2026-12-04T15:00Z");
const item=(dia,status="concluido",price=100)=>({dia,status,data_hora:new Date(dia+"T12:00Z"),hora:9,barbeiro_id:1,nome_servico:"Corte",valor_estimado:price});
const run=(rows,blocks=[])=>summarize(r,now,rows,team,schedule,blocks,n=>Math.round(n*100));
test("calendário, segunda-feira e validação",()=>{
    assert.equal(range({periodo:"semana",data:"2027-01-03"}).from,"2026-12-28");
    assert.equal(range({periodo:"mes",data:"2024-02-01"}).end,"2024-02-29");
    assert.throws(()=>range({periodo:"intervalo",data:"2026-01-01",fim:"2027-12-01"}));
    assert.throws(()=>range({periodo:"dia",data:"2026-02-29"}));
});
test("bloqueios sobrepostos e pausa",()=>{
    const b=(a,z)=>({inicio:new Date("2026-12-04T"+a+":00Z"),fim:new Date("2026-12-04T"+z+":00Z")});
    assert.equal(capacity("2026-12-04",schedule,team,[b(12,14),b(13,17)]),240);
});
test("projeção evita dupla contagem, desconta feriado e separa pendências",()=>{
    const rows=[1,2,3,4].map(n=>item("2026-12-0"+n));
    rows.push(item("2026-12-05","agendado",150),item("2026-12-06","agendado",50),
        item("2026-12-02","agendado"),item("2026-12-07","cancelado"),item("2026-11-04"),item("2026-11-05"));
    const t=run(rows,[{inicio:new Date("2026-12-25T03:00Z"),fim:new Date("2026-12-26T03:00Z")}]);
    assert.deepEqual([t.projection,t.count,t.booked,t.value,t.pending,t.canceled,t.prior],[305000,4,20000,40000,1,1,10000]);
    assert.equal(run([]).projection,null);
});
test("rotas administrativas e cálculo diário preservados",()=>{
    const routes=[],auth=()=>{},admin=()=>{};
    mountReports({get:(...args)=>routes.push(args)},{autenticar:auth,verificarAdmin:admin});
    assert.equal(routes.length,2);
    for(const route of routes) assert.deepEqual(route.slice(1,3),[auth,admin]);
    assert.equal(consolidarRelatorio("2026-01-01",[{valor_avulso:"35.01",valor_pacotes:"12.22",atendimentos:2,cortes:1,usos_pacote:1,precos_sem_historico:0}]).total.valor_estimado,"47.23");
});

test("faltas e cancelamentos não entram na produção nem na estimativa",()=>{
    const summary=run([item("2026-12-02","falta"),item("2026-12-04","cancelado"),
        {...item("2026-12-03","concluido",33.33),usa_pacote:true},item("2026-12-06","agendado",50)]);
    assert.deepEqual([summary.count,summary.value,summary.packages,summary.booked,summary.canceled,summary.missed],
        [1,3333,1,5000,1,1]);
    assert.equal(summary.people[0].cuts,1);
});
test("caixa separado da produção, confirmado por data de recebimento",async()=>{
    const {receipts}=require("./period");
    const pool={query:async(sql,dates)=>{
        assert.deepEqual(dates,[r.from,r.end]);
        assert.match(sql,/anulado_em IS NULL/);
        assert.match(sql,/recebido_em/);
        return {rows:[{servicos:"35.25",pacotes:"100.10"}]};
    }};
    assert.deepEqual(await receipts(pool,r.from,r.end,n=>Math.round(n*100)),{paidServices:3525,paidPackages:10010,paid:13535});
});
test("agenda sem confirmação manual e caixa restrito ao administrador",()=>{
    const routes=[],auth=()=>{},admin=()=>{};
    const app=Object.fromEntries(["get","patch","post"].map(m=>[m,(...a)=>routes.push(a)]));
    require("./attendance").mountAttendance(app,{autenticar:auth,verificarAdmin:admin,route:f=>f});
    assert.equal(routes.length,5);
    for(const [path,first,second] of routes){
        assert.equal(first,auth);
        if(path.includes("/admin/"))assert.equal(second,admin);
        assert.ok(!path.endsWith("/concluir"));
    }
});
