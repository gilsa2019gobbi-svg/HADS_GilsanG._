"use strict";
const { validDate, localDate, localInstant } = require("./domain");
const shift = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0,10);
const days = (from, to) => Math.round((Date.parse(to)-Date.parse(from))/86400000);
const weekday = date => new Date(date).getUTCDay();

function range(q) {
    const start = validDate(q.data);
    if (start < "2000-01-01" || start > "2099-12-31") throw Error();
    let from = start, end = start, previous = shift(start,-1);
    const type = q.periodo;
    if (type === "semana") {
        from = shift(start,-((weekday(start)+6)%7));
        end = shift(from,6);
        previous = shift(from,-7);
    } else if (type === "mes") {
        from = start.slice(0,7)+"-01";
        end = shift(shift(from,32).slice(0,7)+"-01",-1);
        previous = shift(from,-1).slice(0,7)+"-01";
    } else if (type === "ano") {
        from = start.slice(0,4)+"-01-01";
        end = start.slice(0,4)+"-12-31";
        previous = shift(from,-1).slice(0,4)+"-01-01";
    } else if (type === "intervalo") {
        end = validDate(q.fim);
        if (end < start || days(start,end)>365) throw Error();
        previous = shift(start,-1-days(start,end));
    } else if (type !== "dia") throw Error();
    return {from,end,previous,type};
}

// Minutos de trabalho da equipe, descontando pausas e a união dos bloqueios.
function capacity(date, schedule, team, blocks) {
    const d = schedule.find(x=>x.dia===weekday(date));
    if (!d?.ativo) return 0;
    const intervals = d.pausa_inicio == null ? [[d.abertura,d.fechamento]] :
        [[d.abertura,d.pausa_inicio],[d.pausa_fim,d.fechamento]];
    let result = 0;
    for (const [a,b] of intervals) {
        const start = +localInstant(date,a), stop = +localInstant(date,b);
        for (const person of team) {
            let cursor = start;
            for (const block of blocks) {
                if (+block.inicio >= stop) break;
                if (+block.fim <= cursor || (block.barbeiro_id != null && String(block.barbeiro_id)!==String(person.id))) continue;
                result += Math.max(0,+block.inicio-cursor);
                cursor = Math.max(cursor,+block.fim);
            }
            result += Math.max(0,stop-cursor);
        }
    }
    return result/60000;
}

function summarize(r,now,rows,team,schedule,blocks,centavos) {
    const today = localDate(now);
    const current = today>=r.from && today<=r.end;
    const byDay = new Map(), people = new Map(), services = new Map();
    const hours = Array(24).fill(0), week = Array(7).fill(0);
    const active = team.filter(b=>b.ativo);
    for (const b of team) people.set(String(b.id),{name:b.nome,count:0,cuts:0,value:0,booked:0});
    for (let date=r.from;date<=r.end;date=shift(date,1)) byDay.set(date,{date,value:0,booked:0});
    let priorEnd = shift(r.from,-1);
    if (current && r.type==="ano") priorEnd = r.previous.slice(0,4)+(today.endsWith("02-29")?"-02-28":today.slice(4));
    else if (current && days(r.from,today)<days(r.previous,priorEnd)) priorEnd=shift(r.previous,days(r.from,today));
    const t = {value:0,booked:0,count:0,cuts:0,packages:0,fallback:0,future:0,pending:0,missed:0,canceled:0,prior:0};
    for (const row of rows) {
        const date = row.dia;
        if (date<r.from) {
            if (date<=priorEnd && row.status==="concluido") t.prior+=centavos(row.valor_estimado);
            continue;
        }
        if (row.status==="cancelado") {t.canceled++;continue;}
        if (row.status==="falta") {t.missed++;continue;}
        const done = row.status==="concluido";
        if (!done && +row.data_hora<+now) {t.pending++;if(!row.duracao_minutos || +row.data_hora+row.duracao_minutos*60000<=+now)continue;}
        const amount = centavos(row.valor_estimado);
        const person = people.get(String(row.barbeiro_id));
        const key = done?"value":"booked";
        t[key]+=amount;
        byDay.get(date)[key]+=amount;
        if (person) person[key]+=amount;
        if (row.preco_sem_historico) t.fallback++;
        if (!done) {if(+row.data_hora>=+now)t.future++;continue;}
        t.count++;
        const cut = /corte/i.test(row.nome_servico)?1:0;
        t.cuts+=cut;
        if (row.usa_pacote) t.packages++;
        if (person) {person.count++;person.cuts+=cut;}
        services.set(row.nome_servico,(services.get(row.nome_servico)||0)+1);
        week[weekday(date)]++;
        hours[row.hora]++;
    }
    let base=0,minutes=0,worked=0,projection=null;
    if (current && r.type==="mes") {
        for (const day of byDay.values()) {
            day.minutes=capacity(day.date,schedule,active,blocks);
            if (day.date<today && day.minutes>0) {
                worked++;base+=day.value;minutes+=day.minutes;
            }
        }
        if (worked>=3 && base>0) {
            projection=t.value;
            for (const day of byDay.values()) if (day.date>=today) {
                projection+=Math.max(day.booked,Math.round(base*day.minutes/minutes)-day.value);
            }
        }
    }
    const peak = arr => t.count?arr.indexOf(Math.max(...arr)):null;
    return {...r,today,priorEnd,current,worked,projection,...t,
        comparison:today>=r.from,peakHour:peak(hours),peakDay:peak(week),
        series:[...byDay.values()],people:[...people.values()].filter(p=>p.count || p.booked || active.some(b=>b.nome===p.name)).sort((a,b)=>b.value-a.value),
        services:[...services].sort((a,b)=>b[1]-a[1]).slice(0,5)};
}

