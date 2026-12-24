"use strict";
document.addEventListener("DOMContentLoaded",async()=>{
    const $=id=>document.getElementById(id);
    const integrado=document.body.classList.contains("v11-integrated");
    const modulos=new Set(["agenda","config","bloqueios","pacotes","acessos"]);
    const prefix="/api/v11";
    const say=(msg,error=false)=>{$("status").textContent=msg;$("status").className=error?"alert alert-danger":"alert alert-success";$("status").hidden=!msg;};
    function lockAgenda(status){
        if(integrado)return;
        $("app").hidden=true;
        $("entrar-equipe").hidden=false;
        $("sair-equipe").hidden=status===401;
        $("lista-agenda").replaceChildren();
        $("cliente-manual").replaceChildren();
        $("ag-resumo").replaceChildren();
        $("form-manual").reset();
        say(status===401?"Entre para acessar sua agenda.":"Esta conta não tem acesso à agenda profissional. Confira o vínculo com o proprietário.",true);
    }
    const api=async(path,method="GET",body)=>{
        const options={method,credentials:"same-origin",cache:"no-store"};
        if(body!==undefined){options.headers={"Content-Type":"application/json"};options.body=JSON.stringify(body);}
        const r=await fetch(path,options),data=await r.json();
        if(!r.ok){
            if(r.status===401||r.status===403&&/\/gestao\/(me|agendamentos)(\?|$)/.test(path))lockAgenda(r.status);
            throw Object.assign(new Error(data.mensagem||"Não foi possível realizar a operação."),{status:r.status});
        }
        return data;
    };
    const v=(id)=>$(id).value;
    const checked=id=>$(id).checked;
    const dateLocal=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    const fmt=val=>new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(new Date(val));
    const money=x=>Number(x).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
    const opt=(value,name)=>{const o=document.createElement("option");o.value=value;o.textContent=name;return o;};
    function select(id,items,placeholder,labels=x=>x.nome){
        const el=$(id),old=el.value;
        el.replaceChildren(opt("",placeholder),...items.map(x=>opt(String(x.id),labels(x))));
        if([...el.options].some(x=>x.value===old))el.value=old;
    }
    function btn(label,fn){
        const b=document.createElement("button");b.type="button";b.className="btn btn-outline-secondary btn-sm";b.textContent=label;
        b.addEventListener("click",async()=>{b.disabled=true;try{await fn();}catch(e){say(e.message,true);}finally{b.disabled=false;}});
        return b;
    }
    function item(container,headline,details,buttons=[]){
        const box=document.createElement("article");box.className="item";
        const h=document.createElement("strong");h.textContent=headline;box.append(h);
        const p=document.createElement("p");p.textContent=details;box.append(p);
        if(buttons.length){const actions=document.createElement("div");actions.className="actions";actions.append(...buttons);box.append(actions);}
        $(container).append(box);
    }
    const clear=id=>$(id).replaceChildren();
    function bind(id,fn){
        $(id).addEventListener("submit",async e=>{
            e.preventDefault();const buttons=[...$(id).querySelectorAll("button")];buttons.forEach(b=>b.disabled=true);
            try{await fn();}catch(err){say(err.message,true);}finally{buttons.forEach(b=>b.disabled=false);}
        });
    }
    function click(id,fn){$(id).addEventListener("click",async()=>{try{await fn();}catch(e){say(e.message,true);}});}
    async function search(kind){
        const params=new URLSearchParams({q:v("busca-"+kind)});
        if(kind==="acesso")params.set("finalidade","acesso");
        const data=await api(prefix+"/gestao/clientes?"+params);
        select("cliente-"+kind,data.clientes,data.clientes.length?"Selecione uma conta":"Nenhuma conta encontrada",x=>x.email?x.nome+" · "+x.email:x.nome);
        if(kind==="acesso"){
            $("cliente-acesso").value="";
            $("barbeiro-acesso").value="";
            $("pode-agendar").checked=$("pode-concluir").checked=false;
        }
    }
    let access,barbers=[],services=[],packages=[],agendaVersion=0,slotVersion=0,tabVersion=0,pendingPurchase=null;
    const admin=()=>access.admin===true;
    // ----- INICIO - MINHA AGENDA DO PROPRIETARIO -----
    let minha=false;
    function renderScope(){
        if(!integrado)return;
        const linked=!!access.barbeiro_id && !!access.profissional;
        if(!linked)minha=false;
        $("visoes-agenda").hidden=!linked;
        $("minha-agenda").setAttribute("aria-pressed",String(minha));
        $("gestao-geral").setAttribute("aria-pressed",String(!minha));
        $("agenda-pessoal").hidden=!minha;
        $("agenda-pessoal").textContent=minha?access.profissional:"";
        const campo=$("barbeiro-manual");
        campo.closest("label").hidden=minha;
        if(minha)campo.value=access.barbeiro_id;
    }
    function useBarbers(rows){
        barbers=rows.filter(b=>b.ativo);
        select("barbeiro-manual",barbers,"Selecione");
        select("barbeiro-bloqueio",barbers,"Todos");
        select("barbeiro-acesso",barbers.filter(b=>!b.meu_perfil),"Selecione");
        renderScope();
    }
    async function switchScope(personal){
        if(minha===personal)return;
        minha=personal;
        renderScope();
        await Promise.all([loadAgenda(),available()]);
    }
    // ----- FIM - MINHA AGENDA DO PROPRIETARIO -----
    async function base(){
        if(!integrado){
            $("nome-profissional").textContent=access.profissional;
            if(!access.pode_agendar&&!access.pode_concluir)$("escopo-agenda").textContent="Somente consulta";
            $("barbeiro-manual").defaultValue=access.barbeiro_id;
            if(access.pode_agendar){
                const data=await api("/api/servicos");
                select("servico-manual",data.servicos,"Selecione");
            }
            return;
        }
        const [b,s]=await Promise.all([api("/api/admin/barbeiros"),api("/api/servicos")]);
        services=s.servicos;
        useBarbers(b.barbeiros);
        select("servico-manual",services,"Selecione");
        select("pacote-servico",services,"Qualquer serviço");
    }
    async function available(){
        const current=++slotVersion;
        $("horario-manual").replaceChildren(opt("","Selecione"));
        if(!v("barbeiro-manual")||!v("servico-manual")||!v("data-agenda"))return;
        const data=await api(prefix+"/disponibilidade?"+new URLSearchParams({barbeiro_id:v("barbeiro-manual"),servico_id:v("servico-manual"),data:v("data-agenda")}));
        if(current!==slotVersion)return;
        $("horario-manual").replaceChildren(opt("","Selecione"),...data.horarios.map(h=>opt(h.data_hora,h.horario)));
    }
    // ----- INICIO - AGENDA DO DIA -----
    const statuses={agendado:"Agendado",concluido:"Concluído",falta:"Falta",cancelado:"Cancelado"};
    const clock=new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"});
    function tag(type,cls,text){
        const n=document.createElement(type);n.className=cls;n.textContent=text;return n;
    }
    function agendaRow(a){
        const row=tag("article","ag-row "+a.status,"");
        const start=new Date(a.data_hora);
        const times=tag("div","ag-time",clock.format(start));
        times.append(tag("small","",clock.format(+start+a.duracao_minutos*60000)));
        const info=tag("div","ag-info","");
        info.append(tag("strong","",a.cliente),tag("span","",integrado?a.servico+" · "+a.barbeiro:a.servico+" · "+a.duracao_minutos+" min"));
        if(a.pacote)info.append(tag("small","","1 crédito · "+a.pacote));
        if(admin()&&a.recebimento)info.append(tag("small","","Recebido · "+money(a.valor)));
        const badge=tag("span","ag-state",a.status==="agendado"&&a.iniciou&&!a.terminou?"Em atendimento":statuses[a.status]);
        row.append(times,info,badge);
        const menu=tag("details","ag-menu","");
        const summary=tag("summary","","•••");
        summary.setAttribute("aria-label","Ações de "+a.cliente+" às "+clock.format(start));
        const list=tag("div","ag-options","");
        menu.append(summary,list);
        function action(label,path,method,body,question){
            list.append(btn(label,async()=>{
                if(!confirm(question||label+"?"))return;
                menu.open=false;
                const result=await api(prefix+path,method,body);
                say(result.mensagem||"Pagamento registrado.");
                await loadAgenda();
                if($("manual").open)await available();
            }));
        }
        const base="/gestao/agendamentos/"+a.id;
        const correct=(label,status)=>action(label,base+"/correcao","PATCH",{anterior:a.status,status},
            label+"?"+(a.consumo?" O crédito será devolvido.":"")+(a.recebimento?" O pagamento permanecerá no caixa até você anulá-lo.":""));
        if(a.status==="agendado"&&!a.iniciou&&(admin()||access.pode_agendar))
            action("Cancelar agendamento",base+"/cancelar","PATCH");
        if(a.iniciou&&(admin()||access.pode_concluir)&&a.status!=="cancelado"){
            if(a.status!=="falta")correct("Cliente não compareceu","falta");
            else if(a.terminou)correct("Corrigir falta para concluído","concluido");
            if(admin())correct("Corrigir para cancelado","cancelado");
        }
        if(admin()&&a.status==="concluido"&&a.consumo)
            action("Estornar crédito","/admin/agendamentos/"+a.id+"/estornar","POST",{consumo:a.consumo},"Devolver o crédito e considerar o serviço avulso?");
        if(admin()&&a.recebimento)
            action("Anular recebimento","/admin/recebimentos/"+a.recebimento+"/anular","PATCH");
        else if(admin()&&a.status==="concluido"&&!a.consumo&&Number(a.valor)>0)
            action("Registrar recebimento","/admin/recebimentos/servico/"+a.id,"POST",undefined,"Confirma que recebeu "+money(a.valor)+" pelo serviço?");
        if(list.childElementCount)row.append(menu);
        return row;
    }
    let previous="",loading=false;
    async function loadAgenda(quiet=false){
        const current=++agendaVersion,date=v("data-agenda");
        const alert=$("ag-aviso");
        if(!quiet){
            previous="";clear("lista-agenda");clear("ag-resumo");
            alert.hidden=false;alert.textContent=date?"Consultando agenda…":"Escolha uma data.";
        }
        if(!date){loading=false;return;}
        loading=true;
        try{
            const params=new URLSearchParams({data:date});
            if(minha)params.set("escopo","minha");
            const d=await api(prefix+"/gestao/agendamentos?"+params);
            if(current!==agendaVersion||date!==v("data-agenda"))return;
            if(d.acesso&&["usuario_id","admin","barbeiro_id","profissional","pode_agendar","pode_concluir"].some(k=>d.acesso[k]!==access[k])){
                $("app").hidden=true;
                location.reload();
                return;
            }
            alert.hidden=true;
            const key=JSON.stringify(d.agendamentos);
            if(previous===key||quiet&&document.querySelector(".ag-menu[open]"))return;
            const rows=d.agendamentos;
            $("ag-resumo").replaceChildren(...Object.entries(statuses).map(([id,label])=>{
                const stat=tag("div",id,"");stat.append(tag("strong","",rows.filter(r=>r.status===id).length),tag("small","",label+"s"));return stat;
            }));
            $("lista-agenda").replaceChildren(...rows.map(agendaRow));
            if(!rows.length)item("lista-agenda","Dia livre","Nenhum agendamento para esta data.");
            previous=key;
        }catch(e){
            if(current===agendaVersion&&minha&&e.status===409){
                location.reload();return;
            }
            if(current===agendaVersion){alert.hidden=false;alert.textContent=e.message+" Tentaremos atualizar novamente.";}
        }finally{if(current===agendaVersion)loading=false;}
    }
    document.addEventListener("click",e=>document.querySelectorAll(".ag-menu[open]").forEach(m=>{if(!m.contains(e.target))m.open=false;}));
    document.addEventListener("keydown",e=>{if(e.key==="Escape")document.querySelectorAll(".ag-menu[open]").forEach(m=>{m.open=false;m.firstChild.focus();});});
    // ----- FIM - AGENDA DO DIA -----
    function minutes(x){if(x===1440)return "24:00";return String(Math.floor(x/60)).padStart(2,"0")+":"+String(x%60).padStart(2,"0");}
    function parseTime(t,optional=false){
        if(!t&&optional)return null;
        if(!/^\d{2}:\d{2}$/.test(t))throw new Error("Horário inválido (HH:MM).");
        const [h,m]=t.split(":").map(Number);
        if(h>24||m>59||(h===24&&m!==0))throw new Error("Horário inválido.");
        return h*60+m;
    }
    async function loadConfig(){
        const [c,n]=await Promise.all([api(prefix+"/admin/configuracao"),api(prefix+"/admin/notificacoes")]);
        $("notificacoes-status").textContent=(n.envio_automatico?"Envio SMTP habilitado pelo servidor.":"Envio SMTP desabilitado pelo servidor.")+" "+n.resumo.map(x=>x.estado+": "+x.quantidade).join(" · ");
        $("whatsapp-loja").value=c.whatsapp||"";$("nome").value=c.nome;$("intervalo").value=c.intervalo_minutos;$("notificacoes").checked=c.notificacoes_email;
        clear("dias");
        const labels=["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
        for(const d of c.dias){
            const row=document.createElement("div");row.className="dia";row.dataset.day=d.dia;
            const label=document.createElement("label"),check=document.createElement("input");check.type="checkbox";check.checked=d.ativo;check.dataset.field="ativo";label.append(check," "+labels[d.dia]);row.append(label);
            for(const [field,name] of [["abertura","Abre"],["fechamento","Fecha"],["pausa_inicio","Pausa início"],["pausa_fim","Pausa fim"]]){
                const l=document.createElement("label");l.textContent=name;const input=document.createElement("input");input.className="form-control";input.placeholder="HH:MM";input.maxLength=5;input.dataset.field=field;input.value=d[field]===null?"":minutes(d[field]);l.append(input);row.append(l);
            }
            $("dias").append(row);
        }
    }
    async function loadBlocks(){
        const d=await api(prefix+"/admin/bloqueios");clear("lista-bloqueios");
        for(const x of d.bloqueios)item("lista-bloqueios",x.motivo,fmt(x.inicio)+" – "+fmt(x.fim)+" · "+(barbers.find(b=>String(b.id)===String(x.barbeiro_id))?.nome||"Todos / profissional inativo"),[btn("Remover",async()=>{if(!confirm("Remover bloqueio?"))return;await api(prefix+"/admin/bloqueios/"+x.id,"DELETE");await loadBlocks();say("Bloqueio removido.");})]);
    }
    async function loadPackages(){
        const d=await api(prefix+"/admin/pacotes");packages=d.pacotes;
        clear("lista-pacotes");select("pacote-compra",packages.filter(p=>p.ativo),"Selecione",p=>p.nome+" · "+money(p.preco));
        for(const p of packages)item("lista-pacotes",p.nome,p.quantidade+" cortes • "+money(p.preco)+" • "+(p.ativo?"Ativo":"Inativo"),[btn("Editar",()=>{
            for(const [id,value] of Object.entries({"pacote-id":p.id,"pacote-nome":p.nome,"pacote-quantidade":p.quantidade,"pacote-preco":p.preco,"pacote-validade":p.validade_dias??"","pacote-servico":p.servico_id??""}))$(id).value=value;
            if(p.servico_id&&!services.some(s=>String(s.id)===String(p.servico_id))){$("pacote-servico").append(opt(p.servico_id,"Serviço inativo ("+p.servico_id+")"));$("pacote-servico").value=p.servico_id;}
            $("pacote-ativo").checked=p.ativo;$("form-pacote").scrollIntoView({block:"start"});
        })]);
    }
    async function loadAccess(){
        const d=await api(prefix+"/admin/acessos");clear("lista-acessos");
        if(!d.acessos.length)item("lista-acessos","Nenhuma conta vinculada","Busque uma conta e escolha a agenda para liberar o acesso.");
        for(const p of d.acessos){
            if(p.perfil==="admin"){
                item("lista-acessos",p.nome,"Proprietário · Agenda de "+p.profissional+(p.profissional_ativo?"":" (inativa)")+"\nGerencie este vínculo em Barbeiros → Editar.");
                continue;
            }
            const permissions=[];
            if(p.pode_agendar)permissions.push("Criar e cancelar");
            if(p.pode_concluir)permissions.push("Corrigir presença e faltas");
            const label=p.nome+" · "+p.email;
            const state=p.ativo&&p.profissional_ativo?permissions.join(" · ")||"Somente consulta":"Acesso inativo";
            item("lista-acessos",p.nome,p.email+"\nAgenda de "+p.profissional+"\n"+state,[btn("Editar",()=>{
                select("cliente-acesso",[{id:p.usuario_id,nome:label}],"Selecione");
                $("cliente-acesso").value=p.usuario_id;
                $("barbeiro-acesso").value=p.barbeiro_id;
                $("pode-agendar").checked=p.pode_agendar;
                $("pode-concluir").checked=p.pode_concluir;
                $("barbeiro-acesso").focus();
            }),btn("Revogar",async()=>{
                if(!confirm("Revogar o acesso de "+label+" à agenda de "+p.profissional+"?"))return;
                await api(prefix+"/admin/acessos/"+p.usuario_id,"DELETE");
                $("form-acesso").reset();clear("cliente-acesso");
                await loadAccess();say("Acesso revogado.");
            })]);
        }
    }
    async function showTab(name){
        const current=++tabVersion;
        try{await ({agenda:loadAgenda,config:loadConfig,bloqueios:loadBlocks,pacotes:loadPackages,acessos:loadAccess}[name])();if(current===tabVersion&&!$("app").hidden)say("");}catch(e){if(current===tabVersion)say(e.message,true);}
    }
    if(!integrado){
        click("sair-equipe",async()=>{
            await api("/api/logout","POST");
            $("app").hidden=true;
            location.replace("/index.html?site=1");
        });
        window.addEventListener("pageshow",event=>{if(event.persisted)location.reload();});
    }
    try{
        access=(await api(prefix+"/gestao/me")).acesso;
        document.querySelectorAll("[data-admin]").forEach(x=>x.hidden=!admin());
        if(!integrado&&admin()){window.location.replace("admin.html#agenda");return;}
        if(integrado&&!admin()){location.replace("/gestao-v11.html");return;}
        if(!integrado)$("sair-equipe").hidden=false;
        $("manual").hidden=!admin()&&!access.pode_agendar;
        $("data-agenda").value=dateLocal();
        await base();
        $("app").hidden=false;
        if(integrado){
            click("minha-agenda",()=>switchScope(true));
            click("gestao-geral",()=>switchScope(false));
            document.addEventListener("equipe-atualizada",async e=>{
                try{
                    const rows=e.detail;
                    const owner=rows.find(b=>b.meu_perfil&&b.ativo);
                    if(String(owner?.id||"")!==String(access.barbeiro_id||"")||owner?.nome!==(access.profissional||undefined)){
                        access=(await api(prefix+"/gestao/me")).acesso;
                    }
                    useBarbers(rows);
                    if($("agenda").getClientRects().length)await loadAgenda();
                }catch(e){say(e.message,true);}
            });
            document.querySelectorAll("#menu-admin [data-secao]").forEach(link=>{
                if(modulos.has(link.dataset.secao)){
                    link.addEventListener("click",()=>showTab(link.dataset.secao));
                }
            });
            const rota=decodeURIComponent(window.location.hash.slice(1));
            if(modulos.has(rota)){
                document.querySelector('#menu-admin [data-secao="'+rota+'"]')?.click();
            }
        }else{
            await showTab("agenda");
        }
    }catch(e){if(integrado||![401,403].includes(e.status))say(e.message,true);return;}
    let lastToday=dateLocal();
    const refresh=()=>{
        if(document.hidden||loading||!$("agenda").getClientRects().length)return;
        const today=dateLocal();
        if(lastToday!==today&&!$("manual").open){
            if(v("data-agenda")===lastToday){$("data-agenda").value=today;available().catch(e=>say(e.message,true));}
            lastToday=today;
        }
        void loadAgenda(true);
    };
    setInterval(refresh,25000);
    document.addEventListener("visibilitychange",refresh);
    $("manual").addEventListener("toggle",()=>{if($("manual").open)available().catch(e=>say(e.message,true));});
    for(const id of ["barbeiro-manual","servico-manual","data-agenda"])$(id).addEventListener("change",async()=>{try{if(id==="data-agenda")await loadAgenda();await available();}catch(e){say(e.message,true);}});
    for(const k of (integrado?["manual","compra","acesso"]:["manual"]))click("buscar-"+k,()=>search(k));
    bind("form-manual",async()=>{await api(prefix+"/gestao/agendamentos","POST",{usuario_id:v("cliente-manual"),barbeiro_id:v("barbeiro-manual"),servico_id:v("servico-manual"),data_hora:v("horario-manual")});$("manual").open=false;$("form-manual").reset();renderScope();clear("cliente-manual");await loadAgenda();await available();say("Agendamento criado.");});
    if(!integrado)return;
    bind("form-config",async()=>{
        const dias=[...$("dias").children].map(row=>{
            const val=k=>row.querySelector('[data-field="'+k+'"]').value;
            return {dia:Number(row.dataset.day),ativo:row.querySelector('[data-field="ativo"]').checked,abertura:parseTime(val("abertura")),fechamento:parseTime(val("fechamento")),pausa_inicio:parseTime(val("pausa_inicio"),true),pausa_fim:parseTime(val("pausa_fim"),true)};
        });
        const result=await api(prefix+"/admin/configuracao","PUT",{dias,whatsapp:v("whatsapp-loja"),nome:v("nome"),intervalo_minutos:Number(v("intervalo")),notificacoes_email:checked("notificacoes")});say(result.mensagem);
    });
    bind("form-bloqueio",async()=>{
        await api(prefix+"/admin/bloqueios","POST",{barbeiro_id:v("barbeiro-bloqueio")||null,inicio:v("inicio")+":00-03:00",fim:v("fim")+":00-03:00",motivo:v("motivo")});
        $("form-bloqueio").reset();await loadBlocks();say("Bloqueio criado.");
    });
    click("novo-pacote",()=>{$("form-pacote").reset();$("pacote-id").value="";});
    bind("form-pacote",async()=>{
        const pid=v("pacote-id");
        await api(prefix+"/admin/pacotes"+(pid?"/"+pid:""),pid?"PUT":"POST",{nome:v("pacote-nome"),quantidade:Number(v("pacote-quantidade")),preco:Number(v("pacote-preco")),validade_dias:v("pacote-validade")?Number(v("pacote-validade")):null,servico_id:v("pacote-servico")||null,ativo:checked("pacote-ativo")});
        $("form-pacote").reset();$("pacote-id").value="";await loadPackages();say("Pacote salvo.");
    });
    async function loadBalances(){
        if(!v("cliente-compra"))throw new Error("Selecione o cliente.");
        const data=await api(prefix+"/admin/clientes/"+v("cliente-compra")+"/pacotes");clear("lista-saldos");
        for(const p of data.pacotes){
            const label=p.recebimento?"Anular recebimento":"Registrar recebimento";
            const actions=Number(p.preco)>0?[btn(label,async()=>{
                if(!confirm(label+" de "+money(p.preco)+"?"))return;
                if(p.recebimento)await api(prefix+"/admin/recebimentos/"+p.recebimento+"/anular","PATCH");
                else await api(prefix+"/admin/recebimentos/pacote/"+p.id,"POST");
                await loadBalances();say("Caixa atualizado.");
            })]:[];
            item("lista-saldos",p.nome,"Saldo "+p.saldo+"/"+p.quantidade+" • "+money(p.preco)+" • "+(p.expira_em?"Válido até "+fmt(p.expira_em):"Sem vencimento")+(p.recebimento?" · Recebido":""),actions);
        }
    }
    $("cliente-compra").addEventListener("change",()=>clear("lista-saldos"));
    click("saldo-cliente",loadBalances);
    bind("form-compra",async()=>{
        const user=v("cliente-compra"),pkg=v("pacote-compra");
        if(!pendingPurchase||pendingPurchase.user!==user||pendingPurchase.pkg!==pkg){
            if(!confirm("Registrar a aquisição manual deste pacote?"))return;
            pendingPurchase={user,pkg,key:crypto.randomUUID()};
        }
        await api(prefix+"/admin/clientes/"+user+"/pacotes","POST",{pacote_id:pkg,chave:pendingPurchase.key,recebido:checked("compra-recebida")});pendingPurchase=null;$("compra-recebida").checked=false;await loadBalances();say("Compra registrada.");
    });
    bind("form-acesso",async()=>{
        await api(prefix+"/admin/acessos/"+v("cliente-acesso"),"PUT",{barbeiro_id:v("barbeiro-acesso"),ativo:true,pode_agendar:checked("pode-agendar"),pode_concluir:checked("pode-concluir")});
        $("form-acesso").reset();clear("cliente-acesso");
        await loadAccess();say("Acesso salvo. No próximo login, a conta abrirá a agenda vinculada.");
    });
});
