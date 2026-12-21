"use strict";
const fmt=d=>new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}).format(new Date(d));
function notificationMessage(row,recipient,from){
    const labels={confirmacao:"Agendamento confirmado",lembrete:"Lembrete de atendimento",cancelamento:"Agendamento cancelado"};
    return {from,to:recipient,subject:labels[row.tipo],
        messageId:"<msbarbearia-v11-"+row.id+"@msbarbearia.local>",
        text:labels[row.tipo]+"\nAtendimento: "+fmt(row.data_hora)+"\nServiço: "+row.servico+"\nBarbeiro: "+row.barbeiro+"\nBarbearia Bilhalva"};
}
function canSend(row){
    return row.notificacoes_email===true &&
      (row.tipo==="cancelamento"?row.status==="cancelado":row.status==="agendado"&&new Date(row.data_hora)>new Date());
}
function startNotifications({pool,createTransport,env=process.env}){
    if(env.V11_NOTIFICATIONS_ENABLED!=="true")return null;
    const from=env.SMTP_FROM||env.SMTP_USER;
    if(!from)throw new Error("Configure remetente SMTP para notificações V1.1.");
    const transport=createTransport();
    let running=false;
    async function tick(){
        if(running)return;running=true;
        try{
            // Reclaim interrupted jobs after ten minutes. SMTP has no exactly-once guarantee.
            await pool.query(`UPDATE public.notificacoes SET estado=CASE WHEN tentativas>=3 THEN 'falha' ELSE 'pendente' END,processamento_em=NULL
                WHERE estado='processando' AND processamento_em<now()-interval '10 minutes'`);
            const {rows:[job]}=await pool.query(`WITH pick AS (
              SELECT id FROM public.notificacoes WHERE estado='pendente' AND enviar_em<=now() AND tentativas<3 ORDER BY enviar_em,id FOR UPDATE SKIP LOCKED LIMIT 1
            ) UPDATE public.notificacoes n SET estado='processando',tentativas=n.tentativas+1,processamento_em=now()
              FROM pick WHERE n.id=pick.id RETURNING n.id,n.tentativas,n.processamento_em`);
            if(!job)return;
            const settle=async(state,retry=false)=>pool.query(`UPDATE public.notificacoes SET estado=$2,processamento_em=NULL,enviar_em=CASE WHEN $3 THEN now()+interval '5 minutes' ELSE enviar_em END WHERE id=$1 AND estado='processando' AND tentativas=$4`,[job.id,state,retry,job.tentativas]);
            try{
                const {rows:[row]}=await pool.query(`SELECT n.id,n.tipo,a.status,a.data_hora,u.email,s.nome AS servico,b.nome AS barbeiro,c.notificacoes_email
                  FROM public.notificacoes n JOIN public.agendamentos a ON a.id=n.agendamento_id JOIN public.usuarios u ON u.id=a.usuario_id
                  JOIN public.servicos s ON s.id=a.servico_id JOIN public.barbeiros b ON b.id=a.barbeiro_id CROSS JOIN public.configuracoes_barbearia c
                  WHERE n.id=$1 AND n.estado='processando' AND n.tentativas=$2 AND c.id=1`,[job.id,job.tentativas]);
                if(!row||!canSend(row)){await settle("cancelado");return;}
                const to=env.V11_NOTIFICATION_TEST_RECIPIENT||row.email;
                await transport.sendMail(notificationMessage(row,to,from));
                await settle("enviado");
            }catch(e){await settle(job.tentativas>=3?"falha":"pendente",job.tentativas<3);console.error("Falha no envio V1.1:",e.code||e.name);}
        }catch(e){console.error("Fila V1.1:",e.code||e.name);}
        finally{running=false;}
    }
    const timer=setInterval(tick,30000);timer.unref();return timer;
}
module.exports={startNotifications,canSend,notificationMessage};
