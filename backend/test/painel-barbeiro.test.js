"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("a sessão do barbeiro abre a agenda e permite retornar ao site sem redirecionamento em ciclo", async () => {
    const html = fs.readFileSync(path.join(__dirname, "../../index.html"), "utf8");
    const start = html.indexOf("async function atualizarMenuUsuario()");
    const end = html.indexOf("async function sairDaConta()", start);
    assert.ok(start >= 0 && end > start);
    const usuario = { nome: "Teste", perfil: "cliente", barbeiro_ativo: true };
    const nodes = {};
    const location = { search: "", hash: "", replace(url) { this.destino = url; } };
    const context = {
        API_CONTA: "", location,
        fetch: async () => ({ ok: true, json: async () => ({ usuario }) }),
        document: {
            getElementById(id) { return nodes[id] ??= { classList: {add() {}, remove() {}} }; },
            querySelectorAll() { return []; }
        },
        console: { error: (...args) => assert.fail(args.join(" ")) }
    };
    vm.runInNewContext(html.slice(start, end), context);
    await context.atualizarMenuUsuario();
    assert.equal(location.destino, "/gestao-v11.html");

    location.destino = null;
    location.search = "?site=1";
    await context.atualizarMenuUsuario();
    assert.equal(location.destino, null);
    assert.equal(nodes["menu-barbeiro"].hidden, false);

    location.search = "";
    usuario.barbeiro_ativo = false;
    await context.atualizarMenuUsuario();
    assert.equal(location.destino, null);
    assert.equal(nodes["menu-barbeiro"].hidden, true);

    usuario.perfil = "admin";
    usuario.barbeiro_ativo = true;
    await context.atualizarMenuUsuario();
    assert.equal(location.destino, null);
    assert.equal(nodes["menu-barbeiro"].hidden, true);
});
