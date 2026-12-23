"use strict";

// ----- INICIO - CACHE OFFLINE SEM DADOS PRIVADOS -----
const CACHE = "bilhalva-pwa-offline-v1";
const OFFLINE = "/offline.html";
self.addEventListener("install", event => {
    event.waitUntil(caches.open(CACHE).then(cache =>
        cache.add(new Request(OFFLINE, { cache: "reload", credentials: "omit" }))
    ).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
    event.waitUntil(caches.keys().then(keys => Promise.all(keys
        .filter(key => key.startsWith("bilhalva-pwa-offline-") && key !== CACHE)
        .map(key => caches.delete(key))
    )).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
    const req = event.request;
    const url = new URL(req.url);
    // Não interceptar APIs, uploads, recursos externos, POST ou dados de sessão.
    if (req.method !== "GET" || req.mode !== "navigate" ||
        url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
    // Navegações sempre vão ao servidor; nenhuma página autenticada é armazenada.
    event.respondWith(fetch(req).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(OFFLINE)) || Response.error();
    }));
});
// ----- FIM - CACHE OFFLINE SEM DADOS PRIVADOS -----

// ----- INICIO - AVISOS WEB PUSH -----
self.addEventListener("push",event=>{
    let data={};
    try{data=event.data?.json()||{};}catch{}
    const title=typeof data.title==="string"?data.title.slice(0,100):"Barbearia Bilhalva";
    const body=typeof data.body==="string"?data.body.slice(0,200):"Abra a agenda para conferir.";
    event.waitUntil(self.registration.showNotification(title,{
        body,icon:"/assets/img/pwa/icon-192.png",badge:"/assets/img/pwa/notification-badge-v1.png",
        vibrate:[180,100,180],data:{url:["/meus-agendamentos.html","/meus-agendamentos.html#lista-espera-cliente"].includes(data.url)?data.url:"/gestao-v11.html"}
    }));
});
self.addEventListener("notificationclick",event=>{
    event.notification.close();
    const url=["/meus-agendamentos.html","/meus-agendamentos.html#lista-espera-cliente"].includes(event.notification.data?.url)?event.notification.data?.url:"/gestao-v11.html";
    event.waitUntil(clients.openWindow(url));
});
// ----- FIM - AVISOS WEB PUSH -----
