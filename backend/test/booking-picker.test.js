const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const source = fs.readFileSync(path.join(__dirname,"../../assets/js/booking-picker.js"),"utf8");

function setup(supported=true) {
    const ids = {}, labels = {}, observers = new Map();
    const document = {activeElement:null, getElementById:id=>ids[id],
        querySelector:selector=>labels[selector.match(/"([^"]+)"/)[1]],
        addEventListener:(_,fn)=>fn(), createElement:tag=>new Element(tag)};
    class Element {
        constructor(tag) {
            this.tag=tag; this.children=[]; this.dataset={}; this.attributes={};
            this.handlers={}; this.value=""; this.hidden=false; this.disabled=false;
        }
        appendChild(child){this.children.push(child);return child;}
        append(...children){children.forEach(child=>this.appendChild(child));}
        replaceChildren(){this.children=[];}
        setAttribute(key,value){this.attributes[key]=value;}
        addEventListener(type,fn){(this.handlers[type]??=[]).push(fn);}
        dispatchEvent(event){for(const fn of this.handlers[event.type]||[])fn(event);}
        click(){this.dispatchEvent({type:"click",target:this});}
        focus(){document.activeElement=this;}
        contains(node){return this===node||this.children.some(c=>c.contains(node));}
        querySelector(selector){return this.children.find(c=>selector==="button"?c.tag==="button":c.attributes["aria-pressed"]==="true");}
        insertAdjacentElement(_,el){ids[el.id]=el;}
        get options(){return this.children;}
        get selectedIndex(){return this.children.findIndex(c=>c.value===this.value);}
        showModal(){this.open=true;}
        close(){this.open=false;this.dispatchEvent({type:"close"});}
    }
    const add=(id,tag)=>{const el=new Element(tag);el.id=id;ids[id]=el;return el;};
    const dialog=add("booking-picker","dialog");
    if(!supported)dialog.showModal=undefined;
    add("booking-picker-title","h2");add("booking-picker-list","div");add("booking-picker-close","button");
    function option(value,label,data={}){const o=new Element("option");o.value=value;o.textContent=label;o.dataset=data;return o;}
    for(const id of ["servico","barbeiro","horario"]){
        const el=add(id,"select");labels[id]=new Element("label");labels[id].htmlFor=id;
        el.appendChild(option("","Selecione"));
    }
    class MutationObserver{constructor(fn){this.fn=fn;}observe(el){observers.set(el,this.fn);}}
    vm.runInNewContext(source,{document,window:{addEventListener(){}},MutationObserver,Event});
    return {ids,labels,option,refresh:id=>observers.get(ids[id])(),document};
}
test("custom picks preserve native values and change handlers after asynchronous population",()=>{
    const {ids,labels,option,refresh,document}=setup();
    const service=ids.servico, trigger=ids["servico-picker-trigger"];
    assert.equal(service.hidden,true);assert.equal(trigger.disabled,true);
    assert.equal(labels.servico.htmlFor,trigger.id);
    service.appendChild(option("5","Corte - R$ 35,00 (30 min)",{nome:"Corte",preco:"R$ 35,00",detalhe:"30 min"}));
    refresh("servico");assert.equal(trigger.disabled,false);
    let changes=0;service.addEventListener("change",()=>changes++);
    trigger.click();assert.equal(ids["booking-picker"].open,true);
    const item=ids["booking-picker-list"].children[0];
    assert.equal(item.children[1].children[0].textContent,"Corte");
    assert.equal(item.children[2].textContent,"R$ 35,00");item.click();
    assert.equal(service.value,"5");assert.equal(changes,1);
    assert.equal(ids["booking-picker"].open,false);assert.equal(document.activeElement,trigger);
    assert.equal(trigger.children[0].textContent,"Corte - R$ 35,00 (30 min)");
    trigger.click();assert.equal(ids["booking-picker-list"].children[0].attributes["aria-pressed"],"true");
    ids["booking-picker-close"].click();
});
test("barber and time pickers ignore disabled items and stale selections",()=>{
    const {ids,option,refresh}=setup();
    ids.barbeiro.appendChild(option("2","João",{nome:"João",detalhe:"Barbeiro"}));refresh("barbeiro");
    ids["barbeiro-picker-trigger"].click();ids["booking-picker-list"].children[0].click();
    assert.equal(ids.barbeiro.value,"2");
    const time=ids.horario, trigger=ids["horario-picker-trigger"];
    const disabled=option("10:00","10:00");disabled.disabled=true;
    time.append(disabled,option("11:00","11:00"));refresh("horario");
    trigger.click();assert.equal(ids["booking-picker-list"].children.length,1);
    const stale=ids["booking-picker-list"].children[0];
    time.replaceChildren();time.appendChild(option("","Nenhum horário disponível"));refresh("horario");
    stale.click();assert.equal(time.value,"");assert.equal(trigger.disabled,true);
    assert.equal(ids["booking-picker-list"].children[0].textContent,"Nenhum horário disponível");
});
test("unsupported browsers retain native select controls",()=>{
    const {ids,labels}=setup(false);
    assert.equal(ids.servico.hidden,false);assert.equal(labels.servico.htmlFor,"servico");
    assert.equal(ids["servico-picker-trigger"],undefined);
});