async function receipts(pool,from,end,centavos) {
    const {rows:[row]}=await pool.query(
        "SELECT sum(valor) FILTER (WHERE agendamento_id IS NOT NULL) AS servicos, sum(valor) FILTER (WHERE pacote_cliente_id IS NOT NULL) AS pacotes FROM bilhalva.recebimentos WHERE anulado_em IS NULL AND recebido_em>=($1::date::timestamp AT TIME ZONE 'America/Sao_Paulo') AND recebido_em<(($2::date+1)::timestamp AT TIME ZONE 'America/Sao_Paulo')",
        [from,end]);
    const paidServices=centavos(row.servicos),paidPackages=centavos(row.pacotes);
    return {paidServices,paidPackages,paid:paidServices+paidPackages};
}

async function readPeriod(r,{pool,BASE,centavos}) {
    const now=new Date(), today=localDate(now);
    const forecast=r.type==="mes" && r.from<=today && today<=r.end;
    const [items,team,schedule,blocks,cash]=await Promise.all([
        pool.query(`WITH itens AS (${BASE}
            WHERE a.status IN ('concluido','agendado','cancelado','falta')
            AND a.data_hora >= ($1::date::timestamp AT TIME ZONE 'America/Sao_Paulo')
            AND a.data_hora < (($2::date+1)::timestamp AT TIME ZONE 'America/Sao_Paulo'))
            SELECT itens.*, to_char(data_hora AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD') AS dia,
            extract(hour FROM data_hora AT TIME ZONE 'America/Sao_Paulo')::int AS hora FROM itens`,[r.previous,r.end]),
        pool.query("SELECT id,nome,ativo FROM public.barbeiros ORDER BY nome"),
        forecast?pool.query("SELECT * FROM public.horarios_funcionamento"):{rows:[]},
        forecast?pool.query("SELECT inicio,fim,barbeiro_id FROM public.bloqueios_agenda WHERE fim>$1 AND inicio<$2 ORDER BY inicio",[localInstant(r.from,0),localInstant(r.end,1440)]):{rows:[]},
        receipts(pool,r.from,r.end,centavos)
    ]);
    const result=summarize(r,now,items.rows,team.rows,schedule.rows,blocks.rows,centavos);
    if(forecast && result.projection===null){
        result.onlyBooked=true;
        result.projection=result.value+result.booked;
    }
    return {...result,...cash};
}

function mountPeriod(app,{pool,autenticar,verificarAdmin,BASE,centavos}) {
    app.get("/api/admin/relatorios/periodo",autenticar,verificarAdmin,async(req,res)=>{
        res.set("Cache-Control","private, no-store");
        let r;
        try {r=range(req.query);} catch {return res.status(400).json({mensagem:"Escolha um período válido de até 366 dias."});}
        try {
            res.json(await readPeriod(r,{pool,BASE,centavos}));
        } catch(e) {
            console.error("Relatório por período",e.code||e.name);
            res.status(500).json({mensagem:"Não foi possível consultar o relatório."});
        }
    });
}
module.exports={readPeriod,receipts,mountPeriod,range,summarize,capacity};
