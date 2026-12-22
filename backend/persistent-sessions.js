"use strict";
const crypto = require("node:crypto");
const DAY_MS = 86400000;
const COOKIE_NAME = "msbarbearias_token";
const daysFor = (perfil, equipe) => perfil === "cliente" && !equipe ? 60 : 30;
const cookieOptions = () => ({
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "lax", path: "/"
});
const hash = value => crypto.createHash("sha256").update(value).digest("hex");
const validSid = sid => typeof sid === "string" && /^[a-f0-9]{64}$/.test(sid);

// A permissão de gestão também recebe o prazo mais curto.
const staffSql = "EXISTS (SELECT 1 FROM public.permissoes_usuarios p JOIN public.barbeiros b ON b.id=p.barbeiro_id AND b.ativo WHERE p.usuario_id=u.id AND p.ativo)";
const limitSql = "CASE WHEN u.perfil='cliente' AND NOT " + staffSql + " THEN interval '1440 hours' ELSE interval '720 hours' END";

function createSessions({pool, jwt, secret}) {
    function issue(res, usuario, sid) {
        const days = daysFor(usuario.perfil, usuario.equipe);
        const token = jwt.sign({id: usuario.id, sessao_versao: usuario.sessao_versao, sid},
            secret, {algorithm:"HS256", expiresIn: days * 86400});
        res.cookie(COOKIE_NAME, token, {...cookieOptions(), maxAge: days * DAY_MS});
    }
    function decode(token) {
        if (!token) return null;
        try {
            const u = jwt.verify(token, secret, {algorithms:["HS256"]});
            return u.id && Number.isInteger(u.sessao_versao) && validSid(u.sid) ? u : null;
        } catch { return null; }
    }
    async function login(res, usuario) {
        const sid = crypto.randomBytes(32).toString("hex");
        const result = await pool.query(
            `INSERT INTO public.sessoes_login (token_hash, usuario_id, sessao_versao)
             SELECT $1, u.id, u.sessao_versao FROM public.usuarios u
             WHERE u.id=$2 AND u.sessao_versao=$3 AND NOT u.bloqueado
             RETURNING usuario_id`, [hash(sid), usuario.id, usuario.sessao_versao]);
        if (!result.rowCount) return false;
        issue(res, usuario, sid);
        return true;
    }
    async function authenticate(req, res, next, token) {
        const u = decode(token);
        if (!u) return res.status(401).json({mensagem:"Sessão inválida ou expirada. Entre novamente."});
        try {
            // A validade e a renovação são decididas pelo banco, em uma única operação.
            const {rows:[current]} = await pool.query(
                `UPDATE public.sessoes_login s SET ultimo_uso=clock_timestamp()
                 FROM public.usuarios u
                 WHERE s.token_hash=$1 AND s.usuario_id=u.id AND u.id=$2
                   AND s.sessao_versao=$3 AND s.sessao_versao=u.sessao_versao
                   AND NOT u.bloqueado AND s.ultimo_uso > clock_timestamp() - (${limitSql})
                 RETURNING u.id, u.email, u.perfil, u.sessao_versao, ${staffSql} AS equipe`,
                [hash(u.sid), u.id, u.sessao_versao]);
            if (!current) return res.status(401).json({mensagem:"Sessão encerrada. Entre novamente."});
            issue(res, current, u.sid);
            req.usuario = current;
            return next();
        } catch (error) {
            console.error("Erro ao validar sessão:", error.message);
            return res.status(503).json({mensagem:"Erro ao verificar sessão."});
        }
    }
    async function logout(req, res, token) {
        const u = decode(token);
        try {
            if (u) await pool.query("DELETE FROM public.sessoes_login WHERE token_hash=$1 AND usuario_id=$2", [hash(u.sid),u.id]);
            res.clearCookie(COOKIE_NAME,cookieOptions());
            return res.json({mensagem:"Logout realizado com sucesso!"});
        } catch (error) {
            console.error("Erro ao encerrar sessão:",error.message);
            return res.status(503).json({mensagem:"Não foi possível encerrar a sessão. Tente novamente."});
        }
    }
    return {login, authenticate, logout};
}
module.exports = {createSessions, daysFor, COOKIE_NAME, staffSql};
