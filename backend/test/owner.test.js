"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { saveBarber } = require("../v11/owner");
const { mountAttendance } = require("../v11/attendance");

function fixture(links = [], admin = true) {
    const events = [];
    const db = {
        events,
        connect: async () => db,
        release: () => events.push("release"),
        query: async (sql, values) => {
            events.push(sql.split(" ")[0]);
            if (sql.includes("FROM public.usuarios")) return { rowCount: Number(admin) };
            if (sql.includes("FROM public.permissoes_usuarios")) return { rows: links };
            if (sql.startsWith("INSERT")) assert.deepEqual(values, [7, 21]);
            return { rowCount: 1 };
        }
    };
    return db;
}
async function write(db) {
    db.events.push("profile");
    return { rows: [{ id: 21, ativo: true }] };
}

test("perfil e agenda do administrador são gravados na mesma transação", async () => {
    const db = fixture();
    await saveBarber(db, 7, "vincular", null, write);
    assert.deepEqual(db.events.slice(-4), ["profile", "INSERT", "COMMIT", "release"]);
    const ordinary = fixture();
    await saveBarber(ordinary, 7, undefined, 21, write);
    assert.deepEqual(ordinary.events, ["profile"]);
});

test("não cria outra agenda nem transfere um vínculo já ocupado", async () => {
    for (const link of [{ usuario_id: 7, barbeiro_id: 22 }, { usuario_id: 9, barbeiro_id: 21 }]) {
        const db = fixture([link]);
        await assert.rejects(saveBarber(db, 7, "vincular", 21, write), { ownerStatus: 409 });
        assert.ok(!db.events.includes("profile"));
        assert.deepEqual(db.events.slice(-2), ["ROLLBACK", "release"]);
    }
    await assert.rejects(saveBarber(fixture([], false), 7, "vincular", null, write), { ownerStatus: 403 });
});

test("falha depois da criação desfaz o cadastro e só o titular pode desvincular", async () => {
    const db = fixture();
    await assert.rejects(saveBarber(db, 7, "vincular", null, async db => {
        await write(db);
        throw new Error("falha simulada");
    }), /falha simulada/);
    assert.deepEqual(db.events.slice(-3), ["profile", "ROLLBACK", "release"]);
    await assert.rejects(saveBarber(fixture(), 7, "desvincular", 21, write), { ownerStatus: 409 });
    const own = fixture([{ usuario_id: "7", barbeiro_id: "21" }]);
    await saveBarber(own, 7, "desvincular", 21, write);
    assert.deepEqual(own.events.slice(-4), ["profile", "DELETE", "COMMIT", "release"]);
});

test("escopo da agenda vem da sessão, mesmo com outro barbeiro na consulta", async t => {
    t.mock.timers.enable({apis:["setInterval"]});
    let handler, filter;
    const app = { get: (_, auth, fn) => { handler = fn; }, patch() {}, post() {} };
    const pool = {query: async (_, args) => {
        if (args) filter = args[2];
        return {rows: []};
    }};
    const actor = { admin: true, barbeiro_id: 21 };
    mountAttendance(app, { pool, actor: async () => actor, route: f => f });
    const req = { usuario: { id: 7 }, query: { data:"2026-12-24", barbeiro_id:99 } };
    const res = { set() { return this; }, json() {} };
    await handler(req, res);
    assert.equal(filter, null);
    req.query.escopo = "minha";
    await handler(req, res);
    assert.equal(filter, 21);
    actor.barbeiro_id = null;
    await assert.rejects(handler(req, res), {status:409});
    actor.admin = false;
    actor.barbeiro_id = 27;
    delete req.query.escopo;
    await handler(req, res);
    assert.equal(filter, 27);
});
