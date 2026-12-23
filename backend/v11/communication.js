"use strict";
const {localDate,localInstant,slots}=require("./domain");
function mountCommunication(app,{pool,autenticar,verificarAdmin,push}) {
    const ready=(async()=>{
        await pool.query("CREATE TABLE IF NOT EXISTS public.bilhalva_lista_espera (id bigserial PRIMARY KEY, usuario_id bigint NOT NULL REFERENCES public.usuarios(id) ON DELETE CASCADE, servico_id bigint NOT NULL REFERENCES public.servicos(id), barbeiro_id bigint REFERENCES public.barbeiros(id), data_desejada date NOT NULL, periodo text NOT NULL CHECK(periodo IN ('manha','tarde','qualquer')), status text NOT NULL DEFAULT 'aguardando' CHECK(status IN ('aguardando','avisado','reservado','cancelado','expirado')), vaga_agendamento_id bigint REFERENCES public.agendamentos(id) ON DELETE SET NULL, vaga_data_hora timestamptz, oferta_expira_em timestamptz, criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now())");
        await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS bilhalva_lista_espera_aberta ON public.bilhalva_lista_espera(usuario_id,servico_id,COALESCE(barbeiro_id,0),data_desejada,periodo) WHERE status IN ('aguardando','avisado')");
        return true;
    })().catch(e=>{console.error("Schema de comunicação indisponível:",e.code||e.name);return false;});
    const availableSlot=async(db,barber,service,date,when)=>{
        const {rows:[svc]}=await db.query("SELECT s.duracao_minutos FROM public.servicos s JOIN public.barbeiros b ON b.id=$2 AND b.ativo WHERE s.id=$1 AND s.ativo",[service,barber]);
        const {rows:[config]}=await db.query("SELECT intervalo_minutos FROM public.configuracoes_barbearia WHERE id=1");
        const {rows:days}=await db.query("SELECT * FROM public.horarios_funcionamento");
        const day=days.find(x=>Number(x.dia)===new Date(date+"T12:00:00Z").getUTCDay());
        if(!svc||!config||!day?.ativo)return false;
        const start=localInstant(date,0),end=localInstant(date,1440);
        if(!start||!end)return false;
        const {rows:busy}=await db.query("SELECT data_hora AS inicio,data_hora+duracao_minutos*interval '1 minute' AS fim FROM public.agendamentos WHERE barbeiro_id=$1 AND status='agendado' AND data_hora<$3 AND data_hora+duracao_minutos*interval '1 minute'>$2 UNION ALL SELECT inicio,fim FROM public.bloqueios_agenda WHERE (barbeiro_id IS NULL OR barbeiro_id=$1) AND inicio<$3 AND fim>$2",[barber,start,end]);
        return slots({date,day,step:config.intervalo_minutos,duration:svc.duracao_minutos,busy,now:Date.now()}).some(x=>+new Date(x.data_hora)===+new Date(when));
    };
    async function offerWaitlist(cancelledId) {
        if(!await ready)return;
        let offered=null;
        const db=await pool.connect();
        try {
            await db.query("BEGIN");await db.query("SELECT pg_advisory_xact_lock(110027)");
            const {rows:[booking]}=await db.query("SELECT id,barbeiro_id,data_hora,status FROM public.agendamentos WHERE id=$1 FOR UPDATE",[cancelledId]);
            if(!booking||booking.status!=="cancelado"||new Date(booking.data_hora)<=new Date()){await db.query("ROLLBACK");return;}
            const date=localDate(new Date(booking.data_hora));
            const part=new Intl.DateTimeFormat("en-US",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(booking.data_hora));
            const minute=Number(part.find(x=>x.type==="hour").value)*60+Number(part.find(x=>x.type==="minute").value);
            const {rows:waiting}=await db.query("SELECT w.* FROM public.bilhalva_lista_espera w JOIN public.servicos s ON s.id=w.servico_id WHERE w.status='aguardando' AND w.data_desejada=$1 AND (w.barbeiro_id IS NULL OR w.barbeiro_id=$2) AND (w.periodo='qualquer' OR (w.periodo='manha' AND $3<720) OR (w.periodo='tarde' AND $3>=720)) AND NOT EXISTS (SELECT 1 FROM public.agendamentos a WHERE a.usuario_id=w.usuario_id AND a.status='agendado' AND a.data_hora<$4+s.duracao_minutos*interval '1 minute' AND a.data_hora+a.duracao_minutos*interval '1 minute'>$4) ORDER BY w.atualizado_em,w.id FOR UPDATE OF w",[date,booking.barbeiro_id,minute,booking.data_hora]);
            for(const item of waiting) {
                const barber=item.barbeiro_id||booking.barbeiro_id;
                if(!await availableSlot(db,barber,item.servico_id,date,booking.data_hora))continue;
                const result=await db.query("UPDATE public.bilhalva_lista_espera SET status='avisado',vaga_agendamento_id=$2,vaga_data_hora=$3,oferta_expira_em=now()+interval '10 minutes',atualizado_em=now() WHERE id=$1 AND status='aguardando' RETURNING id,usuario_id,vaga_data_hora",[item.id,booking.id,booking.data_hora]);
                offered=result.rows[0]||null;
                if(offered)break;
            }
            await db.query("COMMIT");
        } catch(e) {await db.query("ROLLBACK").catch(()=>{});console.error("Oferta de lista de espera:",e.code||e.name);}
        finally {db.release();}
        if(offered)void push?.enqueueWaitlist(offered.usuario_id,cancelledId,offered.vaga_data_hora);
        return offered;
    }
    async function expireOffers(){
        if(!await ready)return;
        try {
            const {rows}=await pool.query("UPDATE public.bilhalva_lista_espera SET status='aguardando',oferta_expira_em=NULL,atualizado_em=now() WHERE status='avisado' AND oferta_expira_em<=now() AND vaga_data_hora>now() RETURNING vaga_agendamento_id");
            for(const row of rows)if(row.vaga_agendamento_id)void offerWaitlist(row.vaga_agendamento_id);
            await pool.query("UPDATE public.bilhalva_lista_espera SET status='expirado',atualizado_em=now() WHERE status='aguardando' AND data_desejada<((now() AT TIME ZONE 'America/Sao_Paulo')::date)");
        } catch(e) {console.error("Expiração da lista de espera:",e.code||e.name);}
    }
    const timer=setInterval(expireOffers,60000);timer.unref();
    app.get("/api/v11/admin/comunicacao/lista-espera",autenticar,verificarAdmin,async(req,res)=>{
        res.set("Cache-Control","private, no-store");
        if(!await ready)return res.status(503).json({mensagem:"Lista de espera indisponível."});
        try {
            const {rows}=await pool.query("SELECT w.id,w.data_desejada,w.periodo,w.status,w.vaga_data_hora,w.oferta_expira_em,w.criado_em,u.nome,u.whatsapp,s.nome AS servico,b.nome AS barbeiro FROM public.bilhalva_lista_espera w JOIN public.usuarios u ON u.id=w.usuario_id JOIN public.servicos s ON s.id=w.servico_id LEFT JOIN public.barbeiros b ON b.id=w.barbeiro_id WHERE w.status IN ('aguardando','avisado') ORDER BY w.data_desejada,w.criado_em LIMIT 200");
            res.json({lista:rows});
        } catch(e) {console.error("Lista de espera admin:",e.code||e.name);res.status(500).json({mensagem:"Não foi possível consultar a lista de espera."});}
    });
    app.get("/api/v11/admin/comunicacao/retorno",autenticar,verificarAdmin,async(req,res)=>{
        res.set("Cache-Control","private, no-store");
        const dias=Number(req.query.dias||30);
        if(!Number.isInteger(dias)||dias<14||dias>180)return res.status(400).json({mensagem:"Use um intervalo entre 14 e 180 dias."});
        try {
            const {rows}=await pool.query("WITH visitas AS (SELECT usuario_id,MAX(data_hora) FILTER (WHERE status='concluido') AS ultima_visita,COUNT(*) FILTER (WHERE status='concluido')::int AS atendimentos FROM public.agendamentos GROUP BY usuario_id) SELECT u.id,u.nome,u.whatsapp,v.ultima_visita,v.atendimentos,floor(extract(epoch FROM (now()-v.ultima_visita))/86400)::int AS dias_sem_voltar FROM visitas v JOIN public.usuarios u ON u.id=v.usuario_id WHERE u.perfil='cliente' AND v.ultima_visita<now()-($1::int*interval '1 day') AND NOT EXISTS (SELECT 1 FROM public.agendamentos a WHERE a.usuario_id=u.id AND a.status='agendado' AND a.data_hora>now()) ORDER BY v.ultima_visita ASC LIMIT 200",[dias]);
            res.json({dias,clientes:rows});
        } catch(e) {console.error("Comunicação de retorno:",e.code||e.name);res.status(500).json({mensagem:"Não foi possível consultar clientes para retorno."});}
    });
    app.get("/api/v11/admin/comunicacao/envios",autenticar,verificarAdmin,async(req,res)=>{
        res.set("Cache-Control","private, no-store");
        try {
            const {rows}=await pool.query("SELECT canal,id,tipo,status,enviar_em,cliente,servico,data_hora FROM (SELECT 'E-mail'::text AS canal,n.id::text AS id,n.tipo::text AS tipo,n.estado::text AS status,n.enviar_em,u.nome AS cliente,s.nome AS servico,a.data_hora FROM public.notificacoes n JOIN public.agendamentos a ON a.id=n.agendamento_id JOIN public.usuarios u ON u.id=a.usuario_id JOIN public.servicos s ON s.id=a.servico_id UNION ALL SELECT 'Push'::text,pf.id::text,CASE WHEN pf.tipo='novo' AND pf.usuario_id<>a.usuario_id THEN 'vaga_lista'::text ELSE pf.tipo::text END,pf.estado::text,pf.enviar_em,u.nome,s.nome,a.data_hora FROM public.push_fila pf JOIN public.agendamentos a ON a.id=pf.agendamento_id JOIN public.usuarios u ON u.id=pf.usuario_id JOIN public.servicos s ON s.id=a.servico_id) q ORDER BY enviar_em DESC,id DESC LIMIT 150");
            res.json({envios:rows});
        } catch(e) {console.error("Histórico de comunicação:",e.code||e.name);res.status(500).json({mensagem:"Não foi possível consultar os envios."});}
    });
    app.get("/api/v11/me/avisos",autenticar,async(req,res)=>{
        res.set("Cache-Control","private, no-store");
        try {
            const {rows}=await pool.query("SELECT a.id,a.data_hora,a.status,a.duracao_minutos,s.nome AS servico,COALESCE(a.preco_servico,s.preco) AS preco,b.nome AS barbeiro FROM public.agendamentos a JOIN public.servicos s ON s.id=a.servico_id JOIN public.barbeiros b ON b.id=a.barbeiro_id WHERE a.usuario_id=$1 AND ((a.status='agendado' AND a.data_hora>now()) OR (a.status IN ('cancelado','concluido') AND a.data_hora>now()-interval '90 days')) ORDER BY CASE WHEN a.status='agendado' THEN 0 ELSE 1 END,a.data_hora ASC LIMIT 30",[req.usuario.id]);
            res.json({avisos:rows});
        } catch(e) {console.error("Avisos do cliente:",e.code||e.name);res.status(500).json({mensagem:"Não foi possível consultar as atualizações."});}
    });
    return {ready,offerWaitlist};
}
module.exports={mountCommunication};
