"use strict";

const path = require("node:path");

const PUBLIC_PAGES = new Set([
    "index.html", "admin.html", "gestao-v11.html", "agendamento.html", "blog.html",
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

function mountPublicFrontend(app, express, root) {
    for (const directory of ["css", "fonts", "img", "js"]) {
        app.use("/assets/" + directory, express.static(
            path.join(root, "assets", directory),
            { dotfiles: "deny", index: false, redirect: false }
        ));
    }
    app.use((req, res, next) => {
        if (req.method !== "GET" && req.method !== "HEAD") return next();
        const page = publicPage(req.path);
        if (!page) return next();
        return res.sendFile(path.join(root, page));
    });
}

module.exports = { publicPage, mountPublicFrontend };
