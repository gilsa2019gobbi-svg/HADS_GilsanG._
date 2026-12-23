"use strict";
// ----- INICIO - RELATORIOS DO PAINEL -----
document.addEventListener("DOMContentLoaded", () => {
    const el = id => document.getElementById(id);
    const link = document.querySelector('#menu-admin [data-secao="relatorios"]');
    const form = el("form-relatorio"), output = el("relatorio-resultado");
    if (!form || !link) return;
    const date = el("relatorio-data"), until = el("rp-until"), print = el("rp-print");
    const money = cents => (cents/100).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
    const short = d => d.split("-").reverse().join("/");
    const percent = n => n.toLocaleString("pt-BR",{maximumFractionDigits:1})+"%";
    const today = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date());
    date.value = until.value = today();
    let period="mes", request;
    function node(tag,content,cls) {
        const n=document.createElement(tag);
        if (content!=null) n.textContent=content;
        if (cls) n.className=cls;
        return n;
    }
    function box(cls,...items) {
        const n=node("div",null,cls);
        n.append(...items);
        return n;
    }
    function goal(r) {
        const key="bilhalva.meta."+r.from.slice(0,7);
        const details=node("details"), summary=node("summary","Definir meta mensal");
        const input=node("input"), label=node("label","Meta em R$ ");
        input.type="number"; input.min="0"; input.max="999999999"; input.step="0.01";
        input.inputMode="decimal"; label.append(input);
        const save=node("button","Salvar"), edit=node("form"), status=node("small");
        status.setAttribute("role","status");
        edit.append(label,save);
        details.append(summary,edit,node("small","Salva neste navegador. Use zero para remover."),status);
        const progress=node("progress");
        progress.setAttribute("aria-label","Progresso da meta mensal");
        function refresh(value) {
            progress.hidden=!value;
            progress.max=value||1;
            progress.value=r.value;
            summary.textContent=value?"Meta de "+money(value)+" · "+percent(100*r.value/value)+
                (r.value>=value?" atingida":" · Faltam "+money(value-r.value)):"Definir meta mensal";
        }
        try { input.value=localStorage.getItem(key)||""; } catch {}
        refresh(Math.round(Number(input.value)*100));
        edit.onsubmit=e=>{
            e.preventDefault();
            try {
                localStorage.setItem(key,input.value);
                refresh(Math.round(Number(input.value)*100));
                details.open=false;
            } catch {status.textContent="Não foi possível salvar neste navegador.";}
        };
        return box("rp-box rp-goal",details,progress);
    }
    function chart(r) {
        const monthly=r.series.length>31;
        const sums=new Map();
        for (const day of r.series) {
            const key=monthly?day.date.slice(0,7):day.date;
            sums.set(key,(sums.get(key)||0)+day.value);
        }
        const bars=box("rp-chart"), list=node("details");
        list.append(node("summary","Ver valores"));
        const max=Math.max(1,...sums.values());
        for (const [key,value] of sums) {
            const label=short(key)+" · "+money(value);
            const bar=box("rp-bar");
            const fill=node("span");
            fill.style.height=100*value/max+"%";
            bar.title=label;
            bar.append(fill);
            bars.append(bar);
            list.append(box("rp-row",node("span",short(key)),node("strong",money(value))));
        }
        bars.setAttribute("aria-hidden","true");
        return box("rp-box",node("h4",monthly?"Produção por mês":"Produção por dia"),
            node("small","Maior valor do período · "+money(Math.max(...sums.values()))),bars,
            box("rp-row",node("small",short(r.from)),node("small",short(r.end))),list);
    }
    function render(r) {
        const hero=box("rp-hero",node("small",short(r.from)+" a "+short(r.end)),
            node("div","Serviços concluídos"),node("strong",money(r.value)));
        hero.append(box("rp-row rp-cash",node("span","Recebido em caixa"),node("strong",money(r.paid))),
            node("small","Avulsos "+money(r.paidServices)+" · Vendas de pacotes "+money(r.paidPackages)));
        if (r.comparison) {
            const delta=r.prior?((r.value-r.prior)/r.prior*100):null;
            hero.append(node("small",(delta===null?"":(delta>0?"+":"")+percent(delta)+" · ")+
                "Serviços no período anterior "+money(r.prior)+" de "+short(r.previous)+" a "+short(r.priorEnd)));
        }
        if (r.current && r.type==="mes") {
            hero.append(box("rp-forecast",node("span","Projeção até o fim do mês"),
                node("strong",money(r.projection))));
        }
        if (r.onlyBooked) hero.append(node("small","Estimativa inicial com serviços concluídos e horários reservados."));
        hero.append(box("rp-row",node("span","A realizar · preço previsto"),node("b",money(r.booked))));
        const cards=box("rp-grid");
        const total=r.count+r.missed+r.canceled+r.future+r.pending;
        for (const [title,value] of [
            ["Atendimentos",r.count],["Cortes",r.cuts],
            ["Ticket médio",r.count?money(Math.round(r.value/r.count)):"—"],
            ["Cancelamentos",r.canceled+(total?" · "+percent(100*r.canceled/total):"")],
            ["Usos de pacote",r.packages],["Faltas",r.missed],["Agendados",r.future],["Em andamento ou processando",r.pending]
        ]) cards.append(box("rp-box",node("small",title),node("strong",value)));
        output.replaceChildren(hero);
        if (r.type==="mes") output.append(goal(r));
        output.append(cards);
        if (!total && !r.paid) output.prepend(node("p","Nenhum atendimento ou recebimento neste período.","rp-box"));
        if (r.series.length>1 && r.value) output.append(chart(r));
        const people=box("rp-box",node("h4","Por barbeiro"));
        for (const p of r.people) people.append(box("rp-person",
            box("rp-row",node("b",p.name),node("strong",money(p.value))),
            node("small",p.count+(p.count===1?" atendimento · ":" atendimentos · ")+p.cuts+(p.cuts===1?" corte · ":" cortes · ")+money(p.booked)+" a realizar")));
        if (!r.count) people.append(node("p","Nenhum atendimento concluído no período."));
        output.append(people);
        if (r.count) {
            const top=box("rp-box",node("h4","Serviços mais realizados"));
            for (const [name,n] of r.services) top.append(box("rp-row",node("span",name),node("strong",n)));
            top.append(node("small","Dia mais movimentado · "+["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"][r.peakDay]),
                node("small","Faixa mais movimentada · "+r.peakHour+"h às "+r.peakHour+"h59"));
            output.append(top);
        }
        output.append(node("small","O caixa considera somente pagamentos confirmados pela data de recebimento. Cada crédito usado conta na produção, sem nova entrada no caixa."));
        if (r.fallback) output.append(node("small","Preço atual usado em "+r.fallback+" registro(s) sem histórico."));
        const notes=node("details");
        notes.append(node("summary","Como calculamos"),
            node("p","Cortes incluem serviços com “corte” no nome. Pacotes entram pelo valor proporcional de cada uso. O ticket médio considera os concluídos. A taxa de cancelamento usa todos os horários do período. Horários em andamento usam o preço previsto até a conclusão automática."),
            node("p","No mês atual, após três dias completos de expediente e alguma produção, usamos a média por hora disponível da equipe atual. Descontamos pausas e bloqueios cadastrados, inclusive feriados bloqueados. Para cada dia restante, vale o maior entre a estimativa e a agenda, incluindo o que já foi concluído hoje. Não some o agendado à projeção."),
            node("p","A comparação usa o período anterior e, no período em andamento, vai até a data equivalente, incluindo o dia inteiro. Datas e horários de Brasília."));
        output.append(notes);
        output.hidden=false;
        print.disabled=false;
    }
    async function load() {
        request?.abort();
        request=new AbortController();
        const {signal}=request;
        output.hidden=print.disabled=true;
        const status=el("relatorio-aviso");
        if (!form.checkValidity()) {status.textContent="Confira as datas.";return;}
        status.textContent="Consultando relatório…";
        try {
            const params=new URLSearchParams({periodo:period,data:date.value,fim:until.value});
            const response=await fetch("/api/admin/relatorios/periodo?"+params,{signal,cache:"no-store"});
            const data=await response.json();
            if (signal.aborted) return;
            if (!response.ok) {status.textContent=data.mensagem||"Confira o período.";return;}
            render(data);
            status.textContent="";
        } catch {
            if (!signal.aborted) status.textContent="Não foi possível consultar. Tente atualizar.";
        }
    }
    const options=form.querySelectorAll("[data-period]");
    for (const btn of options) btn.onclick=()=>{
        period=btn.dataset.period;
        for (const item of options) item.setAttribute("aria-pressed",String(item===btn));
        const custom=period==="intervalo";
        el("rp-end").hidden=until.disabled=!custom;
        until.required=custom;
        el("rp-label").textContent=custom?"De":"Data de referência";
        if (custom && until.value<date.value) until.value=date.value;
        load();
    };
    form.onsubmit=e=>{e.preventDefault();load();};
    form.onchange=load;
    link.addEventListener("click",()=>load());
    print.onclick=()=>window.print();
    const openReport=()=>{if(location.hash==="#relatorios")link.click();};
    window.addEventListener("hashchange",openReport);
    openReport();
});
// ----- FIM - RELATORIOS DO PAINEL -----
