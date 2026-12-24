
document.addEventListener("DOMContentLoaded", async () => {

    // INICIO - CONFIGURACOES

    const API = "";

    const aviso = document.getElementById("admin-aviso");
    const area = document.getElementById("admin-area");
    const nomeAdmin = document.getElementById("nome-admin");
    const botaoSair = document.getElementById("admin-sair");

    // INICIO - ELEMENTOS DOS BARBEIROS

    const tabelaBarbeiros = document.getElementById("tabela-barbeiros");
    const avisoBarbeiros = document.getElementById("aviso-barbeiros");
    const botaoNovoBarbeiro = document.getElementById("btn-novo-barbeiro");
    const formularioBarbeiro = document.getElementById("form-barbeiro");
    const tituloModalBarbeiro = document.getElementById("titulo-modal-barbeiro");

    
    // ----- INICIO - CAMPOS DO BARBEIRO -----

    const campoBarbeiroId = document.getElementById("barbeiro-id");
    const campoBarbeiroNome = document.getElementById("barbeiro-nome");
    const campoBarbeiroWhatsapp = document.getElementById("barbeiro-whatsapp");
    const campoBarbeiroEspecialidade = document.getElementById("barbeiro-especialidade");

    // ----- INICIO - FOTO DO BARBEIRO -----

    const campoBarbeiroFoto = document.getElementById("barbeiro-foto");

    const previewFotoBarbeiro = document.getElementById(
        "barbeiro-foto-preview"
    );

    const containerPreviewFoto = document.getElementById(
        "barbeiro-foto-preview-container"
    );

    // ----- FIM - FOTO DO BARBEIRO -----

    // ----- FIM - CAMPOS DO BARBEIRO -----


    const erroFormularioBarbeiro = document.getElementById("erro-form-barbeiro");
    const botaoSalvarBarbeiro = document.getElementById("btn-salvar-barbeiro");
    const elementoModalBarbeiro = document.getElementById("modal-barbeiro");

    const modalBarbeiro = elementoModalBarbeiro
        ? bootstrap.Modal.getOrCreateInstance(elementoModalBarbeiro)
        : null;

    // FIM - ELEMENTOS DOS BARBEIROS

    // INICIO - ELEMENTOS DOS SERVICOS

    const tabelaServicos = document.getElementById("tabela-servicos");
    const avisoServicos = document.getElementById("aviso-servicos");
    const botaoNovoServico = document.getElementById("btn-novo-servico");
    const formularioServico = document.getElementById("form-servico");
    const tituloModalServico = document.getElementById("titulo-modal-servico");

    const campoServicoId = document.getElementById("servico-id");
    const campoServicoNome = document.getElementById("servico-nome");
    const campoServicoDescricao = document.getElementById("servico-descricao");
    const campoServicoPreco = document.getElementById("servico-preco");
    const campoServicoDuracao = document.getElementById("servico-duracao");

    const erroFormularioServico = document.getElementById("erro-form-servico");
    const botaoSalvarServico = document.getElementById("btn-salvar-servico");
    const elementoModalServico = document.getElementById("modal-servico");

    const modalServico = elementoModalServico
        ? bootstrap.Modal.getOrCreateInstance(elementoModalServico)
        : null;

    // FIM - ELEMENTOS DOS SERVICOS

    // INICIO - ELEMENTOS DAS MENSAGENS

    const tabelaMensagens = document.getElementById("tabela-mensagens");
    const filtroMensagens = document.getElementById("filtro-mensagens");
    const avisoMensagens = document.getElementById("aviso-mensagens");

    let mensagensAtuais = [];


    // ----- INICIO - MODAL RESPONDER MENSAGEM -----

    const elementoModalResposta = document.createElement("div");

    elementoModalResposta.className = "modal fade";
    elementoModalResposta.id = "modal-responder-mensagem";
    elementoModalResposta.tabIndex = -1;

    elementoModalResposta.innerHTML = `
        <div class="modal-dialog modal-lg modal-dialog-centered">
            <div class="modal-content">

                <div class="modal-header">
                    <h5 class="modal-title">Responder Mensagem</h5>
                    <button type="button"
                            class="btn-close"
                            data-bs-dismiss="modal"
                            aria-label="Fechar"></button>
                </div>

                <form id="form-responder-mensagem">
                    <div class="modal-body">

                        <input type="hidden" id="resposta-mensagem-id">

                        <div class="mb-3">
                            <label class="form-label">Cliente</label>
                            <p id="resposta-cliente" class="form-control-plaintext"></p>
                        </div>

                        <div class="mb-3">
                            <label class="form-label">E-mail</label>
                            <p id="resposta-email" class="form-control-plaintext"></p>
                        </div>

                        <div class="mb-3">
                            <label class="form-label">Mensagem recebida</label>
                            <p id="resposta-original"
                               class="border rounded p-3 text-break"></p>
                        </div>

                        <div class="mb-3">
                            <label for="resposta-texto" class="form-label">
                                Sua resposta
                            </label>

                            <textarea id="resposta-texto"
                                      class="form-control"
                                      rows="5"
                                      maxlength="3000"
                                      required></textarea>
                        </div>

                        <div id="erro-resposta"
                             class="alert alert-danger d-none"></div>

                    </div>

                    <div class="modal-footer">
                        <button type="button"
                                class="btn btn-secondary"
                                data-bs-dismiss="modal">
                            Fechar
                        </button>

                        <button type="submit"
                                id="btn-enviar-resposta"
                                class="btn btn-success">
                            Enviar Resposta
                        </button>
                    </div>
                </form>

            </div>
        </div>
    `;

    document.body.appendChild(elementoModalResposta);

    const modalResposta = bootstrap.Modal.getOrCreateInstance(
        elementoModalResposta
    );

    function abrirResponderMensagem(mensagem) {

        document.getElementById("resposta-mensagem-id").value = mensagem.id;
        document.getElementById("resposta-cliente").textContent = mensagem.nome;
        document.getElementById("resposta-email").textContent = mensagem.email;
        document.getElementById("resposta-original").textContent = mensagem.mensagem;

        const campoResposta = document.getElementById("resposta-texto");
        const botaoEnviar = document.getElementById("btn-enviar-resposta");

        campoResposta.value = mensagem.resposta_admin || "";
        campoResposta.readOnly = Boolean(mensagem.resposta_admin);

        botaoEnviar.classList.toggle(
            "d-none",
            Boolean(mensagem.resposta_admin)
        );

        document.getElementById("erro-resposta").classList.add("d-none");

        modalResposta.show();
    }

    document.getElementById("form-responder-mensagem")
        .addEventListener("submit", async function (evento) {

            evento.preventDefault();

            const id = document.getElementById("resposta-mensagem-id").value;
            const resposta = document.getElementById("resposta-texto").value.trim();

            const botao = document.getElementById("btn-enviar-resposta");
            const erroResposta = document.getElementById("erro-resposta");

            if (!resposta) return;

            botao.disabled = true;
            botao.textContent = "Enviando...";
            erroResposta.classList.add("d-none");

            try {

                const resultado = await requisitar(
                    `/api/admin/mensagens/${id}/responder`,
                    {
                        method: "POST",
                        body: JSON.stringify({ resposta })
                    }
                );

                modalResposta.hide();

                mostrarAviso(avisoMensagens, resultado.mensagem);

                try {
                    await carregarMensagens();
                } catch (erroAtualizacao) {
                    mostrarAviso(
                        avisoMensagens,
                        "Resposta registrada, mas não foi possível atualizar a lista.",
                        "warning"
                    );
                }

            } catch (erro) {

                erroResposta.textContent = erro.message;
                erroResposta.classList.remove("d-none");

            } finally {

                botao.disabled = false;
                botao.textContent = "Enviar Resposta";

            }
        });

    // ----- FIM - MODAL RESPONDER MENSAGEM -----


    // FIM - ELEMENTOS DAS MENSAGENS

    // FIM - CONFIGURACOES


    // INICIO - REQUISICOES PARA API

    async function requisitar(caminho, opcoes = {}) {

        const resposta = await fetch(`${API}${caminho}`, {
            ...opcoes,
            credentials: "include",

          
            // ----- INICIO - CONFIGURAR CABECALHOS DA REQUISICAO -----

            headers: {
                ...(opcoes.body && !(opcoes.body instanceof FormData)
                    ? { "Content-Type": "application/json" }
                    : {}),
                ...(opcoes.headers || {})
            }

            // ----- FIM - CONFIGURAR CABECALHOS DA REQUISICAO -----

        });

        const tipo = resposta.headers.get("content-type") || "";

        if (!tipo.includes("application/json")) {
            throw new Error(
                `Resposta inesperada do servidor (HTTP ${resposta.status}).`
            );
        }

        const dados = await resposta.json();

        if (!resposta.ok) {
            throw new Error(
                dados.mensagem || "Erro ao consultar o servidor."
            );
        }

        return dados;
    }

    // FIM - REQUISICOES PARA API


    // INICIO - NAVEGACAO DO PAINEL

    document.querySelectorAll("#menu-admin [data-secao]")
        .forEach(link => {

            link.addEventListener("click", evento => {

                evento.preventDefault();

                const secao = link.dataset.secao;

                document.querySelectorAll(".painel-secao")
                    .forEach(elemento => {
                        elemento.classList.remove("ativa");
                    });

                document.getElementById(secao)?.classList.add("ativa");

                document.querySelectorAll("#menu-admin [data-secao]")
                    .forEach(item => {
                        item.classList.remove("active");
                    });

                link.classList.add("active");
                if (["dashboard","agendamentos"].includes(secao)) carregarAgendamentos().catch(()=>exibirErroTabela("tabela-agendamentos",7));
            });
        });

    // ----- INICIO - SUBMENUS RESPONSIVOS DO PAINEL -----
    document.querySelectorAll("#menu-admin .menu-expandir").forEach(botao => {
        botao.addEventListener("click", () => {
            const submenu = document.getElementById(botao.getAttribute("aria-controls"));
            if (!submenu) return;
            const aberto = botao.getAttribute("aria-expanded") === "true";
            botao.setAttribute("aria-expanded", String(!aberto));
            submenu.hidden = aberto;
        });
    });
    document.querySelectorAll("#menu-admin .menu-sub [data-secao]").forEach(link => {
        link.addEventListener("click", () => {
            const grupo = link.closest(".menu-sub");
            const controle = document.querySelector('#menu-admin .menu-expandir[aria-controls="' + grupo.id + '"]');
            controle?.setAttribute("aria-expanded", "true");
            grupo.hidden = false;
        });
    });
    // ----- FIM - SUBMENUS RESPONSIVOS DO PAINEL -----

    // FIM - NAVEGACAO DO PAINEL


    // INICIO - FUNCOES AUXILIARES

    function formatarData(data) {

        if (!data) return "-";

        const valor = new Date(data);

        if (Number.isNaN(valor.getTime())) return "-";

        return new Intl.DateTimeFormat("pt-BR", {
            timeZone: "America/Sao_Paulo",
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false
        }).format(valor);
    }

    function formatarPreco(preco) {

        if (
            preco === null ||
            preco === undefined ||
            preco === ""
        ) {
            return "-";
        }

        const valor = Number(preco);

        if (!Number.isFinite(valor)) return "-";

        return new Intl.NumberFormat("pt-BR", {
            style: "currency",
            currency: "BRL"
        }).format(valor);
    }

    function criarCelula(valor) {

        const celula = document.createElement("td");
        celula.textContent = valor ?? "-";

        return celula;
    }

    function criarStatusAtivo(ativo) {

        const celula = document.createElement("td");
        const etiqueta = document.createElement("span");

        etiqueta.className = ativo
            ? "badge bg-success"
            : "badge bg-secondary";

        etiqueta.textContent = ativo
            ? "Ativo"
            : "Inativo";

        celula.appendChild(etiqueta);

        return celula;
    }

    function mostrarAviso(elemento, mensagem, tipo = "success") {

        if (!elemento) return;

        elemento.textContent = mensagem;
        elemento.className = `alert alert-${tipo} mt-3`;
    }

    function limparAviso(elemento) {

        if (!elemento) return;

        elemento.textContent = "";
        elemento.className = "d-none";
    }

    function mostrarErroFormulario(elemento, mensagem) {

        if (!elemento) return;

        elemento.textContent = mensagem;
        elemento.classList.remove("d-none");
    }

    function limparErroFormulario(elemento) {

        if (!elemento) return;

        elemento.textContent = "";
        elemento.classList.add("d-none");
    }

    function preencherTabela(id, registros, colunas) {

        const tabela = document.getElementById(id);

        if (!tabela) return;

        tabela.replaceChildren();

        if (!Array.isArray(registros) || registros.length === 0) {

            const linha = document.createElement("tr");
            const celula = criarCelula("Nenhum registro encontrado.");

            celula.colSpan = colunas.length;
            celula.className = "text-center";

            linha.appendChild(celula);
            tabela.appendChild(linha);

            return;
        }

        registros.forEach(registro => {

            const linha = document.createElement("tr");

            colunas.forEach(coluna => {
                linha.appendChild(
                    criarCelula(registro[coluna])
                );
            });

            tabela.appendChild(linha);
        });
    }

    function exibirErroTabela(id, quantidadeColunas) {

        const tabela = document.getElementById(id);

        if (!tabela) return;

        tabela.replaceChildren();

        const linha = document.createElement("tr");
        const celula = criarCelula("Não foi possível carregar os dados.");

        celula.colSpan = quantidadeColunas;
        celula.className = "text-center text-danger";

        linha.appendChild(celula);
        tabela.appendChild(linha);
    }

    // FIM - FUNCOES AUXILIARES


    // INICIO - AGENDAMENTOS

    function criarStatusAgendamento(status) {

        const celula = document.createElement("td");
        const etiqueta = document.createElement("span");
        const valor = String(status || "").toLowerCase();

        etiqueta.classList.add("badge");

        if (valor === "agendado") {

            etiqueta.classList.add("bg-success");
            etiqueta.textContent = "Agendado";

        } else if (valor === "falta") {
            etiqueta.className="badge bg-dark";
            etiqueta.textContent="Falta";
        } else if (valor === "cancelado") {

            etiqueta.classList.add("bg-secondary");
            etiqueta.textContent = "Cancelado";

        } else if (
            valor === "concluido" ||
            valor === "concluído"
        ) {

            etiqueta.classList.add("bg-primary");
            etiqueta.textContent = "Concluído";

        } else {

            etiqueta.classList.add("bg-warning", "text-dark");
            etiqueta.textContent = status || "Desconhecido";
        }

        celula.appendChild(etiqueta);

        return celula;
    }

    function podeCancelar(agendamento) {

        const data = new Date(agendamento.data_hora);

        return (
            agendamento.status === "agendado" &&
            !Number.isNaN(data.getTime()) &&
            data.getTime() > Date.now()
        );
    }

    async function cancelarAgendamento(id, botao) {

        const confirmado = window.confirm(
            `Deseja realmente cancelar o agendamento nº ${id}?`
        );

        if (!confirmado) return;

        botao.disabled = true;
        botao.textContent = "Cancelando...";

        try {

            await requisitar(
                `/api/admin/agendamentos/${id}/cancelar`,
                {
                    method: "PATCH"
                }
            );

            alert("Agendamento cancelado com sucesso!");

            await carregarAgendamentos();

        } catch (erro) {

            alert(erro.message);

            botao.disabled = false;
            botao.textContent = "Cancelar";
        }
    }

    function preencherAgendamentos(registros) {

        const tabela = document.getElementById("tabela-agendamentos");

        if (!tabela) return;

        tabela.replaceChildren();

        if (!Array.isArray(registros) || registros.length === 0) {

            const linha = document.createElement("tr");
            const celula = criarCelula("Nenhum agendamento encontrado.");

            celula.colSpan = 7;
            celula.className = "text-center";

            linha.appendChild(celula);
            tabela.appendChild(linha);

            return;
        }

        registros.forEach(agendamento => {

            const linha = document.createElement("tr");

            linha.appendChild(criarCelula(agendamento.id));
            linha.appendChild(criarCelula(agendamento.cliente));
            linha.appendChild(criarCelula(agendamento.barbeiro));
            linha.appendChild(criarCelula(agendamento.servico));

            linha.appendChild(
                criarCelula(
                    formatarData(agendamento.data_hora)
                )
            );

            linha.appendChild(
                criarStatusAgendamento(agendamento.status)
            );

            const celulaAcoes = document.createElement("td");

            if (podeCancelar(agendamento)) {

                const botao = document.createElement("button");

                botao.type = "button";
                botao.className = "btn btn-sm btn-outline-danger";
                botao.textContent = "Cancelar";

                botao.addEventListener("click", () => {
                    cancelarAgendamento(agendamento.id, botao);
                });

                celulaAcoes.appendChild(botao);

            } else {

                celulaAcoes.textContent = "-";
            }

            linha.appendChild(celulaAcoes);
            tabela.appendChild(linha);
        });
    }

    async function carregarAgendamentos() {

        const dados = await requisitar("/api/admin/agendamentos");
        const registros = dados.agendamentos || [];

        preencherAgendamentos(registros);
        atualizarDashboardAgendamentos(registros);

        const contador = document.getElementById("total-agendamentos");

        if (contador) {
            contador.textContent = registros.length;
        }
    }


// INICIO - INDICADORES DE AGENDAMENTOS

function atualizarDashboardAgendamentos(registros) {
    const agora = new Date();

    function dataLocal(data) {
        const partes = new Intl.DateTimeFormat("en-US", {
            timeZone: "America/Sao_Paulo",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).formatToParts(data);

        const valores = Object.fromEntries(
            partes.map(parte => [parte.type, parte.value])
        );

        return `${valores.year}-${valores.month}-${valores.day}`;
    }

    const hoje = dataLocal(agora);

    const agendamentosValidos = registros.filter(agendamento => {
        const data = new Date(agendamento.data_hora);

        return (
            agendamento.status === "agendado" &&
            !Number.isNaN(data.getTime())
        );
    });

    const agendamentosHoje = agendamentosValidos.filter(
        agendamento => dataLocal(new Date(agendamento.data_hora)) === hoje
    );

    const proximos = agendamentosValidos
        .filter(agendamento => {
            return new Date(agendamento.data_hora) > agora;
        })
        .sort((a, b) => {
            return new Date(a.data_hora) - new Date(b.data_hora);
        });

    const contadorHoje = document.getElementById("agendamentos-hoje");
    const contadorProximos = document.getElementById("proximos-agendamentos");
    const tabela = document.getElementById("tabela-proximos-agendamentos");

    if (contadorHoje) {
        contadorHoje.textContent = agendamentosHoje.length;
    }

    if (contadorProximos) {
        contadorProximos.textContent = proximos.length;
    }

    if (!tabela) return;

    tabela.replaceChildren();

    if (proximos.length === 0) {
        const linha = document.createElement("tr");
        const celula = criarCelula("Nenhum atendimento futuro encontrado.");

        celula.colSpan = 4;
        celula.className = "text-center";

        linha.appendChild(celula);
        tabela.appendChild(linha);
        return;
    }

    proximos.slice(0, 5).forEach(agendamento => {
        const linha = document.createElement("tr");

        linha.appendChild(criarCelula(agendamento.cliente));
        linha.appendChild(criarCelula(agendamento.barbeiro));
        linha.appendChild(criarCelula(agendamento.servico));
        linha.appendChild(criarCelula(formatarData(agendamento.data_hora)));

        tabela.appendChild(linha);
    });
}

// FIM - INDICADORES DE AGENDAMENTOS


    // FIM - AGENDAMENTOS







    // INICIO - BARBEIROS

    // ----- INICIO - PREVIA DA FOTO DO BARBEIRO -----

    campoBarbeiroFoto?.addEventListener("change", () => {

        const arquivo = campoBarbeiroFoto.files[0];

        // ----- INICIO - LIMPAR PREVIA -----

        previewFotoBarbeiro.removeAttribute("src");
        containerPreviewFoto.classList.add("d-none");

        limparErroFormulario(erroFormularioBarbeiro);

        if (!arquivo) return;

        // ----- FIM - LIMPAR PREVIA -----


        // ----- INICIO - VALIDAR FOTO -----

        const tiposPermitidos = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        const tamanhoMaximo = 2 * 1024 * 1024;

        if (!tiposPermitidos.includes(arquivo.type)) {

            mostrarErroFormulario(
                erroFormularioBarbeiro,
                "Selecione uma imagem JPG, PNG ou WEBP."
            );

            campoBarbeiroFoto.value = "";
            return;
        }

        if (arquivo.size > tamanhoMaximo) {

            mostrarErroFormulario(
                erroFormularioBarbeiro,
                "A foto deve ter no máximo 2 MB."
            );

            campoBarbeiroFoto.value = "";
            return;
        }

        // ----- FIM - VALIDAR FOTO -----


        // ----- INICIO - EXIBIR FOTO -----

        const leitor = new FileReader();

        leitor.onload = () => {

            previewFotoBarbeiro.src = leitor.result;

            containerPreviewFoto.classList.remove("d-none");

        };

        leitor.readAsDataURL(arquivo);

        // ----- FIM - EXIBIR FOTO -----

    });

    // ----- FIM - PREVIA DA FOTO DO BARBEIRO -----

    // ----- INICIO - LIMPAR FORMULARIO BARBEIRO -----

    // ----- INICIO - IDENTIDADE DO PROFISSIONAL -----
    const proprietario = document.getElementById("sou-proprietario");
    const outro = document.getElementById("outro-profissional");
    const dica = document.getElementById("dica-proprietario");
    const existentes = document.getElementById("perfil-existente");
    let contaAdmin, equipe = [], emEdicao = null, rascunho;

    function apresentarVinculo() {
        const meu = equipe.find(b => b.meu_perfil);
        const atual = emEdicao?.meu_perfil;
        const indisponivel = !atual && (meu || emEdicao?.outra_conta || emEdicao?.ativo === false);
        proprietario.disabled = !!indisponivel;
        document.getElementById("escolha-existente").hidden =
            !!emEdicao || !proprietario.checked || existentes.options.length < 2;
        if (!atual && meu) dica.textContent = "Sua agenda já está vinculada a " + meu.nome + ".";
        else if (emEdicao?.outra_conta) dica.textContent = "Este profissional já tem outra conta vinculada.";
        else if (!atual && emEdicao?.ativo === false) dica.textContent = "Ative o profissional para vincular sua conta.";
        else if (proprietario.checked) dica.textContent = "Você usará seu login de administrador para acessar a própria agenda.";
        else if (atual) dica.textContent = "Ao salvar, você desvincula a agenda e mantém o histórico e a administração.";
        else dica.textContent = "";
    }

    function prepararVinculo(barbeiro = null) {
        emEdicao = barbeiro;
        rascunho = null;
        outro.checked = !barbeiro?.meu_perfil;
        proprietario.checked = !!barbeiro?.meu_perfil;
        existentes.replaceChildren(new Option("Criar novo perfil", ""));
        for (const b of equipe) {
            if (b.ativo && !b.outra_conta && !b.meu_perfil) existentes.add(new Option(b.nome, b.id));
        }
        apresentarVinculo();
        formularioBarbeiro.querySelector(".modal-body").scrollTop = 0;
    }

    proprietario.addEventListener("change", () => {
        if (!emEdicao) {
            rascunho = [campoBarbeiroNome.value, campoBarbeiroWhatsapp.value];
            campoBarbeiroNome.value = (contaAdmin?.nome || "").slice(0,100);
            campoBarbeiroWhatsapp.value = contaAdmin?.whatsapp || "";
        }
        apresentarVinculo();
        formularioBarbeiro.querySelector(".modal-body").scrollTop = 0;
    });
    outro.addEventListener("change", () => {
        if (!emEdicao && rascunho) [campoBarbeiroNome.value,campoBarbeiroWhatsapp.value] = rascunho;
        apresentarVinculo();
    });
    existentes.addEventListener("change", () => {
        const pessoa = equipe.find(b => String(b.id) === existentes.value);
        if (!pessoa) return;
        editarBarbeiro(pessoa);
        proprietario.checked = true;
        apresentarVinculo();
    });
    // ----- FIM - IDENTIDADE DO PROFISSIONAL -----

    function limparFormularioBarbeiro() {

        if (!formularioBarbeiro) return;

        formularioBarbeiro.reset();

        campoBarbeiroId.value = "";

        tituloModalBarbeiro.textContent = "Novo Barbeiro";
        botaoSalvarBarbeiro.textContent = "Salvar Barbeiro";

        // ----- INICIO - LIMPAR FOTO -----

        if (campoBarbeiroFoto) {
            campoBarbeiroFoto.value = "";
        }

        if (previewFotoBarbeiro) {
            previewFotoBarbeiro.removeAttribute("src");
        }

        if (containerPreviewFoto) {
            containerPreviewFoto.classList.add("d-none");
        }

        // ----- FIM - LIMPAR FOTO -----

        limparErroFormulario(erroFormularioBarbeiro);

    }

    // ----- FIM - LIMPAR FORMULARIO BARBEIRO -----


    botaoNovoBarbeiro?.addEventListener("click", () => {

        limparFormularioBarbeiro();
        prepararVinculo();
        limparAviso(avisoBarbeiros);
    });

  
    // ----- INICIO - EDITAR BARBEIRO -----

    function editarBarbeiro(barbeiro) {
        prepararVinculo(barbeiro);

        limparErroFormulario(erroFormularioBarbeiro);

        // ----- INICIO - PREENCHER DADOS -----

        campoBarbeiroId.value = barbeiro.id;
        campoBarbeiroNome.value = barbeiro.nome || "";
        campoBarbeiroWhatsapp.value = barbeiro.whatsapp || "";
        campoBarbeiroEspecialidade.value = barbeiro.especialidade || "";

        tituloModalBarbeiro.textContent = "Editar Barbeiro";
        botaoSalvarBarbeiro.textContent = "Salvar Alterações";

        // ----- FIM - PREENCHER DADOS -----


        // ----- INICIO - VERIFICAR FOTO ATUAL -----

        if (campoBarbeiroFoto) {
            campoBarbeiroFoto.value = "";
        }

        if (previewFotoBarbeiro) {
            previewFotoBarbeiro.removeAttribute("src");
        }

        if (containerPreviewFoto) {
            containerPreviewFoto.classList.add("d-none");
        }

        if (
            barbeiro.foto_url &&
            /^https?:\/\//i.test(barbeiro.foto_url)
        ) {

            previewFotoBarbeiro.src = barbeiro.foto_url;

            containerPreviewFoto.classList.remove("d-none");

        }

        // ----- FIM - VERIFICAR FOTO ATUAL -----


        // ----- INICIO - ABRIR MODAL -----

        modalBarbeiro?.show();

        // ----- FIM - ABRIR MODAL -----

    }

    // ----- FIM - EDITAR BARBEIRO -----


    async function alterarStatusBarbeiro(barbeiro, botao) {

        const novoStatus = !barbeiro.ativo;
        const acao = novoStatus ? "ativar" : "desativar";

        const confirmado = window.confirm(
            `Deseja realmente ${acao} o barbeiro ${barbeiro.nome}?`
        );

        if (!confirmado) return;

        botao.disabled = true;

        try {

            const resultado = await requisitar(
                `/api/admin/barbeiros/${barbeiro.id}/status`,
                {
                    method: "PATCH",
                    body: JSON.stringify({
                        ativo: novoStatus
                    })
                }
            );

            await carregarBarbeiros();

            mostrarAviso(
                avisoBarbeiros,
                resultado.mensagem
            );

        } catch (erro) {

            mostrarAviso(
                avisoBarbeiros,
                erro.message,
                "danger"
            );

            botao.disabled = false;
        }
    }

    function preencherBarbeiros(registros) {

        if (!tabelaBarbeiros) return;

        tabelaBarbeiros.replaceChildren();

        if (!Array.isArray(registros) || registros.length === 0) {

            const linha = document.createElement("tr");
            const celula = criarCelula("Nenhum barbeiro encontrado.");

            celula.colSpan = 6;
            celula.className = "text-center";

            linha.appendChild(celula);
            tabelaBarbeiros.appendChild(linha);

            return;
        }

        registros.forEach(barbeiro => {

            const linha = document.createElement("tr");

            linha.appendChild(criarCelula(barbeiro.id));
            linha.appendChild(criarCelula(barbeiro.nome + (barbeiro.meu_perfil ? " · Minha agenda" : "")));
            linha.appendChild(criarCelula(barbeiro.whatsapp || "-"));
            linha.appendChild(criarCelula(barbeiro.especialidade || "-"));
            linha.appendChild(criarStatusAtivo(barbeiro.ativo));

            const celulaAcoes = document.createElement("td");
            celulaAcoes.className = "text-nowrap";

            const botaoEditar = document.createElement("button");

            botaoEditar.type = "button";
            botaoEditar.className = "btn btn-sm btn-outline-primary me-2";
            botaoEditar.textContent = "Editar";

            botaoEditar.addEventListener("click", () => {
                editarBarbeiro(barbeiro);
            });

            const botaoStatus = document.createElement("button");

            botaoStatus.type = "button";

            botaoStatus.className = barbeiro.ativo
                ? "btn btn-sm btn-outline-danger"
                : "btn btn-sm btn-outline-success";

            botaoStatus.textContent = barbeiro.ativo
                ? "Desativar"
                : "Ativar";

            botaoStatus.addEventListener("click", () => {
                alterarStatusBarbeiro(barbeiro, botaoStatus);
            });

            celulaAcoes.appendChild(botaoEditar);
            celulaAcoes.appendChild(botaoStatus);

            linha.appendChild(celulaAcoes);
            tabelaBarbeiros.appendChild(linha);
        });
    }

    async function carregarBarbeiros() {

        const dados = await requisitar("/api/admin/barbeiros");
        const registros = dados.barbeiros || [];

        equipe = registros;
        preencherBarbeiros(registros);
        document.dispatchEvent(new CustomEvent("equipe-atualizada", {detail: registros}));

// INICIO - CONTAR BARBEIROS ATIVOS

const barbeirosAtivos = registros.filter(
    barbeiro => barbeiro.ativo === true
);

const contadorAtivos = document.getElementById("total-barbeiros-ativos");

if (contadorAtivos) {
    contadorAtivos.textContent = barbeirosAtivos.length;
}

// FIM - CONTAR BARBEIROS ATIVOS


        const contador = document.getElementById("total-barbeiros");

        if (contador) {
            contador.textContent = registros.length;
        }
    }

    formularioBarbeiro?.addEventListener("submit", async evento => {

        evento.preventDefault();

        limparErroFormulario(erroFormularioBarbeiro);

        const id = campoBarbeiroId.value;

        const dados = {
            nome: campoBarbeiroNome.value.trim(),
            whatsapp: campoBarbeiroWhatsapp.value.trim(),
            especialidade: campoBarbeiroEspecialidade.value.trim()
        };

        if (proprietario.checked && !emEdicao?.meu_perfil) {
            dados.vinculo_proprietario = "vincular";
        } else if (!proprietario.checked && emEdicao?.meu_perfil) {
            if (!confirm("Desvincular sua agenda? O perfil e os agendamentos serão mantidos.")) return;
            dados.vinculo_proprietario = "desvincular";
        }

        if (!dados.nome) {

            mostrarErroFormulario(
                erroFormularioBarbeiro,
                "Informe o nome do barbeiro."
            );

            return;
        }

        if (
            dados.nome.length > 100 ||
            dados.whatsapp.length > 20 ||
            dados.especialidade.length > 100
        ) {

            mostrarErroFormulario(
                erroFormularioBarbeiro,
                "Um dos campos ultrapassou o tamanho permitido."
            );

            return;
        }

        botaoSalvarBarbeiro.disabled = true;
        botaoSalvarBarbeiro.textContent = "Salvando...";

        let salvou = false;

        try {

          
            // ----- INICIO - PREPARAR ENVIO DO BARBEIRO -----

            const arquivoFoto = campoBarbeiroFoto?.files?.[0] || null;

           

            let corpoEnvio;

            if (arquivoFoto) {

                // ----- INICIO - ENVIAR DADOS COM FOTO -----

                corpoEnvio = new FormData();

                corpoEnvio.append("nome", dados.nome);
                corpoEnvio.append("whatsapp", dados.whatsapp);
                corpoEnvio.append("especialidade", dados.especialidade);
                if (dados.vinculo_proprietario) corpoEnvio.append("vinculo_proprietario", dados.vinculo_proprietario);
                corpoEnvio.append("foto", arquivoFoto);

                // ----- FIM - ENVIAR DADOS COM FOTO -----

            } else {

                // ----- INICIO - ENVIAR DADOS SEM FOTO -----

                corpoEnvio = JSON.stringify(dados);

                // ----- FIM - ENVIAR DADOS SEM FOTO -----

            }

            // ----- FIM - PREPARAR ENVIO DO BARBEIRO -----


            // ----- INICIO - SALVAR BARBEIRO NA API -----

            const resultado = await requisitar(
                id
                    ? `/api/admin/barbeiros/${id}`
                    : "/api/admin/barbeiros",
                {
                    method: id ? "PUT" : "POST",
                    body: corpoEnvio
                }
            );

            // ----- FIM - SALVAR BARBEIRO NA API -----


            salvou = true;

            if (dados.vinculo_proprietario === "vincular") resultado.mensagem = "Perfil vinculado. Abra Agenda → Minha agenda para ver seus horários.";
            if (dados.vinculo_proprietario === "desvincular") resultado.mensagem = "Agenda desvinculada. Seu acesso administrativo foi mantido.";
            modalBarbeiro?.hide();
            limparFormularioBarbeiro();

            mostrarAviso(
                avisoBarbeiros,
                resultado.mensagem
            );

            await carregarBarbeiros();

        } catch (erro) {

            if (salvou) {

                mostrarAviso(
                    avisoBarbeiros,
                    "Barbeiro salvo, mas não foi possível atualizar a lista.",
                    "warning"
                );

            } else {

                mostrarErroFormulario(
                    erroFormularioBarbeiro,
                    erro.message
                );
                erroFormularioBarbeiro.scrollIntoView({block:"nearest"});
            }

        } finally {

            botaoSalvarBarbeiro.disabled = false;

            botaoSalvarBarbeiro.textContent = campoBarbeiroId.value
                ? "Salvar Alterações"
                : "Salvar Barbeiro";
        }
    });

    // FIM - BARBEIROS


    // INICIO - SERVICOS

    function limparFormularioServico() {

        if (!formularioServico) return;

        formularioServico.reset();

        campoServicoId.value = "";
        tituloModalServico.textContent = "Novo Serviço";
        botaoSalvarServico.textContent = "Salvar Serviço";

        limparErroFormulario(erroFormularioServico);
    }

    botaoNovoServico?.addEventListener("click", () => {

        limparFormularioServico();
        limparAviso(avisoServicos);
    });

    function editarServico(servico) {

        limparErroFormulario(erroFormularioServico);

        campoServicoId.value = servico.id;
        campoServicoNome.value = servico.nome || "";
        campoServicoDescricao.value = servico.descricao || "";
        campoServicoPreco.value = servico.preco ?? "";
        campoServicoDuracao.value = servico.duracao_minutos ?? "";

        tituloModalServico.textContent = "Editar Serviço";
        botaoSalvarServico.textContent = "Salvar Alterações";

        modalServico?.show();
    }

    async function alterarStatusServico(servico, botao) {

        const novoStatus = !servico.ativo;
        const acao = novoStatus ? "ativar" : "desativar";

        const confirmado = window.confirm(
            `Deseja realmente ${acao} o serviço ${servico.nome}?`
        );

        if (!confirmado) return;

        botao.disabled = true;

        try {

            const resultado = await requisitar(
                `/api/admin/servicos/${servico.id}/status`,
                {
                    method: "PATCH",
                    body: JSON.stringify({
                        ativo: novoStatus
                    })
                }
            );

            await carregarServicos();

            mostrarAviso(
                avisoServicos,
                resultado.mensagem
            );

        } catch (erro) {

            mostrarAviso(
                avisoServicos,
                erro.message,
                "danger"
            );

            botao.disabled = false;
        }
    }

    function preencherServicos(registros) {

        if (!tabelaServicos) return;

        tabelaServicos.replaceChildren();

        if (!Array.isArray(registros) || registros.length === 0) {

            const linha = document.createElement("tr");
            const celula = criarCelula("Nenhum serviço encontrado.");

            celula.colSpan = 7;
            celula.className = "text-center";

            linha.appendChild(celula);
            tabelaServicos.appendChild(linha);

            return;
        }

        registros.forEach(servico => {

            const linha = document.createElement("tr");

            linha.appendChild(criarCelula(servico.id));
            linha.appendChild(criarCelula(servico.nome));
            linha.appendChild(criarCelula(servico.descricao || "-"));

            linha.appendChild(
                criarCelula(formatarPreco(servico.preco))
            );

            linha.appendChild(
                criarCelula(`${servico.duracao_minutos} min`)
            );

            linha.appendChild(
                criarStatusAtivo(servico.ativo)
            );

            const celulaAcoes = document.createElement("td");
            celulaAcoes.className = "text-nowrap";

            const botaoEditar = document.createElement("button");

            botaoEditar.type = "button";
            botaoEditar.className = "btn btn-sm btn-outline-primary me-2";
            botaoEditar.textContent = "Editar";

            botaoEditar.addEventListener("click", () => {
                editarServico(servico);
            });

            const botaoStatus = document.createElement("button");

            botaoStatus.type = "button";

            botaoStatus.className = servico.ativo
                ? "btn btn-sm btn-outline-danger"
                : "btn btn-sm btn-outline-success";

            botaoStatus.textContent = servico.ativo
                ? "Desativar"
                : "Ativar";

            botaoStatus.addEventListener("click", () => {
                alterarStatusServico(servico, botaoStatus);
            });

            celulaAcoes.appendChild(botaoEditar);
            celulaAcoes.appendChild(botaoStatus);

            linha.appendChild(celulaAcoes);
            tabelaServicos.appendChild(linha);
        });
    }

    async function carregarServicos() {

        const dados = await requisitar("/api/admin/servicos");
        const registros = dados.servicos || [];

        preencherServicos(registros);
    }

    formularioServico?.addEventListener("submit", async evento => {

        evento.preventDefault();

        limparErroFormulario(erroFormularioServico);

        const id = campoServicoId.value;

        const dados = {
            nome: campoServicoNome.value.trim(),
            descricao: campoServicoDescricao.value.trim(),
            preco: campoServicoPreco.value.trim().replace(",", "."),
            duracao_minutos: Number(campoServicoDuracao.value)
        };

        const preco = Number(dados.preco);

        if (!dados.nome || dados.nome.length > 150) {

            mostrarErroFormulario(
                erroFormularioServico,
                "Informe um nome válido (até 150 caracteres)."
            );

            return;
        }

        if (dados.descricao.length > 1000) {

            mostrarErroFormulario(
                erroFormularioServico,
                "A descrição deve ter até 1000 caracteres."
            );

            return;
        }

        if (
            !/^\d+(\.\d{1,2})?$/.test(dados.preco) ||
            !Number.isFinite(preco) ||
            preco <= 0 ||
            preco > 99999.99
        ) {

            mostrarErroFormulario(
                erroFormularioServico,
                "Informe um preço válido, maior que zero."
            );

            return;
        }

        if (
            !Number.isInteger(dados.duracao_minutos) ||
            dados.duracao_minutos < 1 ||
            dados.duracao_minutos > 540
        ) {

            mostrarErroFormulario(
                erroFormularioServico,
                "A duração deve estar entre 1 e 540 minutos."
            );

            return;
        }

        botaoSalvarServico.disabled = true;
        botaoSalvarServico.textContent = "Salvando...";

        let salvou = false;

        try {

            const resultado = await requisitar(
                id
                    ? `/api/admin/servicos/${id}`
                    : "/api/admin/servicos",
                {
                    method: id ? "PUT" : "POST",
                    body: JSON.stringify(dados)
                }
            );

            salvou = true;

            modalServico?.hide();
            limparFormularioServico();

            mostrarAviso(
                avisoServicos,
                resultado.mensagem
            );

            await carregarServicos();

        } catch (erro) {

            if (salvou) {

                mostrarAviso(
                    avisoServicos,
                    "Serviço salvo, mas não foi possível atualizar a lista.",
                    "warning"
                );

            } else {

                mostrarErroFormulario(
                    erroFormularioServico,
                    erro.message
                );
            }

        } finally {

            botaoSalvarServico.disabled = false;

            botaoSalvarServico.textContent = campoServicoId.value
                ? "Salvar Alterações"
                : "Salvar Serviço";
        }
    });

    // FIM - SERVICOS


    // ----- INICIO - MENSAGENS -----

    // ----- INICIO - FORMATAR STATUS DA MENSAGEM -----

    function textoStatusMensagem(status) {

        const rotulos = {
            nao_lida: "Não lida",
            lida: "Lida",
            respondida: "Respondida"
        };

        return rotulos[status] || status || "Desconhecido";
    }

    function criarStatusMensagem(status) {

        const celula = document.createElement("td");
        const etiqueta = document.createElement("span");

        const classes = {
            nao_lida: "badge bg-warning text-dark",
            lida: "badge bg-primary",
            respondida: "badge bg-success"
        };

        etiqueta.className = classes[status] || "badge bg-secondary";
        etiqueta.textContent = textoStatusMensagem(status);

        celula.appendChild(etiqueta);

        return celula;
    }

    // ----- FIM - FORMATAR STATUS DA MENSAGEM -----


    // ----- INICIO - ALTERAR STATUS DA MENSAGEM -----

    async function alterarStatusMensagem(mensagem, status, botao) {

        botao.disabled = true;

        try {

            const resultado = await requisitar(
                `/api/admin/mensagens/${mensagem.id}/status`,
                {
                    method: "PATCH",
                    body: JSON.stringify({
                        status: status
                    })
                }
            );

            await carregarMensagens();

            mostrarAviso(
                avisoMensagens,
                resultado.mensagem
            );

        } catch (erro) {

            mostrarAviso(
                avisoMensagens,
                erro.message,
                "danger"
            );

            botao.disabled = false;
        }
    }

    // ----- FIM - ALTERAR STATUS DA MENSAGEM -----


    // ----- INICIO - CRIAR BOTAO DE STATUS -----

    function criarBotaoMensagem(rotulo, classe, mensagem, status) {

        const botao = document.createElement("button");

        botao.type = "button";
        botao.className = `btn btn-sm ${classe} me-2 mb-1`;
        botao.textContent = rotulo;

        botao.addEventListener("click", () => {
            alterarStatusMensagem(mensagem, status, botao);
        });

        return botao;
    }

    // ----- FIM - CRIAR BOTAO DE STATUS -----



    // ----- INICIO - CRIAR BOTAO RESPONDER PELO GMAIL -----

    function criarBotaoResponderMensagem(mensagem) {

        const botao = document.createElement("button");

        botao.type = "button";
        botao.className = "btn btn-sm btn-outline-success me-2 mb-1";
        botao.textContent = "Responder pelo Gmail";

        botao.addEventListener("click", () => {

            const destinatario = mensagem.email;

            const assunto = `Re: ${mensagem.assunto}`;

            const corpo =
                `Olá, ${mensagem.nome}!\n\n` +
                `\n\n` +
                `Atenciosamente,\n` +
                `Equipe Barbearia Bilhalva\n\n` +
                `--- Mensagem original ---\n` +
                `${mensagem.mensagem}`;

            const urlGmail =
                "https://mail.google.com/mail/?view=cm&fs=1" +
                `&to=${encodeURIComponent(destinatario)}` +
                `&su=${encodeURIComponent(assunto)}` +
                `&body=${encodeURIComponent(corpo)}`;

            window.open(
                urlGmail,
                "_blank",
                "noopener,noreferrer"
            );

        });

        return botao;
    }

    // ----- FIM - CRIAR BOTAO RESPONDER PELO GMAIL -----


    
    // ----- INICIO - CRIAR BOTAO RESPONDER PELO GMAIL -----

    function criarBotaoResponderMensagem(mensagem) {

        const botao = document.createElement("button");

        botao.type = "button";
        botao.className = "btn btn-sm btn-outline-success me-2 mb-1";
        botao.textContent = "Responder pelo Gmail";

        botao.addEventListener("click", () => {

            const destinatario = mensagem.email;

            const assunto = `Re: ${mensagem.assunto}`;

            const corpo =
                `Olá, ${mensagem.nome}!\n\n` +
                `\n\n` +
                `Atenciosamente,\n` +
                `Equipe Barbearia Bilhalva\n\n` +
                `--- Mensagem original ---\n` +
                `${mensagem.mensagem}`;

            const urlGmail =
                "https://mail.google.com/mail/?view=cm&fs=1" +
                `&to=${encodeURIComponent(destinatario)}` +
                `&su=${encodeURIComponent(assunto)}` +
                `&body=${encodeURIComponent(corpo)}`;

            window.open(
                urlGmail,
                "_blank",
                "noopener,noreferrer"
            );

        });

        return botao;
    }

    // ----- FIM - CRIAR BOTAO RESPONDER PELO GMAIL -----


    // ----- INICIO - PREENCHER TABELA DE MENSAGENS -----

    function preencherMensagens() {

        if (!tabelaMensagens) return;

        tabelaMensagens.replaceChildren();

        const filtro = filtroMensagens?.value || "todos";

        const registros = filtro === "todos"
            ? mensagensAtuais
            : mensagensAtuais.filter(
                mensagem => mensagem.status === filtro
            );

        if (registros.length === 0) {

            const linha = document.createElement("tr");

            const celula = criarCelula(
                "Nenhuma mensagem encontrada."
            );

            celula.colSpan = 7;
            celula.className = "text-center";

            linha.appendChild(celula);
            tabelaMensagens.appendChild(linha);

            return;
        }

        registros.forEach(mensagem => {

            const linha = document.createElement("tr");

            // ----- INICIO - DADOS DA MENSAGEM -----

            linha.appendChild(criarCelula(mensagem.id));
            linha.appendChild(criarCelula(mensagem.nome));
            linha.appendChild(criarCelula(mensagem.email));
            linha.appendChild(criarCelula(mensagem.assunto));

            const celulaMensagem = criarCelula(
                mensagem.mensagem
            );

            celulaMensagem.classList.add("text-break");

            linha.appendChild(celulaMensagem);

            // ----- FIM - DADOS DA MENSAGEM -----


            // ----- INICIO - STATUS DA MENSAGEM -----

            linha.appendChild(
                criarStatusMensagem(mensagem.status)
            );

            // ----- FIM - STATUS DA MENSAGEM -----


            // ----- INICIO - ACOES DA MENSAGEM -----

            const celulaAcoes = document.createElement("td");

            celulaAcoes.className = "text-nowrap";

            // ----- INICIO - BOTAO MARCAR COMO LIDA -----

            if (mensagem.status === "nao_lida") {

                celulaAcoes.appendChild(
                    criarBotaoMensagem(
                        "Marcar como lida",
                        "btn-outline-primary",
                        mensagem,
                        "lida"
                    )
                );
            }

            // ----- FIM - BOTAO MARCAR COMO LIDA -----


            // ----- INICIO - BOTAO RESPONDER PELO GMAIL -----

            celulaAcoes.appendChild(
                criarBotaoResponderMensagem(mensagem)
            );

            // ----- FIM - BOTAO RESPONDER PELO GMAIL -----


            // ----- INICIO - MARCAR COMO RESPONDIDA -----

            if (mensagem.status !== "respondida") {

                celulaAcoes.appendChild(
                    criarBotaoMensagem(
                        "Marcar como respondida",
                        "btn-outline-secondary",
                        mensagem,
                        "respondida"
                    )
                );
            }

            // ----- FIM - MARCAR COMO RESPONDIDA -----


            linha.appendChild(celulaAcoes);

            // ----- FIM - ACOES DA MENSAGEM -----

            tabelaMensagens.appendChild(linha);

        });
    }

    // ----- FIM - PREENCHER TABELA DE MENSAGENS -----



    // ----- INICIO - CARREGAR MENSAGENS DO BANCO -----

    async function carregarMensagens() {

        const dados = await requisitar(
            "/api/admin/mensagens"
        );

        mensagensAtuais = Array.isArray(dados.mensagens)
            ? dados.mensagens
            : [];

        preencherMensagens();


        // ----- INICIO - CONTAR MENSAGENS NAO LIDAS -----

        const mensagensNaoLidas = mensagensAtuais.filter(
            mensagem => mensagem.status === "nao_lida"
        );

        const contadorNaoLidas = document.getElementById(
            "total-mensagens-nao-lidas"
        );

        if (contadorNaoLidas) {

            contadorNaoLidas.textContent =
                mensagensNaoLidas.length;
        }

        // ----- FIM - CONTAR MENSAGENS NAO LIDAS -----


        // ----- INICIO - CONTAR TOTAL DE MENSAGENS -----

        const contador = document.getElementById(
            "total-mensagens"
        );

        if (contador) {

            contador.textContent = mensagensAtuais.length;
        }

        // ----- FIM - CONTAR TOTAL DE MENSAGENS -----
    }

    // ----- FIM - CARREGAR MENSAGENS DO BANCO -----


    // ----- INICIO - FILTRAR MENSAGENS -----

    filtroMensagens?.addEventListener(
        "change",
        preencherMensagens
    );

    // ----- FIM - FILTRAR MENSAGENS -----


    // ----- FIM - MENSAGENS -----



    // ----- INICIO - GERENCIAMENTO DO BLOG -----

    const tabelaBlog = document.getElementById("tabela-blog");
    const avisoBlog = document.getElementById("aviso-blog");
    const formularioBlog = document.getElementById("form-blog");
    const botaoNovoPost = document.getElementById("btn-novo-post");
    const botaoSalvarBlog = document.getElementById("btn-salvar-blog");

    const campoBlogId = document.getElementById("blog-id");
    const campoBlogTitulo = document.getElementById("blog-titulo");
    const campoBlogResumo = document.getElementById("blog-resumo");
    const campoBlogConteudo = document.getElementById("blog-conteudo");
    const campoBlogImagem = document.getElementById("blog-imagem");
    const campoBlogPublicado = document.getElementById("blog-publicado");

    const tituloModalBlog = document.getElementById("titulo-modal-blog");
    const erroFormularioBlog = document.getElementById("erro-form-blog");

    const elementoModalBlog = document.getElementById("modal-blog");

    const modalBlog = elementoModalBlog
        ? bootstrap.Modal.getOrCreateInstance(elementoModalBlog)
        : null;


    // ----- INICIO - LIMPAR FORMULARIO -----

    function limparFormularioBlog() {

        if (!formularioBlog) return;

        formularioBlog.reset();

        campoBlogId.value = "";
        campoBlogPublicado.checked = true;

        tituloModalBlog.textContent = "Nova Publicação";
        botaoSalvarBlog.textContent = "Salvar Publicação";

        erroFormularioBlog.classList.add("d-none");
        erroFormularioBlog.textContent = "";
    }

    botaoNovoPost?.addEventListener("click", () => {
        limparFormularioBlog();
        limparAviso(avisoBlog);
    });

    // ----- FIM - LIMPAR FORMULARIO -----


    // ----- INICIO - EDITAR PUBLICACAO -----

    function editarPostBlog(post) {

        limparFormularioBlog();

        campoBlogId.value = post.id;
        campoBlogTitulo.value = post.titulo || "";
        campoBlogResumo.value = post.resumo || "";
        campoBlogConteudo.value = post.conteudo || "";
        campoBlogImagem.value = post.imagem_url || "";
        campoBlogPublicado.checked = post.publicado === true;

        tituloModalBlog.textContent = "Editar Publicação";
        botaoSalvarBlog.textContent = "Salvar Alterações";

        modalBlog?.show();
    }

    // ----- FIM - EDITAR PUBLICACAO -----


    // ----- INICIO - EXCLUIR PUBLICACAO -----

    async function excluirPostBlog(post, botao) {

        const confirmado = window.confirm(
            `Deseja realmente excluir a publicação "${post.titulo}"?`
        );

        if (!confirmado) return;

        botao.disabled = true;

        try {

            const resultado = await requisitar(
                `/api/admin/blog/${post.id}`,
                {
                    method: "DELETE"
                }
            );

            mostrarAviso(avisoBlog, resultado.mensagem);

            await carregarBlog();

        } catch (erro) {

            mostrarAviso(
                avisoBlog,
                erro.message,
                "danger"
            );

            botao.disabled = false;
        }
    }

    // ----- FIM - EXCLUIR PUBLICACAO -----


    // ----- INICIO - PREENCHER TABELA DO BLOG -----

    function preencherBlog(posts) {

        if (!tabelaBlog) return;

        tabelaBlog.replaceChildren();

        if (!Array.isArray(posts) || posts.length === 0) {

            const linha = document.createElement("tr");
            const celula = criarCelula(
                "Nenhuma publicação cadastrada."
            );

            celula.colSpan = 6;
            celula.className = "text-center";

            linha.appendChild(celula);
            tabelaBlog.appendChild(linha);

            return;
        }

        posts.forEach(post => {

            const linha = document.createElement("tr");

            linha.appendChild(criarCelula(post.id));
            linha.appendChild(criarCelula(post.titulo));

            const celulaResumo = criarCelula(post.resumo);
            celulaResumo.classList.add("text-break");
            linha.appendChild(celulaResumo);

            linha.appendChild(
                criarCelula(formatarData(post.criado_em))
            );

            const celulaStatus = document.createElement("td");
            const etiqueta = document.createElement("span");

            etiqueta.className = post.publicado
                ? "badge bg-success"
                : "badge bg-secondary";

            etiqueta.textContent = post.publicado
                ? "Publicado"
                : "Rascunho";

            celulaStatus.appendChild(etiqueta);
            linha.appendChild(celulaStatus);

            // ----- INICIO - BOTOES DE ACAO -----

            const celulaAcoes = document.createElement("td");
            celulaAcoes.className = "text-nowrap";

            const botaoEditar = document.createElement("button");

            botaoEditar.type = "button";
            botaoEditar.className =
                "btn btn-sm btn-outline-primary me-2 mb-1";

            botaoEditar.textContent = "Editar";

            botaoEditar.addEventListener("click", () => {
                editarPostBlog(post);
            });

            const botaoExcluir = document.createElement("button");

            botaoExcluir.type = "button";
            botaoExcluir.className =
                "btn btn-sm btn-outline-danger mb-1";

            botaoExcluir.textContent = "Excluir";

            botaoExcluir.addEventListener("click", () => {
                excluirPostBlog(post, botaoExcluir);
            });

            celulaAcoes.appendChild(botaoEditar);
            celulaAcoes.appendChild(botaoExcluir);

            linha.appendChild(celulaAcoes);

            // ----- FIM - BOTOES DE ACAO -----

            tabelaBlog.appendChild(linha);
        });
    }

    // ----- FIM - PREENCHER TABELA DO BLOG -----


    // ----- INICIO - CARREGAR BLOG DO SUPABASE -----

    async function carregarBlog() {

        const dados = await requisitar("/api/admin/blog");

        preencherBlog(dados.posts || []);
    }

    // ----- FIM - CARREGAR BLOG DO SUPABASE -----


    // ----- INICIO - SALVAR PUBLICACAO -----

    formularioBlog?.addEventListener("submit", async evento => {

        evento.preventDefault();

        const id = campoBlogId.value;

        const dados = {
            titulo: campoBlogTitulo.value.trim(),
            resumo: campoBlogResumo.value.trim(),
            conteudo: campoBlogConteudo.value.trim(),
            imagem_url: campoBlogImagem.value.trim() || null,
            publicado: campoBlogPublicado.checked
        };

        erroFormularioBlog.classList.add("d-none");

        botaoSalvarBlog.disabled = true;
        botaoSalvarBlog.textContent = "Salvando...";

        let salvou = false;

        try {

            const resultado = await requisitar(
                id
                    ? `/api/admin/blog/${id}`
                    : "/api/admin/blog",
                {
                    method: id ? "PUT" : "POST",
                    body: JSON.stringify(dados)
                }
            );

            salvou = true;

            modalBlog?.hide();

            mostrarAviso(avisoBlog, resultado.mensagem);

            await carregarBlog();

        } catch (erro) {

            if (salvou) {

                mostrarAviso(
                    avisoBlog,
                    "Publicação salva, mas não foi possível atualizar a tabela.",
                    "warning"
                );

            } else {

                erroFormularioBlog.textContent = erro.message;
                erroFormularioBlog.classList.remove("d-none");
            }

        } finally {

            botaoSalvarBlog.disabled = false;

            botaoSalvarBlog.textContent = campoBlogId.value
                ? "Salvar Alterações"
                : "Salvar Publicação";
        }
    });

    // ----- FIM - SALVAR PUBLICACAO -----

    // ----- FIM - GERENCIAMENTO DO BLOG -----

    // ----- INICIO - GERENCIAMENTO DE AVALIACOES -----

    const tabelaAvaliacoes = document.getElementById("tabela-avaliacoes");
    const avisoAvaliacoes = document.getElementById("aviso-avaliacoes");
    const botaoAtualizarAvaliacoes = document.getElementById(
        "btn-atualizar-avaliacoes"
    );

    // ----- INICIO - PREENCHER TABELA DE AVALIACOES -----

    function preencherAvaliacoes(registros) {

        if (!tabelaAvaliacoes) return;

        tabelaAvaliacoes.replaceChildren();

        if (!Array.isArray(registros) || registros.length === 0) {

            const linha = document.createElement("tr");
            const celula = criarCelula("Nenhuma avaliação cadastrada.");

            celula.colSpan = 7;
            celula.className = "text-center";

            linha.appendChild(celula);
            tabelaAvaliacoes.appendChild(linha);

            return;
        }

        registros.forEach(avaliacao => {

            const linha = document.createElement("tr");

            // ----- INICIO - DADOS DO USUARIO -----

            linha.appendChild(criarCelula(avaliacao.id));
            linha.appendChild(criarCelula(avaliacao.nome));

            // ----- FIM - DADOS DO USUARIO -----


            // ----- INICIO - ESTRELAS -----

            const celulaNota = document.createElement("td");
            const estrelas = document.createElement("span");

            const nota = Number(avaliacao.nota);

            estrelas.textContent =
                "★".repeat(Math.max(0, Math.min(5, nota))) +
                "☆".repeat(Math.max(0, 5 - nota));

            estrelas.className = "fs-5";
            estrelas.style.color = "#806400";

            celulaNota.appendChild(estrelas);
            linha.appendChild(celulaNota);

            // ----- FIM - ESTRELAS -----


            // ----- INICIO - COMENTARIO E DATA -----

            const celulaComentario = criarCelula(avaliacao.comentario);
            celulaComentario.classList.add("text-break");

            linha.appendChild(celulaComentario);

            linha.appendChild(
                criarCelula(formatarData(avaliacao.criado_em))
            );

            // ----- FIM - COMENTARIO E DATA -----


            // ----- INICIO - STATUS -----

            const celulaStatus = document.createElement("td");
            const etiqueta = document.createElement("span");

            etiqueta.className = avaliacao.aprovado
                ? "badge bg-success"
                : "badge bg-warning text-dark";

            etiqueta.textContent = avaliacao.aprovado
                ? "Aprovada"
                : "Pendente";

            celulaStatus.appendChild(etiqueta);
            linha.appendChild(celulaStatus);

            // ----- FIM - STATUS -----


            // ----- INICIO - ACOES -----

            const celulaAcoes = document.createElement("td");
            celulaAcoes.className = "text-nowrap";

            if (!avaliacao.aprovado) {

                const botaoAprovar = document.createElement("button");

                botaoAprovar.type = "button";
                botaoAprovar.className =
                    "btn btn-sm btn-outline-success me-2 mb-1";

                botaoAprovar.textContent = "Aprovar";

                botaoAprovar.addEventListener("click", () => {
                    aprovarAvaliacao(avaliacao, botaoAprovar);
                });

                celulaAcoes.appendChild(botaoAprovar);
            }

            const botaoExcluir = document.createElement("button");

            botaoExcluir.type = "button";
            botaoExcluir.className =
                "btn btn-sm btn-outline-danger mb-1";

            botaoExcluir.textContent = "Excluir";

            botaoExcluir.addEventListener("click", () => {
                excluirAvaliacao(avaliacao, botaoExcluir);
            });

            celulaAcoes.appendChild(botaoExcluir);

            linha.appendChild(celulaAcoes);

            // ----- FIM - ACOES -----

            tabelaAvaliacoes.appendChild(linha);
        });
    }

    // ----- FIM - PREENCHER TABELA DE AVALIACOES -----


    // ----- INICIO - CARREGAR AVALIACOES -----

    async function carregarAvaliacoes() {

        if (!tabelaAvaliacoes) return;

        const dados = await requisitar("/api/admin/depoimentos");

        preencherAvaliacoes(dados.depoimentos || []);
    }

    // ----- FIM - CARREGAR AVALIACOES -----


    // ----- INICIO - APROVAR AVALIACAO -----

    async function aprovarAvaliacao(avaliacao, botao) {

        const confirmado = window.confirm(
            `Deseja aprovar a avaliação de ${avaliacao.nome}?`
        );

        if (!confirmado) return;

        botao.disabled = true;

        try {

            const resultado = await requisitar(
                `/api/admin/depoimentos/${avaliacao.id}/aprovar`,
                {
                    method: "PATCH"
                }
            );

            await carregarAvaliacoes();

            mostrarAviso(
                avisoAvaliacoes,
                resultado.mensagem
            );

        } catch (erro) {

            mostrarAviso(
                avisoAvaliacoes,
                erro.message,
                "danger"
            );

            botao.disabled = false;
        }
    }

    // ----- FIM - APROVAR AVALIACAO -----


    // ----- INICIO - EXCLUIR AVALIACAO -----

    async function excluirAvaliacao(avaliacao, botao) {

        const confirmado = window.confirm(
            `Deseja realmente excluir a avaliação de ${avaliacao.nome}?`
        );

        if (!confirmado) return;

        botao.disabled = true;

        try {

            const resultado = await requisitar(
                `/api/admin/depoimentos/${avaliacao.id}`,
                {
                    method: "DELETE"
                }
            );

            await carregarAvaliacoes();

            mostrarAviso(
                avisoAvaliacoes,
                resultado.mensagem
            );

        } catch (erro) {

            mostrarAviso(
                avisoAvaliacoes,
                erro.message,
                "danger"
            );

            botao.disabled = false;
        }
    }

    // ----- FIM - EXCLUIR AVALIACAO -----


    // ----- INICIO - BOTAO ATUALIZAR -----

    botaoAtualizarAvaliacoes?.addEventListener(
        "click",
        async () => {

            botaoAtualizarAvaliacoes.disabled = true;

            try {

                await carregarAvaliacoes();

                mostrarAviso(
                    avisoAvaliacoes,
                    "Avaliações atualizadas com sucesso!"
                );

            } catch (erro) {

                mostrarAviso(
                    avisoAvaliacoes,
                    erro.message,
                    "danger"
                );

            } finally {

                botaoAtualizarAvaliacoes.disabled = false;
            }
        }
    );

    // ----- FIM - BOTAO ATUALIZAR -----


    // ----- FIM - GERENCIAMENTO DE AVALIACOES -----

    // INICIO - CARREGAR DADOS DO PAINEL

    async function carregarDados() {

        try {

            await carregarAgendamentos();

        } catch (erro) {

            console.error(
                "Erro ao carregar agendamentos:",
                erro.message
            );

            exibirErroTabela("tabela-agendamentos", 7);
        }

        try {

            await carregarBarbeiros();

        } catch (erro) {

            console.error(
                "Erro ao carregar barbeiros:",
                erro.message
            );

            exibirErroTabela("tabela-barbeiros", 6);

            mostrarAviso(
                avisoBarbeiros,
                "Não foi possível carregar os barbeiros.",
                "danger"
            );
        }

        try {

            await carregarServicos();

        } catch (erro) {

            console.error(
                "Erro ao carregar serviços:",
                erro.message
            );

            exibirErroTabela("tabela-servicos", 7);

            mostrarAviso(
                avisoServicos,
                "Não foi possível carregar os serviços.",
                "danger"
            );
        }

        try {

            await carregarMensagens();

        } catch (erro) {

            console.error(
                "Erro ao carregar mensagens:",
                erro.message
            );

            exibirErroTabela("tabela-mensagens", 7);

            mostrarAviso(
                avisoMensagens,
                "Não foi possível carregar as mensagens.",
                "danger"
            );
        }

        const secoes = [
            {
                rota: "/api/admin/clientes",
                chave: "clientes",
                tabela: "tabela-clientes",
                colunas: [
                    "id",
                    "nome",
                    "email",
                    "whatsapp"
                ],
                contador: "total-clientes"
            }
        ];

        for (const secao of secoes) {

            try {

                const dados = await requisitar(secao.rota);
                const registros = dados[secao.chave] || [];

                preencherTabela(
                    secao.tabela,
                    registros,
                    secao.colunas
                );

                if (secao.contador) {

                    const contador = document.getElementById(
                        secao.contador
                    );

                    if (contador) {
                        contador.textContent = registros.length;
                    }
                }

            } catch (erro) {

                console.error(
                    `Erro ao carregar ${secao.chave}:`,
                    erro.message
                );

                exibirErroTabela(
                    secao.tabela,
                    secao.colunas.length
                );
            }
        }
      
        // ----- INICIO - CARREGAR BLOG NO PAINEL -----

        try {

            await carregarBlog();

        } catch (erro) {

            console.error(
                "Erro ao carregar blog:",
                erro.message
            );

            exibirErroTabela("tabela-blog", 6);

            mostrarAviso(
                avisoBlog,
                "Não foi possível carregar as publicações.",
                "danger"
            );
        }

        // ----- FIM - CARREGAR BLOG NO PAINEL -----

        // ----- INICIO - CARREGAR AVALIACOES NO PAINEL -----

        try {

            await carregarAvaliacoes();

        } catch (erro) {

            console.error(
                "Erro ao carregar avaliações:",
                erro.message
            );

            exibirErroTabela("tabela-avaliacoes", 7);

            mostrarAviso(
                avisoAvaliacoes,
                "Não foi possível carregar as avaliações.",
                "danger"
            );
        }

        // ----- FIM - CARREGAR AVALIACOES NO PAINEL -----

    }

    // FIM - CARREGAR DADOS DO PAINEL


    // INICIO - SAIR DA CONTA

    botaoSair?.addEventListener("click", async evento => {

        evento.preventDefault();

        try {

            await requisitar("/api/logout", {
                method: "POST"
            });

            window.location.href = "index.html";

        } catch (erro) {

            alert("Não foi possível sair da conta.");
        }
    });

    // FIM - SAIR DA CONTA


    // INICIO - VERIFICAR ADMINISTRADOR

    try {

        await requisitar("/api/admin/verificar");

        const dadosUsuario = await requisitar("/api/me");

        contaAdmin = dadosUsuario.usuario;
        if (nomeAdmin) {
            nomeAdmin.textContent =
                dadosUsuario.usuario?.nome || "Administrador";
        }

        aviso?.classList.add("d-none");
        area?.classList.remove("d-none");

        await carregarDados();

    } catch (erro) {

        if (aviso) {

            aviso.className = "alert alert-danger";

            aviso.textContent =
                "Acesso negado ou sessão expirada. Entre com uma conta administradora.";
        }

        console.error(
            "Erro de acesso administrativo:",
            erro.message
        );
    }

    // FIM - VERIFICAR ADMINISTRADOR

});
