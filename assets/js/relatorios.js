"use strict";
// ----- INICIO - RELATORIOS DO PAINEL ADMINISTRATIVO -----
document.addEventListener("DOMContentLoaded", () => {
    const el = id => document.getElementById(id);
    const link = document.querySelector('#menu-admin [data-secao="relatorios"]');
    const form = el("form-relatorio");
    if (!form || !link) return;

    const formatoMoeda = valor => Number(valor).toLocaleString("pt-BR", {
        style: "currency", currency: "BRL"
    });
    function diaBrasilia() {
        const partes = new Intl.DateTimeFormat("en-US", {
            timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit"
        }).formatToParts(new Date());
        const obter = tipo => partes.find(parte => parte.type === tipo).value;
        return `${obter("year")}-${obter("month")}-${obter("day")}`;
    }
    const data = el("relatorio-data");
    data.value = diaBrasilia();
    let versao = 0;
    let carregando = false;
    function aviso(mensagem, erro = false) {
        const alvo = el("relatorio-aviso");
        alvo.hidden = !mensagem;
        alvo.textContent = mensagem;
        alvo.className = `alert ${erro ? "alert-danger" : "alert-info"} mt-3 mb-0`;
    }
    function dado(titulo, valor) {
        const div = document.createElement("div");
        div.className = "relatorio-dado";
        const label = document.createElement("small");
        label.textContent = titulo;
        const strong = document.createElement("strong");
        strong.textContent = valor;
        div.append(label, strong);
        return div;
    }
    function mostrar(relatorio) {
        el("relatorio-cortes").textContent = relatorio.total.cortes;
        el("relatorio-atendimentos").textContent = relatorio.total.atendimentos;
        el("relatorio-faturamento").textContent = formatoMoeda(relatorio.total.valor_estimado);
        el("relatorio-pacotes").textContent = relatorio.total.usos_pacote;
        el("relatorio-aviso-historico").hidden = !relatorio.total.precos_sem_historico;
        el("relatorio-sem-atendimentos").hidden = relatorio.total.atendimentos > 0;
        const lista = el("relatorio-barbeiros");
        lista.replaceChildren();
        for (const barbeiro of relatorio.barbeiros) {
            const linha = document.createElement("li");
            linha.className = "relatorio-item";
            const nome = document.createElement("div");
            nome.className = "relatorio-nome";
            nome.textContent = barbeiro.barbeiro;
            linha.append(
                nome,
                dado("Cortes", barbeiro.cortes),
                dado("Atendimentos", barbeiro.atendimentos),
                dado("Valor estimado", formatoMoeda(barbeiro.valor_estimado))
            );
            lista.append(linha);
        }
        el("relatorio-resultado").hidden = false;
    }
    async function carregar() {
        const id = ++versao;
        const dataSelecionada = data.value;
        if (!dataSelecionada) { aviso("Selecione uma data válida.", true); return; }
        const botao = el("relatorio-atualizar");
        carregando = true;
        botao.disabled = true;
        aviso("Consultando os atendimentos...");
        try {
            const url = "/api/admin/relatorios/diario?" + new URLSearchParams({ data: dataSelecionada });
            const resposta = await fetch(url, { credentials: "same-origin", cache: "no-store" });
            const relatorio = await resposta.json();
            if (!resposta.ok) throw new Error(relatorio.mensagem || "Não foi possível carregar o relatório.");
            if (id !== versao) return;
            mostrar(relatorio);
            aviso("");
        } catch (erro) {
            if (id === versao) { el("relatorio-resultado").hidden = true; aviso(erro.message, true); }
        } finally {
            if (id === versao) { carregando = false; botao.disabled = false; }
        }
    }
    link.addEventListener("click", () => { if (!carregando) carregar(); });
    form.addEventListener("submit", evento => { evento.preventDefault(); if (!carregando) carregar(); });
});
// ----- FIM - RELATORIOS DO PAINEL ADMINISTRATIVO -----
