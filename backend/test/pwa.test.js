const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "../..");

test("manifest launches the same application and has valid sized icons", () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root,"manifest.webmanifest"),"utf8"));
    assert.equal(manifest.start_url,"/");
    assert.equal(manifest.scope,"/");
    assert.equal(manifest.display,"standalone");
    assert.equal(manifest.name,"Barbearia Bilhalva");
    for (const icon of manifest.icons) {
        const buffer = fs.readFileSync(path.join(root,icon.src));
        const [width,height] = icon.sizes.split("x").map(Number);
        assert.equal(buffer.readUInt32BE(16),width);
        assert.equal(buffer.readUInt32BE(20),height);
    }
    assert.ok(manifest.icons.some(icon=>icon.purpose==="maskable"));
});

test("worker caches only generic offline page and never intercepts APIs or writes", async () => {
    const events = {}, cached = [];
    const generic = { offline: true };
    const cache = { add: async req=>cached.push(req.url), match:async()=>generic };
    const self = {location:{origin:"https://example.test"}, addEventListener:(name,fn)=>events[name]=fn,
        skipWaiting:async()=>{},clients:{claim:async()=>{}}};
    vm.runInNewContext(fs.readFileSync(path.join(root,"sw.js"),"utf8"),{
        self, URL, Request:class {constructor(url){this.url=url;}},
        caches:{open:async()=>cache,keys:async()=>[],delete:async()=>{}},
        fetch:async()=>{throw new Error("offline")},Response:{error:()=>({error:true})}
    });
    let install;events.install({waitUntil:p=>install=p});await install;
    assert.deepEqual(cached,["/offline.html"]);
    for(const req of [{method:"POST",mode:"navigate",url:"https://example.test/admin.html"},
        {method:"GET",mode:"navigate",url:"https://example.test/api/me"},
        {method:"GET",mode:"cors",url:"https://example.test/api/agendamentos"},
        {method:"GET",mode:"navigate",url:"https://external.test/"}]){
        events.fetch({request:req,respondWith:()=>assert.fail("unexpected intercept")});
    }
    let response;
    events.fetch({request:{method:"GET",mode:"navigate",url:"https://example.test/admin.html"},respondWith:p=>response=p});
    assert.equal(await response,generic);
    assert.deepEqual(cached,["/offline.html"]);
});

test("install button invokes the native prompt and hides after installation", async () => {
    const listeners = {}, button = {hidden:false,addEventListener:(name,fn)=>listeners[name]=fn};
    const window = {matchMedia:()=>({matches:false,addEventListener:()=>{}}),
        addEventListener:(name,fn)=>listeners[name]=fn,isSecureContext:true};
    const navigator = {serviceWorker:{register:async(url,opts)=>{assert.equal(url,"/sw.js");assert.equal(opts.scope,"/");}}};
    const document = {readyState:"complete",querySelectorAll:()=>[button]};
    vm.runInNewContext(fs.readFileSync(path.join(root,"assets/js/pwa.js"),"utf8"),{window,navigator,document,console});
    let prompted=false, prevented=false;
    listeners.beforeinstallprompt({preventDefault:()=>prevented=true,prompt:async()=>prompted=true,userChoice:Promise.resolve({outcome:"accepted"})});
    assert.equal(prevented,true);
    await listeners.click({currentTarget:button});
    assert.equal(prompted,true);
    assert.equal(button.hidden,true);
});

test("frontend exposes only exact PWA roots and explicit worker scope", () => {
    const {mountPublicFrontend,publicPage,pagePolicy}=require("../public-frontend");
    const routes = {};
    mountPublicFrontend({use:()=>{},get:(p,fn)=>routes[p]=fn},{static:()=>()=>{}},root);
    assert.deepEqual(Object.keys(routes).sort(),["/manifest.webmanifest","/sw.js"]);
    const headers={}; let file,type;
    const res={setHeader:(k,v)=>headers[k]=v,removeHeader:()=>{},type:t=>type=t,sendFile:f=>file=f};
    routes["/sw.js"]({},res);
    assert.equal(headers["Service-Worker-Allowed"],"/");assert.equal(headers["Cache-Control"],"no-cache");
    assert.equal(type,"application/javascript");assert.equal(file,path.join(root,"sw.js"));
    routes["/manifest.webmanifest"]({},res);assert.equal(type,"application/manifest+json");
    assert.equal(publicPage("/offline.html"),"offline.html");
    assert.match(pagePolicy(""),/worker-src 'self'/);
});
