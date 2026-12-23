"use strict";
const {DomainError,fail,id,int,text,bool,validDate,instant,localDate,localInstant,normalizeSchedule,slots,packageInput}=require("./domain");

function mountV11(app,{pool,autenticar,verificarAdmin,push,communication}){
    const route=fn=>async(req,res)=>{
        try{await fn(req,res);}
        catch(e){
            if(e instanceof DomainError)return res.status(e.status).json({mensagem:e.message});
            if(["23P01","23505","40001","40P01"].includes(e.code))return res.status(409).json({mensagem:"Conflito. Atualize os dados e tente novamente."});
            if(["23503","23514","22003","22P02"].includes(e.code))return res.status(400).json({mensagem:"Dados inválidos ou vinculados a outros registros."});
            console.error("V1.1:",e.code||e.name);
            return res.status(500).json({mensagem:"Não foi possível concluir a operação."});
        }
    };
    const tx=async fn=>{
        const db=await pool.connect();
        try{await db.query("BEGIN");await db.query("SELECT pg_advisory_xact_lock(110027)");const v=await fn(db);await db.query("COMMIT");return v;}
        catch(e){await db.query("ROLLBACK").catch(()=>{});throw e;}
        finally{db.release();}
    };
    const config=async db=>{
        const {rows:[c]}=await db.query("SELECT nome,intervalo_minutos,notificacoes_email FROM public.configuracoes_barbearia WHERE id=1");
        if(!c)fail(503,"Configuração indisponível.");
        const {rows:dias}=await db.query("SELECT * FROM public.horarios_funcionamento ORDER BY dia");
        return {...c,dias};
    };
    const actor=async(db,user)=>{
        const {rows:[a]}=await db.query("SELECT u.perfil,p.barbeiro_id,p.pode_agendar,p.pode_concluir FROM public.usuarios u LEFT JOIN public.permissoes_usuarios p ON p.usuario_id=u.id AND p.ativo LEFT JOIN public.barbeiros b ON b.id=p.barbeiro_id AND b.ativo WHERE u.id=$1 AND (u.perfil='admin' OR b.id IS NOT NULL)",[user]);
        if(!a)fail(403,"Acesso não autorizado.");
        return {...a,admin:a.perfil==="admin"};
    };
    const admin=(a)=>{if(!a.admin)fail(403,"Acesso exclusivo do administrador.");};
    const scoped=(a,barber,permission)=>{if(!a.admin&&(String(a.barbeiro_id)!==String(barber)||!a[permission]))fail(403,"Sem permissão para este atendimento.");};
    const availability=async(db,barber,service,date,now=Date.now(),ignoreAppointment=null)=>{
        const {rows:[svc]}=await db.query("SELECT s.duracao_minutos,s.preco FROM public.servicos s CROSS JOIN public.barbeiros b WHERE s.id=$1 AND s.ativo AND b.id=$2 AND b.ativo",[service,barber]);
        if(!svc)fail(404,"Serviço ou barbeiro indisponível.");
        const c=await config(db);
        const day=c.dias.find(d=>d.dia===new Date(date+"T12:00:00Z").getUTCDay());
        const start=localInstant(date,0),end=localInstant(date,1440);
        if(!start||!end)return {slots:[],duration:svc.duracao_minutos};
        const {rows:busy}=await db.query(`
            SELECT data_hora AS inicio,data_hora+duracao_minutos*interval '1 minute' AS fim
              FROM public.agendamentos WHERE barbeiro_id=$1 AND status='agendado'
                AND data_hora<$3 AND data_hora+duracao_minutos*interval '1 minute'>$2 AND ($4::bigint IS NULL OR id<>$4)
            UNION ALL SELECT inicio,fim FROM public.bloqueios_agenda
                WHERE (barbeiro_id IS NULL OR barbeiro_id=$1) AND inicio<$3 AND fim>$2`,[barber,start,end,ignoreAppointment]);
        return {slots:slots({date,day,step:c.intervalo_minutos,duration:svc.duracao_minutos,busy,now}),duration:svc.duracao_minutos,price:svc.preco};
    };
    const queue=async(db,appointment,kind,sendAt)=>{
        await db.query(`INSERT INTO public.notificacoes(agendamento_id,tipo,enviar_em)
            SELECT $1,$2,$3 FROM public.configuracoes_barbearia WHERE id=1 AND notificacoes_email
            ON CONFLICT(agendamento_id,tipo) DO NOTHING`,[appointment,kind,sendAt]);
    };
    const createBooking=async(db,user,body)=>{
        const barber=id(body.barbeiro_id),service=id(body.servico_id),when=instant(body.data_hora);
        const {slots:available,duration,price}=await availability(db,barber,service,localDate(when));
        if(!available.some(x=>new Date(x.data_hora).getTime()===when.getTime()))fail(409,"Horário indisponível. Escolha outro.");
        const {rows:[a]}=await db.query(`INSERT INTO public.agendamentos(usuario_id,barbeiro_id,servico_id,data_hora,duracao_minutos,preco_servico)
            VALUES($1,$2,$3,$4,$5,$6) RETURNING id,usuario_id,barbeiro_id,servico_id,data_hora,duracao_minutos,status,preco_servico`,[user,barber,service,when,duration,price]);
        await queue(db,a.id,"confirmacao",new Date());
        const reminder=new Date(when.getTime()-24*60*60000);
        if(reminder>Date.now())await queue(db,a.id,"lembrete",reminder);
        return a;
    };
    app.patch("/api/agendamentos/:id/reagendar",autenticar,route(async(req,res)=>{
        const appointment=id(req.params.id),when=instant(req.body?.data_hora),user=id(req.usuario.id);
        const updated=await tx(async db=>{
            const {rows:[old]}=await db.query("SELECT * FROM public.agendamentos WHERE id=$1 FOR UPDATE",[appointment]);
            if(!old||String(old.usuario_id)!==user)fail(404,"Agendamento não encontrado.");
            if(old.status!=="agendado"||new Date(old.data_hora)<=new Date())fail(409,"Este agendamento não pode ser alterado.");
            if(when<=new Date())fail(400,"Escolha um horário futuro.");
            const {slots:available}=await availability(db,old.barbeiro_id,old.servico_id,localDate(when),Date.now(),appointment);
            if(!available.some(x=>+new Date(x.data_hora)===+when))fail(409,"Horário indisponível. Escolha outro.");
            const {rows:[saved]}=await db.query("UPDATE public.agendamentos SET data_hora=$2 WHERE id=$1 RETURNING id,data_hora,status",[appointment,when]);
            await db.query("UPDATE public.notificacoes SET estado='cancelado',processamento_em=NULL WHERE agendamento_id=$1 AND tipo IN ('confirmacao','lembrete') AND estado IN ('pendente','processando')",[appointment]);
            await db.query("INSERT INTO public.notificacoes(agendamento_id,tipo,enviar_em) SELECT $1,'confirmacao',now() FROM public.configuracoes_barbearia WHERE id=1 AND notificacoes_email ON CONFLICT(agendamento_id,tipo) DO UPDATE SET estado='pendente',enviar_em=now(),tentativas=0,processamento_em=NULL",[appointment]);
            const reminder=new Date(when.getTime()-24*60*60000);
            if(reminder>Date.now())await db.query("INSERT INTO public.notificacoes(agendamento_id,tipo,enviar_em) SELECT $1,'lembrete',$2 FROM public.configuracoes_barbearia WHERE id=1 AND notificacoes_email ON CONFLICT(agendamento_id,tipo) DO UPDATE SET estado='pendente',enviar_em=EXCLUDED.enviar_em,tentativas=0,processamento_em=NULL",[appointment,reminder]);
            return saved;
        });
        res.json({mensagem:"Horário atualizado com sucesso.",agendamento:updated});
        void push?.enqueue(updated.id,"reagendamento");
    }));
    app.get("/api/v11/disponibilidade",route(async(req,res)=>{
        const r=await availability(pool,id(req.query.barbeiro_id),id(req.query.servico_id),validDate(req.query.data));
        res.json({horarios:r.slots});
    }));
    app.post("/api/agendamentos",autenticar,route(async(req,res)=>{
        const a=await tx(db=>createBooking(db,id(req.usuario.id),req.body||{}));
        res.status(201).json({mensagem:"Agendamento realizado com sucesso!",agendamento:a});
        void push?.enqueue(a.id,"novo");
    }));
    async function cancel(db,req,mode){
        const aid=id(req.params.id),uid=id(req.usuario.id);
        const {rows:[a]}=await db.query("SELECT * FROM public.agendamentos WHERE id=$1 FOR UPDATE",[aid]);
        if(!a)fail(404,"Agendamento não encontrado.");
        if(mode==="client"){if(String(a.usuario_id)!==uid)fail(404,"Agendamento não encontrado.");}
        else{const ac=await actor(db,uid);if(!ac.admin)scoped(ac,a.barbeiro_id,"pode_agendar");}
        if(a.status!=="agendado"||new Date(a.data_hora)<=new Date())fail(409,"Agendamento não pode ser cancelado.");
        await db.query("UPDATE public.agendamentos SET status='cancelado' WHERE id=$1",[aid]);
        await db.query("UPDATE public.notificacoes SET estado='cancelado' WHERE agendamento_id=$1 AND tipo IN ('confirmacao','lembrete') AND estado='pendente'",[aid]);
        await queue(db,aid,"cancelamento",new Date());
        return {id:aid,status:"cancelado"};
    }
    for(const [path,mode] of [["/api/agendamentos/:id/cancelar","client"],["/api/admin/agendamentos/:id/cancelar","admin"],["/api/v11/gestao/agendamentos/:id/cancelar","staff"]]){
        const middle=mode==="admin"?[autenticar,verificarAdmin]:[autenticar];
        app.patch(path,...middle,route(async(req,res)=>{
            const a=await tx(db=>cancel(db,req,mode));
            res.json({mensagem:"Agendamento cancelado com sucesso!",agendamento:a});
            void push?.enqueue(a.id,"cancelamento");
            void communication?.offerWaitlist(a.id);
        }));
    }
    // ----- INICIO - LISTA DE ESPERA DO CLIENTE -----
    app.get("/api/v11/me/lista-espera",autenticar,route(async(req,res)=>{
        if(!communication||!await communication.ready)fail(503,"Lista de espera indisponível.");
        const user=id(req.usuario.id);
        const {rows:[client]}=await pool.query("SELECT id FROM public.usuarios WHERE id=$1 AND perfil='cliente'",[user]);
        if(!client)fail(403,"A lista de espera está disponível para contas de cliente.");
        const {rows}=await pool.query("SELECT w.id,w.data_desejada,w.periodo,w.status,w.vaga_data_hora,w.oferta_expira_em,w.criado_em,s.nome AS servico,b.nome AS barbeiro,a.id AS agendamento_reservado,a.status AS agendamento_status FROM public.bilhalva_lista_espera w JOIN public.servicos s ON s.id=w.servico_id LEFT JOIN public.barbeiros b ON b.id=w.barbeiro_id LEFT JOIN public.agendamentos a ON a.id=w.vaga_agendamento_id AND w.status='reservado' WHERE w.usuario_id=$1 AND w.criado_em>now()-interval '90 days' AND w.status IN ('aguardando','avisado','reservado') ORDER BY CASE w.status WHEN 'avisado' THEN 0 WHEN 'aguardando' THEN 1 ELSE 2 END,w.data_desejada,w.criado_em DESC LIMIT 30",[user]);
        res.json({lista:rows});
    }));
    app.post("/api/v11/me/lista-espera",autenticar,route(async(req,res)=>{
        if(!communication||!await communication.ready)fail(503,"Lista de espera indisponível.");
        const user=id(req.usuario.id),body=req.body||{},service=id(body.servico_id),barber=body.barbeiro_id==null?null:id(body.barbeiro_id),date=validDate(body.data_desejada),period=text(body.periodo,20);
        if(!["manha","tarde","qualquer"].includes(period))fail(400,"Período inválido.");
        const today=localDate(new Date()),lastDay=localDate(new Date(Date.now()+60*24*60*60000));
        if(date<today||date>lastDay)fail(400,"Escolha uma data entre hoje e os próximos 60 dias.");
        const result=await tx(async db=>{
            const {rows:[client]}=await db.query("SELECT id FROM public.usuarios WHERE id=$1 AND perfil='cliente'",[user]);
            if(!client)fail(403,"A lista de espera está disponível para contas de cliente.");
            const {rowCount}=await db.query("SELECT 1 FROM public.servicos s WHERE s.id=$1 AND s.ativo AND ($2::bigint IS NULL OR EXISTS(SELECT 1 FROM public.barbeiros b WHERE b.id=$2 AND b.ativo))",[service,barber]);
            if(!rowCount)fail(404,"Serviço ou barbeiro indisponível.");
            try{return (await db.query("INSERT INTO public.bilhalva_lista_espera(usuario_id,servico_id,barbeiro_id,data_desejada,periodo) VALUES($1,$2,$3,$4,$5) RETURNING id,status,data_desejada,periodo",[user,service,barber,date,period])).rows[0];}
            catch(e){if(e.code==="23505")fail(409,"Você já está aguardando uma vaga para esta opção.");throw e;}
        });
        res.status(201).json({mensagem:"Pronto. Vamos avisar quando surgir uma vaga compatível.",solicitacao:result});
    }));
    app.delete("/api/v11/me/lista-espera/:id",autenticar,route(async(req,res)=>{
        if(!communication||!await communication.ready)fail(503,"Lista de espera indisponível.");
        const user=id(req.usuario.id),waitId=id(req.params.id);
        await tx(async db=>{
            const {rows:[entry]}=await db.query("SELECT id,status,vaga_agendamento_id FROM public.bilhalva_lista_espera WHERE id=$1 AND usuario_id=$2 FOR UPDATE",[waitId,user]);
            if(!entry)fail(404,"Solicitação não encontrada.");
            if(!["aguardando","avisado"].includes(entry.status))fail(409,"Esta solicitação já foi encerrada.");
            await db.query("UPDATE public.bilhalva_lista_espera SET status='cancelado',oferta_expira_em=NULL,atualizado_em=now() WHERE id=$1",[waitId]);
            if(entry.vaga_agendamento_id)await db.query("UPDATE public.push_fila pf SET estado='ignorado',processamento_em=NULL WHERE pf.usuario_id=$1 AND pf.agendamento_id=$2 AND pf.tipo='novo' AND pf.estado IN ('pendente','processando') AND EXISTS(SELECT 1 FROM public.agendamentos a WHERE a.id=pf.agendamento_id AND a.usuario_id<>$1)",[user,entry.vaga_agendamento_id]);
        });
        res.json({mensagem:"Você saiu da lista de espera."});
    }));
    app.post("/api/v11/me/lista-espera/:id/confirmar",autenticar,route(async(req,res)=>{
        if(!communication||!await communication.ready)fail(503,"Lista de espera indisponível.");
        const user=id(req.usuario.id),waitId=id(req.params.id);
        const created=await tx(async db=>{
            const {rows:[entry]}=await db.query("SELECT * FROM public.bilhalva_lista_espera WHERE id=$1 AND usuario_id=$2 FOR UPDATE",[waitId,user]);
            if(!entry||entry.status!=="avisado")fail(409,"Esta oferta não está mais disponível.");
            if(!entry.oferta_expira_em||new Date(entry.oferta_expira_em)<=new Date())fail(409,"O prazo desta vaga terminou. Confira se surgiu outra.");
            const {rows:[slot]}=await db.query("SELECT id,barbeiro_id,data_hora,status FROM public.agendamentos WHERE id=$1 FOR UPDATE",[entry.vaga_agendamento_id]);
            if(!slot||slot.status!=="cancelado"||+new Date(slot.data_hora)!==+new Date(entry.vaga_data_hora)||new Date(slot.data_hora)<=new Date())fail(409,"Esta vaga já não está disponível.");
            const booking=await createBooking(db,user,{servico_id:entry.servico_id,barbeiro_id:entry.barbeiro_id||slot.barbeiro_id,data_hora:new Date(slot.data_hora).toISOString()});
            await db.query("UPDATE public.bilhalva_lista_espera SET status='reservado',vaga_agendamento_id=$2,oferta_expira_em=NULL,atualizado_em=now() WHERE id=$1",[entry.id,booking.id]);
            await db.query("UPDATE public.push_fila pf SET estado='ignorado',processamento_em=NULL WHERE pf.agendamento_id=$1 AND pf.tipo='novo' AND pf.estado IN ('pendente','processando') AND EXISTS(SELECT 1 FROM public.agendamentos a WHERE a.id=pf.agendamento_id AND a.usuario_id<>pf.usuario_id)",[slot.id]);
            return booking;
        });
        res.status(201).json({mensagem:"Vaga confirmada! Seu agendamento está na sua agenda.",agendamento:created});
        void push?.enqueue(created.id,"novo");
    }));
    // ----- FIM - LISTA DE ESPERA DO CLIENTE -----
    app.get("/api/v11/gestao/me",autenticar,route(async(req,res)=>{
        res.json({acesso:await actor(pool,req.usuario.id)});
    }));
    app.get("/api/v11/admin/configuracao",autenticar,verificarAdmin,route(async(req,res)=>res.json(await config(pool))));
    app.put("/api/v11/admin/configuracao",autenticar,verificarAdmin,route(async(req,res)=>{
        const c=normalizeSchedule(req.body);
        await tx(async db=>{
            await db.query("UPDATE public.configuracoes_barbearia SET nome=$1,intervalo_minutos=$2,notificacoes_email=$3 WHERE id=1",[c.nome,c.intervalo_minutos,c.notificacoes_email]);
            for(const d of c.dias)await db.query("UPDATE public.horarios_funcionamento SET ativo=$2,abertura=$3,fechamento=$4,pausa_inicio=$5,pausa_fim=$6 WHERE dia=$1",[d.dia,d.ativo,d.abertura,d.fechamento,d.pausa_inicio,d.pausa_fim]);
            // Existing bookings are preserved; the configuration applies to new bookings.
            if(!c.notificacoes_email)await db.query("UPDATE public.notificacoes SET estado='cancelado' WHERE estado='pendente'");
        });
        res.json({mensagem:"Configuração salva. Agendamentos existentes foram preservados."});
    }));
    app.get("/api/v11/admin/bloqueios",autenticar,verificarAdmin,route(async(req,res)=>{
        const {rows}=await pool.query("SELECT id,barbeiro_id,inicio,fim,motivo FROM public.bloqueios_agenda WHERE fim>now() ORDER BY inicio LIMIT 200");
        res.json({bloqueios:rows});
    }));
    app.post("/api/v11/admin/bloqueios",autenticar,verificarAdmin,route(async(req,res)=>{
        const body=req.body||{},barber=body.barbeiro_id===null?null:id(body.barbeiro_id),start=instant(body.inicio),end=instant(body.fim),reason=text(body.motivo,150);
        if(end<=start||end<=new Date())fail(400,"Intervalo de bloqueio inválido.");
        const block=await tx(async db=>{
            const {rowCount}=await db.query(`SELECT 1 FROM public.agendamentos WHERE status='agendado' AND ($1::bigint IS NULL OR barbeiro_id=$1) AND data_hora<$3 AND data_hora+duracao_minutos*interval '1 minute'>$2 LIMIT 1`,[barber,start,end]);
            if(rowCount)fail(409,"Existem agendamentos neste intervalo. Resolva-os antes de bloquear.");
            return (await db.query("INSERT INTO public.bloqueios_agenda(barbeiro_id,inicio,fim,motivo) VALUES($1,$2,$3,$4) RETURNING *",[barber,start,end,reason])).rows[0];
        });
        res.status(201).json({bloqueio:block});
    }));
    app.delete("/api/v11/admin/bloqueios/:id",autenticar,verificarAdmin,route(async(req,res)=>{
        const key=id(req.params.id);
        await tx(async db=>{if(!(await db.query("DELETE FROM public.bloqueios_agenda WHERE id=$1",[key])).rowCount)fail(404,"Bloqueio não encontrado.");});
        res.json({mensagem:"Bloqueio removido."});
    }));
    app.get("/api/v11/admin/acessos",autenticar,verificarAdmin,route(async(req,res)=>{
        const {rows}=await pool.query("SELECT p.*,u.nome FROM public.permissoes_usuarios p JOIN public.usuarios u ON u.id=p.usuario_id ORDER BY u.nome");
        res.json({acessos:rows});
    }));
    app.put("/api/v11/admin/acessos/:id",autenticar,verificarAdmin,route(async(req,res)=>{
        const user=id(req.params.id),b=req.body||{},barber=id(b.barbeiro_id),active=bool(b.ativo),book=bool(b.pode_agendar),finish=bool(b.pode_concluir);
        await tx(async db=>{
            const {rowCount}=await db.query("SELECT 1 FROM public.usuarios WHERE id=$1 AND perfil='cliente'",[user]);
            if(!rowCount)fail(400,"Vincule uma conta comum existente, não uma conta administrativa.");
            await db.query(`INSERT INTO public.permissoes_usuarios(usuario_id,barbeiro_id,ativo,pode_agendar,pode_concluir) VALUES($1,$2,$3,$4,$5)
            ON CONFLICT(usuario_id) DO UPDATE SET barbeiro_id=excluded.barbeiro_id,ativo=excluded.ativo,pode_agendar=excluded.pode_agendar,pode_concluir=excluded.pode_concluir`,[user,barber,active,book,finish]);
        });
        res.json({mensagem:"Permissões atualizadas."});
    }));
    app.delete("/api/v11/admin/acessos/:id",autenticar,verificarAdmin,route(async(req,res)=>{
        await tx(db=>db.query("DELETE FROM public.permissoes_usuarios WHERE usuario_id=$1",[id(req.params.id)]));
        res.json({mensagem:"Acesso revogado."});
    }));
    app.get("/api/v11/gestao/clientes",autenticar,route(async(req,res)=>{
        const a=await actor(pool,req.usuario.id);
        if(!a.admin&&!a.pode_agendar)fail(403,"Sem permissão.");
        const q=text(req.query.q,100);
        if(q.length<2)fail(400,"Informe pelo menos dois caracteres.");
        const {rows}=await pool.query("SELECT id,nome FROM public.usuarios WHERE perfil='cliente' AND position(lower($1) in lower(nome))>0 ORDER BY nome LIMIT 20",[q]);
        res.json({clientes:rows});
    }));
    app.get("/api/v11/gestao/agendamentos",autenticar,route(async(req,res)=>{
        const a=await actor(pool,req.usuario.id),date=validDate(req.query.data),start=localInstant(date,0),end=localInstant(date,1440);
        const {rows}=await pool.query(`SELECT a.id,a.usuario_id,a.barbeiro_id,a.servico_id,a.data_hora,a.status,u.nome AS cliente,b.nome AS barbeiro,s.nome AS servico
            FROM public.agendamentos a JOIN public.usuarios u ON u.id=a.usuario_id JOIN public.barbeiros b ON b.id=a.barbeiro_id JOIN public.servicos s ON s.id=a.servico_id
            WHERE a.data_hora >= $1 AND a.data_hora < $2 AND ($3::bigint IS NULL OR a.barbeiro_id=$3) ORDER BY a.data_hora LIMIT 250`,[start,end,a.admin?null:a.barbeiro_id]);
        res.json({agendamentos:rows});
    }));
    app.post("/api/v11/gestao/agendamentos",autenticar,route(async(req,res)=>{
        const b=req.body||{},user=id(b.usuario_id);
        const created=await tx(async db=>{
            const a=await actor(db,req.usuario.id);scoped(a,id(b.barbeiro_id),"pode_agendar");
            if(!(await db.query("SELECT 1 FROM public.usuarios WHERE id=$1 AND perfil='cliente'",[user])).rowCount)fail(404,"Cliente não encontrado.");
            return createBooking(db,user,b);
        });
        res.status(201).json({agendamento:created});
        void push?.enqueue(created.id,"novo");
    }));
    app.get("/api/v11/admin/pacotes",autenticar,verificarAdmin,route(async(req,res)=>{
        const {rows}=await pool.query("SELECT * FROM public.pacotes ORDER BY nome,id");
        res.json({pacotes:rows});
    }));
    for(const method of ["post","put"]){
        app[method](method==="post"?"/api/v11/admin/pacotes":"/api/v11/admin/pacotes/:id",autenticar,verificarAdmin,route(async(req,res)=>{
            const b=packageInput(req.body||{}),values=[b.nome,b.quantidade,b.preco,b.validade_dias,b.servico_id,b.ativo];
            const result=method==="post"?await pool.query("INSERT INTO public.pacotes(nome,quantidade,preco,validade_dias,servico_id,ativo) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",values):await pool.query("UPDATE public.pacotes SET nome=$1,quantidade=$2,preco=$3,validade_dias=$4,servico_id=$5,ativo=$6 WHERE id=$7 RETURNING *",[...values,id(req.params.id)]);
            if(!result.rowCount)fail(404,"Pacote não encontrado.");
            res.status(method==="post"?201:200).json({pacote:result.rows[0]});
        }));
    }
    const balances=async(db,user)=>(await db.query(`SELECT pc.id,pc.nome,pc.quantidade,pc.preco,pc.servico_id,pc.adquirido_em,pc.expira_em,
        (pc.quantidade-COALESCE(sum(CASE m.tipo WHEN 'consumo' THEN 1 WHEN 'estorno' THEN -1 ELSE 0 END),0))::int AS saldo
        FROM public.pacotes_clientes pc LEFT JOIN public.movimentos_pacote m ON m.pacote_cliente_id=pc.id
        WHERE pc.usuario_id=$1 GROUP BY pc.id ORDER BY pc.adquirido_em DESC`,[user])).rows;
    app.get("/api/v11/me/pacotes",autenticar,route(async(req,res)=>res.json({pacotes:await balances(pool,req.usuario.id)})));
    app.get("/api/v11/admin/clientes/:id/pacotes",autenticar,verificarAdmin,route(async(req,res)=>res.json({pacotes:await balances(pool,id(req.params.id))})));
    app.post("/api/v11/admin/clientes/:id/pacotes",autenticar,verificarAdmin,route(async(req,res)=>{
        const user=id(req.params.id),pkg=id(req.body?.pacote_id),key=req.body?.chave;
        if(typeof key!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key))fail(400,"Chave de operação inválida.");
        const result=await tx(async db=>{
            const old=(await db.query("SELECT id,usuario_id,pacote_id FROM public.pacotes_clientes WHERE chave=$1",[key])).rows[0];
            if(old){if(String(old.usuario_id)!==user||String(old.pacote_id)!==pkg)fail(409,"Chave já utilizada.");return old;}
            const r=await db.query(`INSERT INTO public.pacotes_clientes(pacote_id,usuario_id,nome,quantidade,preco,servico_id,expira_em,chave)
            SELECT p.id,u.id,p.nome,p.quantidade,p.preco,p.servico_id,CASE WHEN p.validade_dias IS NOT NULL THEN now()+p.validade_dias*interval '1 day' END,$3
            FROM public.pacotes p CROSS JOIN public.usuarios u WHERE p.id=$1 AND p.ativo AND u.id=$2 AND u.perfil='cliente' RETURNING id`,[pkg,user,key]);
            if(!r.rowCount)fail(404,"Pacote ou cliente indisponível.");
            return r.rows[0];
        });
        res.status(201).json({pacote_cliente:result});
    }));
    app.get("/api/v11/gestao/agendamentos/:id/pacotes",autenticar,route(async(req,res)=>{
        const a=await actor(pool,req.usuario.id),ap=(await pool.query("SELECT usuario_id,barbeiro_id,servico_id FROM public.agendamentos WHERE id=$1",[id(req.params.id)])).rows[0];
        if(!ap)fail(404,"Agendamento não encontrado.");scoped(a,ap.barbeiro_id,"pode_concluir");
        const packs=(await balances(pool,ap.usuario_id)).filter(p=>p.saldo>0&&(!p.expira_em||new Date(p.expira_em)>new Date())&&(!p.servico_id||String(p.servico_id)===String(ap.servico_id)));
        res.json({pacotes:packs.map(({id,nome,saldo})=>({id,nome,saldo}))});
    }));
    app.patch("/api/v11/gestao/agendamentos/:id/concluir",autenticar,route(async(req,res)=>{
        const aid=id(req.params.id),pid=req.body?.pacote_cliente_id==null?null:id(req.body.pacote_cliente_id);
        await tx(async db=>{
            const actorData=await actor(db,req.usuario.id);
            const ap=(await db.query("SELECT * FROM public.agendamentos WHERE id=$1 FOR UPDATE",[aid])).rows[0];
            if(!ap)fail(404,"Agendamento não encontrado.");scoped(actorData,ap.barbeiro_id,"pode_concluir");
            if(ap.status!=="agendado"||new Date(ap.data_hora)>new Date())fail(409,"Atendimento não pode ser concluído.");
            if(pid){
                const p=(await db.query("SELECT * FROM public.pacotes_clientes WHERE id=$1 FOR UPDATE",[pid])).rows[0];
                if(!p||String(p.usuario_id)!==String(ap.usuario_id)||(p.servico_id&&String(p.servico_id)!==String(ap.servico_id))||(p.expira_em&&new Date(p.expira_em)<=new Date()))fail(400,"Pacote não é válido para este atendimento.");
                const bal=(await balances(db,ap.usuario_id)).find(x=>String(x.id)===pid);
                if(!bal||bal.saldo<=0)fail(409,"Pacote sem saldo.");
                await db.query("INSERT INTO public.movimentos_pacote(pacote_cliente_id,agendamento_id,operador_id,tipo) VALUES($1,$2,$3,'consumo')",[pid,aid,req.usuario.id]);
            }
            await db.query("UPDATE public.agendamentos SET status='concluido' WHERE id=$1",[aid]);
            await db.query("UPDATE public.notificacoes SET estado='cancelado' WHERE agendamento_id=$1 AND tipo='lembrete' AND estado='pendente'",[aid]);
        });
        res.json({mensagem:"Atendimento concluído."});
    }));
    app.post("/api/v11/admin/agendamentos/:id/estornar",autenticar,verificarAdmin,route(async(req,res)=>{
        await tx(async db=>{
            const aid=id(req.params.id);
            const r=await db.query(`INSERT INTO public.movimentos_pacote(pacote_cliente_id,agendamento_id,operador_id,tipo)
                SELECT pacote_cliente_id,agendamento_id,$2,'estorno' FROM public.movimentos_pacote WHERE agendamento_id=$1 AND tipo='consumo'
                ON CONFLICT(agendamento_id,tipo) DO NOTHING RETURNING id`,[aid,req.usuario.id]);
            if(!r.rowCount)fail(409,"Não há consumo a estornar ou o estorno já existe.");
        });
        res.json({mensagem:"Crédito estornado; o histórico do atendimento foi preservado."});
    }));
    app.get("/api/v11/admin/notificacoes",autenticar,verificarAdmin,route(async(req,res)=>{
        const {rows}=await pool.query("SELECT estado,count(*)::int AS quantidade FROM public.notificacoes GROUP BY estado ORDER BY estado");
        res.json({resumo:rows,envio_automatico:process.env.V11_NOTIFICATIONS_ENABLED==="true"});
    }));
}
module.exports={mountV11};
