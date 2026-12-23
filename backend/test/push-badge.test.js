const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "../..");
const worker = fs.readFileSync(path.join(root,"sw.js"),"utf8");

function setup() {
    const handlers = {}, notifications = [], opened = [];
    const self = {addEventListener:(type,fn)=>handlers[type]=fn,
        registration:{showNotification:(title,options)=>{notifications.push({title,options});return Promise.resolve();}}};
    vm.runInNewContext(worker,{self,clients:{openWindow:url=>{opened.push(url);return Promise.resolve();}}});
    return {handlers,notifications,opened};
}

test("push events use a separate transparent status badge and preserve the original app logo",async()=>{
    const {handlers,notifications}=setup();
    for (const [title,url] of [["Novo agendamento","/gestao-v11.html"],["Agendamento cancelado","/meus-agendamentos.html"]]) {
        let pending;
        handlers.push({data:{json:()=>({title,body:"Mensagem",url})},waitUntil:p=>pending=p});
        await pending;
        const notification=notifications.at(-1);
        assert.equal(notification.title,title);
        assert.equal(notification.options.icon,"/assets/img/pwa/icon-192.png");
        assert.equal(notification.options.badge,"/assets/img/pwa/notification-badge-v1.png");
        assert.equal(notification.options.data.url,url);
        assert.equal(notification.options.vibrate.join(","),"180,100,180");
    }
    const png=fs.readFileSync(path.join(root,"assets/img/pwa/notification-badge-v1.png"));
    assert.equal(png.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
    assert.equal(png.readUInt32BE(16),96);
    assert.equal(png.readUInt32BE(20),96);
    assert.equal(png[25],6); // RGBA, including transparency.
});

test("notification click continues routing to the correct existing page",async()=>{
    const {handlers,opened}=setup();
    for(const url of ["/meus-agendamentos.html","/gestao-v11.html","https://example.com"]){
        let pending,closed=false;
        handlers.notificationclick({notification:{data:{url},close:()=>closed=true},waitUntil:p=>pending=p});
        await pending;
        assert.equal(closed,true);
        assert.equal(opened.at(-1),url==="/meus-agendamentos.html"?url:"/gestao-v11.html");
    }
});
