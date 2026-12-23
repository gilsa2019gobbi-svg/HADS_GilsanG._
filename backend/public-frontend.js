"use strict";

const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");

const PUBLIC_PAGES = new Set([
    "offline.html", "index.html", "admin.html", "gestao-v11.html", "agendamento.html", "blog.html",
    "contatos.html", "depoimentos.html", "empresa.html", "faq.html",
    "meus-agendamentos.html", "modelo.html", "planos.html",
    "politica-privacidade.html", "recuperar-senha.html", "redefinir-senha.html",
    "servicos.html", "termos-servico.html", "ver-noticia.html", "videos.html"
]);

function publicPage(requestPath) {
    if (requestPath === "/") return "index.html";
    const name = requestPath.slice(1);
    return requestPath.startsWith("/") && PUBLIC_PAGES.has(name) ? name : null;
}

// ----- INICIO - POLITICA DE SEGURANCA DAS PAGINAS -----
function pagePolicy(html) {
    const hashes = new Set();
    const scripts = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
    for (const match of html.replace(/\r\n?/g, "\n").matchAll(scripts)) {
        if (/\bsrc\s*=/i.test(match[1]) || !match[2].trim()) continue;
        hashes.add("'sha256-" + crypto.createHash("sha256").update(match[2]).digest("base64") + "'");
    }
    return [
        "default-src 'self'",
        "manifest-src 'self'",
        "worker-src 'self'",
        "script-src 'self' " + [...hashes].join(" "),
        "script-src-attr 'none'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
        "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net",
        "img-src 'self' data: blob: https:",
        "connect-src 'self'",
        "frame-src https://maps.google.com https://www.google.com",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'"
    ].join("; ");
}
// ----- FIM - POLITICA DE SEGURANCA DAS PAGINAS -----

function mountPublicFrontend(app, express, root) {
    const policies = new Map();
    for (const directory of ["css", "fonts", "img", "js"]) {
        app.use("/assets/" + directory, express.static(
            path.join(root, "assets", directory),
            { dotfiles: "deny", index: false, redirect: false,
              maxAge: directory === "img" || directory === "fonts" ? "7d" : "1h" }
        ));
    }
    // ----- INICIO - ARQUIVOS PWA NA RAIZ -----
    app.get("/manifest.webmanifest", (req, res) => {
        res.setHeader("Cache-Control", "no-cache");
        res.type("application/manifest+json");
        return res.sendFile(path.join(root, "manifest.webmanifest"));
    });
    app.get("/sw.js", (req, res) => {
        res.setHeader("Cache-Control", "no-cache");
        res.setHeader("Service-Worker-Allowed", "/");
        res.removeHeader("Content-Security-Policy-Report-Only");
        res.type("application/javascript");
        return res.sendFile(path.join(root, "sw.js"));
    });
    // ----- FIM - ARQUIVOS PWA NA RAIZ -----
    app.use((req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        const page = publicPage(req.path);
        if (!page) return next();
        const file = path.join(root, page);
        if (!policies.has(page)) policies.set(page, pagePolicy(fs.readFileSync(file, "utf8")));
        res.removeHeader("Content-Security-Policy-Report-Only");
        res.setHeader("Content-Security-Policy", policies.get(page));
        res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        res.setHeader("Cache-Control", /^(admin|gestao-v11|meus-agendamentos|agendamento|recuperar-senha|redefinir-senha)\.html$/.test(page) ? "private, no-store" : "no-cache");
        return res.sendFile(file);
    });
}

module.exports = { publicPage, mountPublicFrontend, pagePolicy };
