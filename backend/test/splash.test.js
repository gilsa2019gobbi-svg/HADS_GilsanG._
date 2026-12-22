const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const {pagePolicy}=require("../public-frontend");
const root=path.join(__dirname,"../..");
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const script=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).find(s=>s.includes("bilhalva:intro:v1"));
function boot({reduced=false,seen=false,saveData=false,hash="",navType="navigate",legacy=false,effectiveType="4g",hidden=false,storageUnavailable=false}={}){
    const timers=new Map();let timerId=0,overlay,image;
    const store=new Map(seen?[["bilhalva:intro:v1","1"]]:[]);
    const handlers={};
    function make(){
        return {children:[],className:"",removed:false,
            classList:{add(name){this.added=name;}},
            setAttribute(){},appendChild(el){this.children.push(el);},
            remove(){this.removed=true;}, addEventListener(){}};
    }
    const document={hidden,createElement:make,body:{prepend(el){overlay=el;}},addEventListener(){},removeEventListener(){}};
    const window={performance:legacy?{navigation:{type:navType==="reload"?1:0}}:{getEntriesByType:()=>[{type:navType}]},matchMedia:()=>({matches:reduced}),addEventListener:(name,fn)=>handlers[name]=fn,removeEventListener:()=>{}};
    const navigator={connection:{saveData,effectiveType}};
    const sessionStorage={getItem:k=>{if(storageUnavailable)throw Error("storage");return store.get(k);},setItem:(k,v)=>{if(storageUnavailable)throw Error("storage");store.set(k,v);}};
    class Image {constructor(){image=this;}}
    vm.runInNewContext(script,{document,window,navigator,sessionStorage,Image,location:{hash},
        setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},
        clearTimeout:id=>timers.delete(id)});
    return {overlay,image,store,timers,handlers};
}
test("splash uses original branded image, sequential movement and unchanged CSP",()=>{
    assert.ok(script);
    assert.ok(fs.statSync(path.join(root,"assets/img/pwa/intro-logo.webp")).size<15000);
    assert.match(html,/bilhalva-razor-left 260ms ease-out/);
    assert.match(html,/bilhalva-razor-right 260ms 245ms ease-out/);
    assert.match(html,/bilhalva-splash-out 1500ms/);
    assert.ok(pagePolicy(html).includes("'sha256-"+crypto.createHash("sha256").update(script).digest("base64")+"'"));
});
test("intro runs on first opening and finishes within 1500ms even without animationend",()=>{
    const x=boot();
    assert.equal(x.overlay.className,"bilhalva-splash");
    assert.equal(x.overlay.children[0].children.length,7);
    assert.equal(x.store.get("bilhalva:intro:v1"),"1");
    x.image.onload();
    assert.equal(x.overlay.classList.added,"bilhalva-splash-playing");
    assert.equal(x.timers.size,1);
    const timer=[...x.timers.values()][0];
    assert.equal(timer.ms,1500);timer.fn();
    assert.equal(x.overlay.removed,true);
});
test("intro skips repeat visits, reduced motion, data saver and in-page links",()=>{
    for(const opts of [{seen:true},{reduced:true},{saveData:true},{hash:"#servicos"},{navType:"back_forward"},{effectiveType:"2g"},{hidden:true},{storageUnavailable:true}])
        assert.equal(boot(opts).overlay,undefined);
});
test("slow image and user interaction dismiss splash without blocking navigation",()=>{
    const slow=boot();[...slow.timers.values()].find(t=>t.ms===220).fn();assert.equal(slow.overlay.removed,true);
    const click=boot();click.handlers.pointerdown();assert.equal(click.overlay.removed,true);
    const fail=boot();fail.image.onerror();assert.equal(fail.overlay.removed,true);
});

test("refresh replays the intro even in an existing session or with a section hash",()=>{
    for(const opts of [{seen:true},{seen:true,hash:"#servicos"},{seen:true,legacy:true},{storageUnavailable:true}]){
        const x=boot({...opts,navType:"reload"});
        assert.equal(x.overlay.className,"bilhalva-splash");
        assert.equal([...x.timers.values()].find(t=>t.ms===1500).ms,1500);
    }
});
test("reloading still respects access and connection preferences",()=>{
    for(const opts of [{reduced:true},{saveData:true},{effectiveType:"slow-2g"},{hidden:true}]){
        assert.equal(boot({...opts,seen:true,navType:"reload"}).overlay,undefined);
    }
});
