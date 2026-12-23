
document.addEventListener("DOMContentLoaded", () => {

    // ----- INICIO - CONFIGURACOES -----

    const API = "";

    const lista = document.getElementById("lista-agendamentos");
    const mensagem = document.getElementById("mensagem-agendamentos");
    const resumo = document.getElementById("proximo-agendamento");
    const avisos = document.getElementById("avisos-cliente");
    const waitlist = document.getElementById("lista-espera-itens");
    const dialog = document.getElementById("dialog-reagendar");
    const formReagendar = document.getElementById("form-reagendar");
    const campoHorario = document.getElementById("novo-horario");
    const avisoReagendar = document.getElementById("reagendar-aviso");
    let reagendarId = null;

    function horarioLocal(data) {
        const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(data));
        const value = type => parts.find(part => part.type === type).value;
        return value("year")+"-"+value("month")+"-"+value("day")+"T"+value("hour")+":"+value("minute");
    }
    function criarLink(rotulo,href,classe="") {
        const link=document.createElement("a");link.href=href;link.className=classe;link.textContent=rotulo;return link;
    }
    function renderResumo(items) {
        resumo.replaceChildren();
        const next=items.filter(a=>a.status==="agendado"&&new Date(a.data_hora)>new Date()).sort((a,b)=>new Date(a.data_hora)-new Date(b.data_hora))[0];
        if(!next) {
            const text=document.createElement("p");text.textContent="Você ainda não tem um próximo horário.";resumo.append(text,criarLink("Agendar atendimento","./agendamento.html","btn-novo-agendamento"));return;
        }
        const service=document.createElement("strong");service.className="area-next-service";service.textContent=next.servico;
        const meta=document.createElement("p");meta.textContent=formatarData(next.data_hora)+" · "+next.barbeiro;
        const cost=document.createElement("span");cost.className="preco-agendamento";cost.textContent=formatarPreco(next.preco);
        const buttons=document.createElement("div");buttons.className="area-next-actions";
        buttons.append(criarLink("Novo agendamento","./agendamento.html","btn-novo-agendamento"));
        resumo.append(service,meta,cost,buttons);
    }
    async function carregarAvisos() {
        try {
            const response=await fetch("/api/v11/me/avisos",{credentials:"include",cache:"no-store"});
            if(!response.ok)throw Error();
            const data=await response.json(),rows=data.avisos||[];
            avisos.replaceChildren();
            if(!rows.length){const p=document.createElement("p");p.textContent="Suas atualizações de agendamento aparecerão aqui.";avisos.append(p);return;}
            for(const item of rows.slice(0,8)) {
                const card=document.createElement("article");card.className="area-notice";
                const title=document.createElement("strong");title.textContent=item.status==="falta"?"Não compareceu":item.status==="cancelado"?"Agendamento cancelado":item.status==="concluido"?"Atendimento concluído":"Agendamento confirmado";
                const detail=document.createElement("p");detail.textContent=item.servico+" · "+formatarData(item.data_hora)+" · "+item.barbeiro;
                card.append(title,detail);
                if(item.status==="agendado")card.append(criarLink("Ver horário","#lista-agendamentos"));
                avisos.append(card);
            }
        } catch {avisos.replaceChildren(Object.assign(document.createElement("p"),{textContent:"Não foi possível carregar as atualizações agora."}));}
    }
    async function carregarListaEspera() {
        if(!waitlist)return;
        try {
            const response=await fetch("/api/v11/me/lista-espera",{credentials:"include",cache:"no-store"});
            const data=await response.json();
            if(!response.ok)throw Error(data.mensagem||"Não foi possível carregar a lista de espera.");
            const rows=data.lista||[];waitlist.replaceChildren();
            if(!rows.length){waitlist.append(Object.assign(document.createElement("p"),{textContent:"Você não está aguardando nenhum horário."}));return;}
            const labels={aguardando:"Aguardando uma vaga",avisado:"Uma vaga está disponível",reservado:"Agendamento confirmado"};
            for(const item of rows){
                const card=document.createElement("article");card.className="area-wait-card";
                const title=document.createElement("strong");title.textContent=item.servico;
                const pref=item.barbeiro||"qualquer barbeiro";
                const date=new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"full"}).format(new Date(item.data_desejada+"T12:00:00-03:00"));
                const detail=document.createElement("p");detail.textContent=date+" · "+pref;
                const status=document.createElement("p");status.textContent=item.status==="reservado"&&item.agendamento_status==="cancelado"?"Agendamento cancelado":labels[item.status]||"Solicitação encerrada";
                card.append(title,detail,status);
                if(item.status==="avisado"){
                    const expiry=item.oferta_expira_em?new Date(item.oferta_expira_em):null;
                    const time=item.vaga_data_hora?formatarData(item.vaga_data_hora):"";
                    const note=document.createElement("p");note.textContent="Horário liberado"+(time?" para "+time:"")+". Confirme até "+(expiry?formatarData(expiry.toISOString()):"o prazo indicado na notificação")+".";
                    const actions=document.createElement("div");actions.className="area-wait-actions";
                    const confirm=document.createElement("button");confirm.type="button";confirm.textContent="Confirmar este horário";
                    confirm.addEventListener("click",async()=>{
                        confirm.disabled=true;confirm.textContent="Confirmando...";
                        try{const r=await fetch("/api/v11/me/lista-espera/"+encodeURIComponent(item.id)+"/confirmar",{method:"POST",credentials:"include"});const d=await r.json();if(!r.ok)throw Error(d.mensagem||"A vaga não está mais disponível.");alert(d.mensagem);await carregarAgendamentos();}
                        catch(error){alert(error.message);confirm.disabled=false;confirm.textContent="Confirmar este horário";}
                    });
                    actions.append(confirm,criarWaitlistCancel(item.id));card.append(note,actions);
                } else if(item.status==="aguardando") {
                    const actions=document.createElement("div");actions.className="area-wait-actions";actions.append(criarWaitlistCancel(item.id));card.append(actions);
                } else if(item.agendamento_reservado) {
                    card.append(criarLink("Ver meu agendamento","#lista-agendamentos"));
                }
                waitlist.append(card);
            }
        } catch(error) {waitlist.replaceChildren(Object.assign(document.createElement("p"),{textContent:error.message||"Não foi possível carregar a lista de espera agora."}));}
    }
    function criarWaitlistCancel(id) {
        const button=document.createElement("button");button.type="button";button.textContent="Sair da lista";
        button.addEventListener("click",async()=>{
            if(!confirm("Quer sair desta lista de espera?"))return;
            button.disabled=true;
            try{const response=await fetch("/api/v11/me/lista-espera/"+encodeURIComponent(id),{method:"DELETE",credentials:"include"});const data=await response.json();if(!response.ok)throw Error(data.mensagem||"Não foi possível sair da lista.");await carregarListaEspera();}
            catch(error){alert(error.message);button.disabled=false;}
        });
        return button;
    }
    document.getElementById("fechar-reagendar")?.addEventListener("click",()=>dialog.close());
    formReagendar?.addEventListener("submit",async evento=>{
        evento.preventDefault();
        if(!reagendarId||!campoHorario.value)return;
        const submit=formReagendar.querySelector('[type="submit"]');submit.disabled=true;avisoReagendar.textContent="Verificando disponibilidade...";
        try {
            const response=await fetch("/api/agendamentos/"+encodeURIComponent(reagendarId)+"/reagendar",{method:"PATCH",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({data_hora:campoHorario.value+":00-03:00"})});
            const data=await response.json();
            if(!response.ok)throw Error(data.mensagem||"Não foi possível reagendar.");
            dialog.close();alert(data.mensagem||"Horário atualizado.");await carregarAgendamentos();await carregarAvisos();
        } catch(error) {avisoReagendar.textContent=error.message;}
        finally {submit.disabled=false;}
    });

    // ----- FIM - CONFIGURACOES -----


    // ----- INICIO - EXIBIR MENSAGEM -----

    function mostrarMensagem(texto, tipo = "danger") {

        mensagem.textContent = texto;
        mensagem.className = `alert alert-${tipo}`;

    }

    // ----- FIM - EXIBIR MENSAGEM -----


    // ----- INICIO - LIMPAR MENSAGEM -----

    function limparMensagem() {

        mensagem.textContent = "";
        mensagem.className = "d-none";

    }

    // ----- FIM - LIMPAR MENSAGEM -----


    // ----- INICIO - FORMATAR DATA -----

    function formatarData(dataHora) {

        return new Intl.DateTimeFormat("pt-BR", {
            timeZone: "America/Sao_Paulo",
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false
        }).format(new Date(dataHora));

    }

    // ----- FIM - FORMATAR DATA -----


    // ----- INICIO - FORMATAR PRECO -----

    function formatarPreco(valor) {

        return Number(valor).toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL"
        });

    }

    // ----- FIM - FORMATAR PRECO -----


    // ----- INICIO - CRIAR CARD DE AGENDAMENTO -----

    function criarCard(agendamento) {

        const card = document.createElement("div");
        card.className = "card-agendamento";


        // ----- INICIO - SERVICO -----

        const titulo = document.createElement("h3");
        titulo.textContent = agendamento.servico;

        // ----- FIM - SERVICO -----


        // ----- INICIO - BARBEIRO -----

        const barbeiro = document.createElement("p");
        barbeiro.className = "detalhe-agendamento";
        barbeiro.textContent =
            `Barbeiro: ${agendamento.barbeiro}`;

        // ----- FIM - BARBEIRO -----


        // ----- INICIO - DATA E HORARIO -----

        const data = document.createElement("p");
        data.className = "detalhe-agendamento";
        data.textContent =
            `Data e horário: ${formatarData(agendamento.data_hora)}`;

        // ----- FIM - DATA E HORARIO -----



        // ----- INICIO - DURACAO -----

        const duracao = document.createElement("p");
        duracao.className = "detalhe-agendamento";
        duracao.textContent =
            `Duração: ${agendamento.duracao_minutos} minutos`;

        // ----- FIM - DURACAO -----


        // ----- INICIO - STATUS -----

        const status = document.createElement("span");
        status.className = "status-agendamento";

        const statusAtual = String(
            agendamento.status || ""
        ).toLowerCase();

        if (statusAtual === "agendado") {

            status.classList.add("status-agendado");

        } else if (statusAtual === "cancelado") {

            status.classList.add("status-cancelado");

        } else {

            status.classList.add("status-outro");

        }

     
        // ----- INICIO - EXIBIR STATUS FORMATADO -----

        const nomesStatus = {
            agendado: "Agendado",
            cancelado: "Cancelado", falta: "Não compareceu",
            concluido: "Concluído",
            "concluído": "Concluído"
        };

        status.textContent =
            nomesStatus[statusAtual] ||
            agendamento.status ||
            "Não informado";

        // ----- FIM - EXIBIR STATUS FORMATADO -----

        // ----- FIM - STATUS -----


        // ----- INICIO - PRECO -----

        const preco = document.createElement("p");
        preco.className = "preco-agendamento mt-3 mb-0";
        preco.textContent = agendamento.pacote ? "1 crédito utilizado · "+agendamento.pacote : formatarPreco(agendamento.preco);

        // ----- FIM - PRECO -----


        // ----- INICIO - MONTAR CARD -----

        card.appendChild(titulo);
        card.appendChild(barbeiro);
        card.appendChild(data);
        card.appendChild(duracao);
        card.appendChild(status);
        card.appendChild(preco);

        // ----- FIM - MONTAR CARD -----


        // ----- INICIO - BOTAO REAGENDAR -----
        const dataReagendamento = new Date(agendamento.data_hora);
        if(statusAtual==="agendado"&&dataReagendamento>new Date()) {
            const botaoReagendar=document.createElement("button");
            botaoReagendar.type="button";botaoReagendar.className="btn btn-outline-dark mt-3 me-2";botaoReagendar.textContent="Reagendar";
            botaoReagendar.addEventListener("click",()=>{
                reagendarId=agendamento.id;campoHorario.value=horarioLocal(agendamento.data_hora);
                campoHorario.min=horarioLocal(new Date(Date.now()+60000));avisoReagendar.textContent="";
                if(typeof dialog.showModal==="function")dialog.showModal();else dialog.setAttribute("open","");
            });
            card.appendChild(botaoReagendar);
        }
        // ----- FIM - BOTAO REAGENDAR -----

        // ----- INICIO - BOTAO CANCELAR AGENDAMENTO -----

        const dataAgendamento = new Date(
            agendamento.data_hora
        );

        if (
            statusAtual === "agendado" &&
            dataAgendamento > new Date()
        ) {

            const botaoCancelar = document.createElement("button");

            botaoCancelar.type = "button";
            botaoCancelar.className =
                "btn btn-outline-danger mt-3";

            botaoCancelar.textContent =
                "Cancelar Agendamento";


            // ----- INICIO - EVENTO CANCELAR -----

            botaoCancelar.addEventListener("click", async () => {

                const confirmar = confirm(
                    "Tem certeza que deseja cancelar este agendamento?"
                );

                if (!confirmar) {
                    return;
                }

                botaoCancelar.disabled = true;
                botaoCancelar.textContent = "Cancelando...";

                try {

                    // ----- INICIO - REQUISICAO DE CANCELAMENTO -----

                    const resposta = await fetch(
                        `${API}/api/agendamentos/${agendamento.id}/cancelar`,
                        {
                            method: "PATCH",
                            credentials: "include"
                        }
                    );

                    // ----- FIM - REQUISICAO DE CANCELAMENTO -----


                    // ----- INICIO - VERIFICAR TIPO DA RESPOSTA -----

                    const tipoResposta =
                        resposta.headers.get("content-type") || "";

                    if (!tipoResposta.includes("application/json")) {

                        throw new Error(
                           `A API retornou uma resposta inválida (HTTP ${resposta.status}). Verifique a rota de cancelamento no backend.`
                        );

                    }

                    // ----- FIM - VERIFICAR TIPO DA RESPOSTA -----


                    // ----- INICIO - LER RESPOSTA JSON -----

                    const dados = await resposta.json();

                    // ----- FIM - LER RESPOSTA JSON -----


                    // ----- INICIO - VERIFICAR ERRO -----

                    if (!resposta.ok) {

                        throw new Error(
                            dados.mensagem ||
                            "	Não foi possível cancelar o agendamento."
                        );

                    }

                    // ----- FIM - VERIFICAR ERRO -----


                    // ----- INICIO - CANCELAMENTO CONCLUIDO -----

                    alert(
                        dados.mensagem ||
                        "Agendamento cancelado com sucesso!"
                    );

                    await carregarAgendamentos();

                    // ----- FIM - CANCELAMENTO CONCLUIDO -----

                } catch (erro) {

                    // ----- INICIO - TRATAR ERRO CANCELAMENTO -----

                    console.error(
                        "Erro ao cancelar agendamento:",
                        erro
                    );

                    alert(erro.message);

                    botaoCancelar.disabled = false;
                    botaoCancelar.textContent =
                        "Cancelar Agendamento";

                    // ----- FIM - TRATAR ERRO CANCELAMENTO -----

                }

            });

            // ----- FIM - EVENTO CANCELAR -----


            // ----- INICIO - ADICIONAR BOTAO AO CARD -----

            card.appendChild(botaoCancelar);

            // ----- FIM - ADICIONAR BOTAO AO CARD -----

        }

        // ----- FIM - BOTAO CANCELAR AGENDAMENTO -----


        return card;

    }

    // ----- FIM - CRIAR CARD DE AGENDAMENTO -----


    // ----- INICIO - BUSCAR AGENDAMENTOS -----

    async function carregarAgendamentos() {

        try {

            limparMensagem();

            // ----- INICIO - REQUISICAO API -----

            const resposta = await fetch(
                `${API}/api/meus-agendamentos`,
                {
                    credentials: "include"
                }
            );

            // ----- FIM - REQUISICAO API -----


            // ----- INICIO - VERIFICAR LOGIN -----

            if (resposta.status === 401) {

                lista.innerHTML = "";

                mostrarMensagem(
                    "Você precisa fazer login para visualizar seus agendamentos."
                );

                return;

            }

            // ----- FIM - VERIFICAR LOGIN -----


            // ----- INICIO - VERIFICAR RESPOSTA -----

            if (!resposta.ok) {

                throw new Error(
                    "Não foi possível consultar seus agendamentos."
                );

            }

            const dados = await resposta.json();

            const agendamentos = dados.agendamentos || [];
            renderResumo(agendamentos);
            void carregarAvisos();
            void carregarListaEspera();

            lista.innerHTML = "";

            // ----- FIM - VERIFICAR RESPOSTA -----


            // ----- INICIO - VERIFICAR LISTA VAZIA -----

            if (agendamentos.length === 0) {

                const vazio = document.createElement("div");

                vazio.className = "mensagem-vazia";

                vazio.textContent =
                    "Você ainda não possui agendamentos.";

                lista.appendChild(vazio);

                return;

            }

            // ----- FIM - VERIFICAR LISTA VAZIA -----


            // ----- INICIO - EXIBIR AGENDAMENTOS -----

            agendamentos.forEach(agendamento => {

                const card = criarCard(agendamento);

                lista.appendChild(card);

            });

            // ----- FIM - EXIBIR AGENDAMENTOS -----

        } catch (erro) {

            // ----- INICIO - TRATAR ERRO -----

            lista.innerHTML = "";

            mostrarMensagem(erro.message);

            console.error(
                "Erro ao carregar agendamentos:",
                erro
            );

            // ----- FIM - TRATAR ERRO -----

        }

    }

    // ----- FIM - BUSCAR AGENDAMENTOS -----


    // ----- INICIO - INICIALIZAR PAGINA -----

    carregarAgendamentos();

    // ----- FIM - INICIALIZAR PAGINA -----

});

