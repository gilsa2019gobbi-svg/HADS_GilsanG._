"use strict";
const {id,fail,validDate,localInstant}=require("./domain");

function mountAttendance(app,{pool,autenticar,verificarAdmin,route,tx,actor,scoped}){
    // Recuperação no início do processo e redundância para instalações sem pg_cron.
    let running=false,ready=false;
    async function closeDue(){
        if(running)return;
        running=true;
        try{
            await pool.query("SELECT bilhalva.finalizar()");
            if(!ready){console.log("Bilhalva: automação de atendimentos disponível.");ready=true;}
        }
        catch(e){console.error("Conclusão automática:",e.code||e.name);}
        finally{running=false;}
    }
    if(pool){
        void closeDue();
        setInterval(closeDue,30000).unref();
    }

    app.get("/api/v11/gestao/agendamentos",autenticar,route(async(req,res)=>{
        const a=await actor(pool,req.usuario.id),date=validDate(req.query.data);
        const mine=req.query.escopo==="minha";
        if(mine&&!a.barbeiro_id)fail(409,"Sua agenda está indisponível. Atualize o painel.");
        const {rows}=await pool.query(`SELECT a.id,a.data_hora,a.status,u.nome AS cliente,b.nome AS barbeiro,
            s.nome AS servico,a.duracao_minutos,now()>=a.data_hora AS iniciou,
            now()>=a.data_hora+a.duracao_minutos*interval '1 minute' AS terminou,
            m.id AS consumo, p.nome AS pacote, r.id AS recebimento,coalesce(a.preco_servico,s.preco) AS valor
            FROM public.agendamentos a JOIN public.usuarios u ON u.id=a.usuario_id
            JOIN public.servicos s ON s.id=a.servico_id JOIN public.barbeiros b ON b.id=a.barbeiro_id
            LEFT JOIN bilhalva.consumos m ON m.agendamento_id=a.id
            LEFT JOIN public.pacotes_clientes p ON p.id=m.pacote_cliente_id
            LEFT JOIN bilhalva.recebimentos r ON r.agendamento_id=a.id AND r.anulado_em IS NULL
            WHERE a.data_hora >= $1 AND a.data_hora < $2 AND ($3::bigint IS NULL OR a.barbeiro_id=$3)
            ORDER BY a.data_hora,b.nome,a.id`,[localInstant(date,0),localInstant(date,1440),a.admin&&!mine?null:a.barbeiro_id]);
        if(!a.admin)for(const row of rows){delete row.recebimento;delete row.valor;delete row.consumo;}
        res.set("Cache-Control","private, no-store").json({agendamentos:rows,acesso:a});
    }));
    app.patch("/api/v11/gestao/agendamentos/:id/correcao",autenticar,route(async(req,res)=>{
        const key=id(req.params.id),user=id(req.usuario.id),status=req.body?.status;
        if(!["falta","concluido","cancelado"].includes(status))fail(400,"Correção inválida.");
        await tx(async db=>{
            const ac=await actor(db,user);
            const {rows:[a]}=await db.query("SELECT barbeiro_id,status FROM public.agendamentos WHERE id=$1 FOR UPDATE",[key]);
            if(!a)fail(404,"Horário não encontrado.");
            scoped(ac,a.barbeiro_id,"pode_concluir");
            if(status==="cancelado"&&!ac.admin)fail(403,"Apenas o administrador pode corrigir cancelamentos.");
            if(a.status!==req.body.anterior || (status==="concluido" && a.status!=="falta"))
                fail(409,"O atendimento mudou. Consulte a agenda novamente.");
            const {rows:[r]}=await db.query("SELECT bilhalva.registrar($1,$2,$3) AS ok",[key,status,user]);
            if(!r.ok)fail(409,"Este horário não permite essa correção.");
        });
        res.json({mensagem:"Atendimento corrigido."});
    }));
    app.post("/api/v11/admin/agendamentos/:id/estornar",autenticar,verificarAdmin,route(async(req,res)=>{
        const key=id(req.params.id),user=id(req.usuario.id),move=id(req.body?.consumo);
        await tx(async db=>{
            const r=await db.query(`INSERT INTO public.movimentos_pacote(pacote_cliente_id,agendamento_id,operador_id,tipo,ciclo)
                SELECT m.pacote_cliente_id,m.agendamento_id,$2,'estorno',m.ciclo FROM bilhalva.consumos m
                JOIN public.agendamentos a ON a.id=m.agendamento_id WHERE m.agendamento_id=$1 AND m.id=$3 AND a.status='concluido'`,[key,user,move]);
            if(!r.rowCount)fail(409,"Não há crédito a estornar.");
        });
        res.json({mensagem:"Crédito devolvido. O serviço passou a ser avulso."});
    }));
    // Apenas confirmação explícita, pelo valor do cadastro no servidor.
    app.post("/api/v11/admin/recebimentos/:origem/:id",autenticar,verificarAdmin,route(async(req,res)=>{
        const key=id(req.params.id),user=id(req.usuario.id),kind=req.params.origem;
        if(!["pacote","servico"].includes(kind))fail(400,"Origem inválida.");
        const row=await tx(async db=>{
            const result=await db.query(kind==="pacote"?
                `INSERT INTO bilhalva.recebimentos(pacote_cliente_id,valor,operador_id)
                 SELECT id,preco,$2 FROM public.pacotes_clientes WHERE id=$1 AND preco>0 RETURNING id`:
                `INSERT INTO bilhalva.recebimentos(agendamento_id,valor,operador_id)
                 SELECT a.id,coalesce(a.preco_servico,s.preco),$2 FROM public.agendamentos a
                 JOIN public.servicos s ON s.id=a.servico_id WHERE a.id=$1 AND a.status='concluido'
                 AND coalesce(a.preco_servico,s.preco)>0 AND NOT EXISTS(SELECT FROM bilhalva.consumos WHERE agendamento_id=a.id)
                 RETURNING id`,[key,user]);
            if(!result.rowCount)fail(409,"Não há cobrança avulsa disponível.");
            return result.rows[0];
        });
        res.status(201).json(row);
    }));
    app.patch("/api/v11/admin/recebimentos/:id/anular",autenticar,verificarAdmin,route(async(req,res)=>{
        await tx(async db=>{
            const r=await db.query("UPDATE bilhalva.recebimentos SET anulado_em=now(),anulado_por=$2 WHERE id=$1 AND anulado_em IS NULL",[id(req.params.id),id(req.usuario.id)]);
            if(!r.rowCount)fail(409,"Recebimento já anulado ou inexistente.");
        });
        res.json({mensagem:"Registro anulado."});
    }));
}
module.exports={mountAttendance};
