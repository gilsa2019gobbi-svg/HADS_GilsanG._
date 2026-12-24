"use strict";

// ----- INICIO - VINCULO DO PROPRIETARIO -----
function reject(status, message) {
    throw Object.assign(new Error(message), { ownerStatus: status });
}

// O usuário vem da sessão. Ausência do campo mantém os vínculos de clientes antigos.
async function saveBarber(pool, userId, action, barberId, write) {
    if (action === undefined) return write(pool);
    if (action !== "vincular" && !(action === "desvincular" && barberId)) {
        reject(400, "Opção de proprietário inválida.");
    }

    const db = await pool.connect();
    try {
        await db.query("BEGIN");
        // Mesmo bloqueio usado nas alterações de permissões da equipe.
        await db.query("SELECT pg_advisory_xact_lock(110027)");
        const admin = await db.query(
            "SELECT id FROM public.usuarios WHERE id=$1 AND perfil='admin' FOR SHARE", [userId]
        );
        if (!admin.rowCount) reject(403, "Acesso exclusivo da administração.");

        const {rows} = await db.query(
            "SELECT usuario_id,barbeiro_id FROM public.permissoes_usuarios WHERE usuario_id=$1 OR barbeiro_id=$2 FOR UPDATE",
            [userId, barberId]
        );
        const mine = rows.find(p => String(p.usuario_id) === String(userId));
        if (action === "vincular") {
            if (mine && String(mine.barbeiro_id) !== String(barberId)) {
                reject(409, "Sua conta já possui uma agenda. Edite o perfil vinculado antes de trocar.");
            }
            if (rows.some(p => String(p.usuario_id) !== String(userId))) {
                reject(409, "Esta agenda já está vinculada a outra conta.");
            }
        } else if (!mine || String(mine.barbeiro_id) !== String(barberId)) {
            reject(409, "O vínculo mudou. Atualize a lista de barbeiros.");
        }

        const result = await write(db);
        const barber = result.rows[0];
        if (!barber) reject(404, "Barbeiro não encontrado.");
        if (action === "vincular") {
            if (!barber.ativo) reject(409, "Ative o profissional antes de vincular a agenda.");
            await db.query(
                `INSERT INTO public.permissoes_usuarios (usuario_id,barbeiro_id,ativo,pode_agendar,pode_concluir)
                 VALUES ($1,$2,true,true,true)
                 ON CONFLICT (usuario_id) DO UPDATE SET ativo=true,pode_agendar=true,pode_concluir=true`,
                [userId, barber.id]
            );
        } else {
            await db.query("DELETE FROM public.permissoes_usuarios WHERE usuario_id=$1 AND barbeiro_id=$2", [userId, barberId]);
        }
        await db.query("COMMIT");
        return result;
    } catch (err) {
        await db.query("ROLLBACK").catch(() => {});
        if (err.code === "23505") reject(409, "O vínculo mudou. Atualize a lista de barbeiros.");
        throw err;
    } finally {
        db.release();
    }
}
module.exports = { saveBarber };
// ----- FIM - VINCULO DO PROPRIETARIO -----
