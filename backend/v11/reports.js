"use strict";
const { validDate } = require("./domain");

// ----- INICIO - CONSULTA DE RELATORIO DIARIO -----
// Os valores por pacote representam a parcela proporcional do pacote utilizado,
// nao um novo recebimento em dinheiro no dia do atendimento.
const BASE = `
    SELECT a.id, a.data_hora, a.status,a.duracao_minutos,
           a.barbeiro_id,
           s.nome AS nome_servico,
           (uso.pacote_cliente_id IS NOT NULL) AS usa_pacote,
           (a.preco_servico IS NULL AND uso.pacote_cliente_id IS NULL) AS preco_sem_historico,
           CASE WHEN uso.pacote_cliente_id IS NOT NULL
                THEN ROUND(pc.preco * uso.ordem / NULLIF(pc.quantidade, 0), 2)
                   - ROUND(pc.preco * (uso.ordem-1) / NULLIF(pc.quantidade, 0), 2)
                ELSE COALESCE(a.preco_servico, s.preco)::numeric
           END AS valor_estimado
    FROM public.agendamentos a
    JOIN public.servicos s ON s.id = a.servico_id
    LEFT JOIN bilhalva.consumos uso ON uso.agendamento_id=a.id
    LEFT JOIN public.pacotes_clientes pc ON pc.id = uso.pacote_cliente_id
`;
const RELATORIO_SQL = `
WITH atendimentos_dia AS (
${BASE}
    WHERE a.status = 'concluido'
      AND a.data_hora >= ($1::date::timestamp AT TIME ZONE 'America/Sao_Paulo')
      AND a.data_hora < (($1::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
)
SELECT b.id AS barbeiro_id, b.nome AS barbeiro,
       COUNT(d.id)::int AS atendimentos,
       COUNT(d.id) FILTER (WHERE d.nome_servico ILIKE '%corte%')::int AS cortes,
       COUNT(d.id) FILTER (WHERE d.usa_pacote)::int AS usos_pacote,
       COUNT(d.id) FILTER (WHERE d.preco_sem_historico)::int AS precos_sem_historico,
       COALESCE(SUM(d.valor_estimado) FILTER (WHERE NOT d.usa_pacote), 0)::numeric(14,2) AS valor_avulso,
       COALESCE(SUM(d.valor_estimado) FILTER (WHERE d.usa_pacote), 0)::numeric(14,2) AS valor_pacotes
FROM public.barbeiros b
LEFT JOIN atendimentos_dia d ON d.barbeiro_id = b.id
GROUP BY b.id, b.nome, b.ativo
HAVING b.ativo OR COUNT(d.id) > 0
ORDER BY COUNT(d.id) DESC, b.nome ASC;
`;
// ----- FIM - CONSULTA DE RELATORIO DIARIO -----

function centavos(valor) {
    const numero = Number(valor || 0);
    if (!Number.isFinite(numero) || numero < 0 || !Number.isSafeInteger(Math.round(numero * 100))) {
        throw new Error("Valor monetário inválido no relatório.");
    }
    return Math.round(numero * 100);
}
const reais = valorEmCentavos => (valorEmCentavos / 100).toFixed(2);

function consolidarRelatorio(data, registros) {
    const totais = { atendimentos: 0, cortes: 0, usos_pacote: 0, precos_sem_historico: 0, avulso: 0, pacotes: 0 };
    const barbeiros = registros.map(row => {
        const atendimentos = Number(row.atendimentos);
        const cortes = Number(row.cortes);
        const usosPacote = Number(row.usos_pacote);
        const precosSemHistorico = Number(row.precos_sem_historico);
        const avulso = centavos(row.valor_avulso);
        const pacotes = centavos(row.valor_pacotes);
        totais.atendimentos += atendimentos;
        totais.cortes += cortes;
        totais.usos_pacote += usosPacote;
        totais.precos_sem_historico += precosSemHistorico;
        totais.avulso += avulso;
        totais.pacotes += pacotes;
        return {
            barbeiro_id: row.barbeiro_id, barbeiro: row.barbeiro,
            atendimentos, cortes, usos_pacote: usosPacote,
            valor_avulso: reais(avulso), valor_pacotes: reais(pacotes),
            valor_estimado: reais(avulso + pacotes)
        };
    });
    return {
        data, fuso_horario: "America/Sao_Paulo",
        total: {
            atendimentos: totais.atendimentos,
            cortes: totais.cortes,
            usos_pacote: totais.usos_pacote,
            precos_sem_historico: totais.precos_sem_historico,
            valor_avulso: reais(totais.avulso),
            valor_pacotes: reais(totais.pacotes),
            valor_estimado: reais(totais.avulso + totais.pacotes)
        },
        barbeiros
    };
}

function mountReports(app, { pool, autenticar, verificarAdmin }) {
    const {mountPeriod,range,readPeriod}=require("./period");
    mountPeriod(app,{pool,autenticar,verificarAdmin,BASE,centavos});
    // Conferir as consultas no início sem registrar dados dos clientes.
    if(pool) {
        const data=require("./domain").localDate(new Date());
        readPeriod(range({periodo:"mes",data}),{pool,BASE,centavos})
            .then(()=>console.log("Bilhalva: consulta mensal, pacotes e caixa disponíveis."))
            .catch(e=>console.error("Bilhalva: verificação mensal falhou",e.code||e.name));
    }
    // ----- INICIO - API ADMINISTRATIVA DE RELATORIOS -----
    app.get("/api/admin/relatorios/diario", autenticar, verificarAdmin, async (req, res) => {
        let data;
        try { data = validDate(req.query?.data); }
        catch { return res.status(400).json({ mensagem: "Informe uma data válida (AAAA-MM-DD)." }); }

        try {
            const { rows } = await pool.query(RELATORIO_SQL, [data]);
            const report=consolidarRelatorio(data,rows);
            const cash=await require("./period").receipts(pool,data,data,centavos);
            report.total.recebido=reais(cash.paid);
            return res.status(200).json(report);
        } catch (erro) {
            console.error("Erro ao gerar relatório diário:", erro.code || erro.name);
            return res.status(500).json({ mensagem: "Não foi possível consultar o relatório." });
        }
    });
    // ----- FIM - API ADMINISTRATIVA DE RELATORIOS -----
}

module.exports = { mountReports, consolidarRelatorio, RELATORIO_SQL };
