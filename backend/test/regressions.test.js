const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { publicPage } = require("../public-frontend");
const { createLoginLimiter } = require("../login-limiter");

test("only known frontend pages are served", () => {
    assert.equal(publicPage("/"), "index.html");
    assert.equal(publicPage("/agendamento.html"), "agendamento.html");
    for (const p of ["/backend/server.js", "/backend/.env", "/README.md", "/.git/config",
        "/backend/copia.serverjs", "/../admin.html", "/%2e%2e/admin.html", "/unknown.html"]) {
        assert.equal(publicPage(p), null, p);
    }
});

test("login limiter isolates clients and resets after expiry", () => {
    let time = 0;
    const limiter = createLoginLimiter({windowMs: 1000, accountIpLimit: 2, ipLimit: 3, now: () => time});
    function attempt(ip, email) {
        let result = 200;
        const headers = {};
        const res = {
            set: (key, val) => { headers[key] = val; },
            status: code => { result = code; return res; },
            json: () => res
        };
        limiter({ip, body:{email}}, res, () => {});
        return {result, headers};
    }
    assert.equal(attempt("one","A@EXAMPLE.COM").result, 200);
    assert.equal(attempt("one"," a@example.com ").result, 200);
    const blocked = attempt("one","a@example.com");
    assert.equal(blocked.result,429);
    assert.equal(blocked.headers["Retry-After"],"1");
    assert.equal(attempt("one","b@example.com").result,429);
    assert.equal(attempt("two","a@example.com").result,200);
    time = 1001;
    assert.equal(attempt("one","a@example.com").result,200);
});

test("older booking response cannot overwrite the current selection", async () => {
    const handlers = {};
    function element() {
        return {
            value: "", options: [], disabled: false, dataset: {},
            addEventListener(type, fn) { this[type] = fn; },
            appendChild(option) { this.options.push(option); },
            set innerHTML(_) { this.options = [{value:""}]; this.value = ""; }
        };
    }
    const ids = Object.fromEntries(["form-agendamento","servico","barbeiro","data","horario","mensagem-agendamento","btn-confirmar","entrar-lista-espera","lista-espera-status"].map(x=>[x,element()]));
    const pending = [];
    const doc = {
        getElementById: id => ids[id],
        createElement: element,
        addEventListener: (event, callback) => { handlers[event] = callback; }
    };
    const response = data => ({ok:true,json:async()=>data});
    const fetch = async url => {
        if (url === "/api/servicos") return response({servicos:[{id:1,nome:"Corte",preco:50,duracao_minutos:30}]});
        if (url === "/api/barbeiros") return response({barbeiros:[{id:1,nome:"A"},{id:2,nome:"B"}]});
        return new Promise(resolve=>pending.push({url,resolve}));
    };
    const code = fs.readFileSync(path.join(__dirname,"../../assets/js/agendamento.js"),"utf8");
    vm.runInNewContext(code,{document:doc,fetch,AbortController,console,Date,Intl,URLSearchParams});
    await handlers.DOMContentLoaded();
    ids.servico.value="1";
    ids.barbeiro.value="1";
    ids.data.value="2099-01-05";
    const first=ids.barbeiro.change();
    ids.barbeiro.value="2";
    const second=ids.barbeiro.change();
    assert.equal(pending.length,2);
    pending[1].resolve(response({horarios:[{horario:"09:30",data_hora:"2099-01-05T12:30:00.000Z"}]}));
    await second;
    const current=ids.horario.options.map(x=>x.value);
    assert.ok(current.includes("2099-01-05T12:30:00.000Z"));
    assert.ok(!current.includes("2099-01-05T12:00:00.000Z"));
    pending[0].resolve(response({horarios:[{horario:"09:00",data_hora:"2099-01-05T12:00:00.000Z"}]}));
    await first;
    assert.deepEqual(ids.horario.options.map(x=>x.value),current);
});


test("page CSP authorizes only existing inline scripts and blocks inline handlers", () => {
    const { pagePolicy } = require("../public-frontend");
    const crypto = require("node:crypto");
    const script = "console.log('ok')";
    const policy = pagePolicy("<script>" + script + "</script><script src='x.js'></script>");
    assert.ok(policy.includes("'sha256-" + crypto.createHash("sha256").update(script).digest("base64") + "'"));
    assert.ok(policy.includes("script-src-attr 'none'"));
    assert.ok(!policy.split("; ").find(x=>x.startsWith("script-src ")).includes("'unsafe-inline'"));
    assert.ok(policy.includes("frame-ancestors 'none'"));
});
