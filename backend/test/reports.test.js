"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { mountReports, consolidarRelatorio, RELATORIO_SQL } = require("../v11/reports");

function criarRotas(pool) {
    const rotas = new Map();
    const autenticar = () => {};
    const verificarAdmin = () => {};
    const app = { get(caminho, ...handlers) { rotas.set(caminho, handlers); } };
    mountReports(app, { pool, autenticar, verificarAdmin });
    return {
        rotas, autenticar, verificarAdmin,
        async chamar(query) {
            let status = 200;
            let payload;
            const res = { status(codigo) { status = codigo; return this; }, json(valor) { payload = valor; return this; } };
            await rotas.get("/api/admin/relatorios/diario").at(-1)({ query }, res);
            return { status, payload };
        }
    };
}

test("o relatório diário exige autenticação e perfil administrador", () => {
    const h = criarRotas({});
    assert.deepEqual(h.rotas.get("/api/admin/relatorios/diario").slice(0, 2), [h.autenticar, h.verificarAdmin]);
});

test("valida datas reais antes de executar SQL", async () => {
    let chamadas = 0;
    const h = criarRotas({ query: async () => { chamadas++; return { rows: [] }; } });
    for (const data of ["2026-02-30", "2026-12-20' OR 1=1", "20/12/2026", "", undefined]) {
        const resposta = await h.chamar({ data });
        assert.equal(resposta.status, 400);
    }
    assert.equal(chamadas, 0);
});

test("consultas usam parâmetro para data e somente atendimentos concluídos no fuso local", async () => {
    let sql, parametros;
    const h = criarRotas({ query: async (texto, dados) => { sql = texto; parametros = dados; return { rows: [] }; } });
    const resposta = await h.chamar({ data: "2026-12-20" });
    assert.equal(resposta.status, 200);
    assert.deepEqual(parametros, ["2026-12-20"]);
    assert.match(sql, /status = 'concluido'/);
    assert.match(sql, /AT TIME ZONE 'America\/Sao_Paulo'/);
    assert.match(sql, /\$1::date/);
    assert.match(sql, /pc\.preco::numeric \/ NULLIF\(pc\.quantidade, 0\)/);
    assert.match(sql, /m\.tipo = 'consumo'/);
    assert.match(sql, /est\.tipo = 'estorno'/);
});

test("consolida cortes, outros atendimentos e valor proporcional dos pacotes", () => {
    const resposta = consolidarRelatorio("2026-12-20", [
        { barbeiro_id: 1, barbeiro: "Carlos", atendimentos: 3, cortes: 2, usos_pacote: 1, precos_sem_historico: 1, valor_avulso: "70.00", valor_pacotes: "25.00" },
        { barbeiro_id: 2, barbeiro: "Pedro", atendimentos: 2, cortes: 2, usos_pacote: 0, precos_sem_historico: 0, valor_avulso: "80.00", valor_pacotes: "0.00" }
    ]);
    assert.deepEqual(resposta.total, {
        atendimentos: 5, cortes: 4, usos_pacote: 1, precos_sem_historico: 1,
        valor_avulso: "150.00", valor_pacotes: "25.00", valor_estimado: "175.00"
    });
    assert.equal(resposta.barbeiros[0].valor_estimado, "95.00");
    assert.equal(resposta.barbeiros[1].valor_estimado, "80.00");
});

test("dia sem serviços concluídos retorna totais zerados", () => {
    const resposta = consolidarRelatorio("2026-12-21", [
        { barbeiro_id: 1, barbeiro: "Carlos", atendimentos: 0, cortes: 0, usos_pacote: 0, precos_sem_historico: 0, valor_avulso: "0", valor_pacotes: "0" }
    ]);
    assert.equal(resposta.total.atendimentos, 0);
    assert.equal(resposta.total.valor_estimado, "0.00");
    assert.equal(resposta.barbeiros[0].valor_estimado, "0.00");
});

test("falha no banco não expõe SQL nem detalhes internos", async () => {
    const h = criarRotas({ query: async () => { throw new Error("segredo do banco"); } });
    const erroAnterior = console.error;
    console.error = () => {};
    try {
        const resposta = await h.chamar({ data: "2026-12-20" });
        assert.equal(resposta.status, 500);
        assert.doesNotMatch(resposta.payload.mensagem, /segredo/);
    } finally { console.error = erroAnterior; }
});
