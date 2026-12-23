const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "../..");
const source = fs.readFileSync(path.join(root, "assets/js/admin-mobile.js"), "utf8");
const html = fs.readFileSync(path.join(root, "admin.html"), "utf8");

function fixture(mobile = true, initiallyAuthorized = true, modulesReady = true) {
    class Element {
        constructor(classes = []) {
            this.attrs = new Map(); this.listeners = {}; this.dataset = {};
            this.hidden = false; this.inert = false; this.disabled = false;
            this.classList = {
                values: new Set(classes),
                contains: key => this.classList.values.has(key),
                add: key => this.classList.values.add(key),
                remove: key => this.classList.values.delete(key),
                toggle: (key, enabled) => enabled ? this.classList.add(key) : this.classList.remove(key)
            };
        }
        addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
        emit(type, event = {}) { for (const fn of this.listeners[type] || []) fn(event); }
        setAttribute(key, value) { this.attrs.set(key, value); }
        getAttribute(key) { return this.attrs.get(key); }
        removeAttribute(key) { this.attrs.delete(key); }
        focus() { document.activeElement = this; }
        querySelectorAll() { return []; }
        closest() { return null; }
        click() { this.emit("click", {target: this}); }
    }
    const body = new Element(), menu = new Element(), area = new Element(initiallyAuthorized ? [] : ["d-none"]);
    const app = new Element(), sidebar = new Element(), header = new Element(), main = new Element();
    const nav = new Element(), backdrop = new Element(), toggle = new Element(), more = new Element(), closer = new Element(), notify = new Element();
    const status = new Element(), links = ["dashboard","agendamentos","agenda","clientes","config","relatorios"].map(name => {
        const link = new Element(name === "dashboard" ? ["active"] : []);
        link.dataset.secao = name;
        link.closest = () => link;
        link.click = () => {
            for (const item of links) item.classList.remove("active");
            link.classList.add("active");
            menu.emit("click", {target: link});
        };
        return link;
    });
    const shortcuts = ["dashboard","agenda","clientes"].map(name => {
        const b = new Element(); b.dataset.mobileSection = name; return b;
    });
    notify.dataset.mobileSection = "config";
    nav.querySelectorAll = () => shortcuts; menu.querySelectorAll = () => links;
    const sections = Object.fromEntries(links.map(link => {
        const sec = new Element(), title = new Element();
        sec.querySelector = () => title; return [link.dataset.secao,sec];
    }));
    const selectors = {".admin-mobile-header":header,".conteudo":main,".admin-mobile-nav":nav,".admin-mobile-backdrop":backdrop,".admin-mobile-menu":toggle,".admin-mobile-more":more,".admin-mobile-close":closer,".admin-mobile-notify":notify};
    const ids = {"admin-sidebar":sidebar,"menu-admin":menu,"admin-area":area,app,status,...sections};
    const document = new Element();
    document.body = body;
    document.getElementById = id => ids[id];
    document.querySelector = selector => selectors[selector];
    document.querySelectorAll = () => [...shortcuts,notify];
    const media = new Element(); media.matches = mobile;
    app.hidden = !modulesReady;
    let scrolls = 0;
    const window = {matchMedia: () => media, scrollTo: ({top}) => {assert.equal(top,0); scrolls++;}};
    const observers = [];
    class MutationObserver { constructor(fn) {this.fn = fn;} observe(target) {observers.push([target,this.fn]);} }
    vm.runInNewContext(source, {document,window,MutationObserver});
    document.emit("DOMContentLoaded");
    return {body, sidebar, menu, area, app, header, main, nav, backdrop, toggle, more, closer, notify, links, shortcuts, media,
        scrolls: () => scrolls, getFocus: () => document.activeElement,
        flush: target => observers.filter(([el])=>el===target).forEach(([,fn])=>fn())};
}

test("mobile drawer closes and content returns to top when an existing section is selected", () => {
    const f=fixture(); assert.equal(f.sidebar.inert,true);
    f.more.click(); assert.equal(f.main.inert,true); assert.equal(f.backdrop.hidden,false);
    f.links.find(l=>l.dataset.secao==="relatorios").click();
    assert.equal(f.main.inert,false); assert.equal(f.sidebar.inert,true); assert.equal(f.backdrop.hidden,true);
    assert.equal(f.more.getAttribute("aria-current"),"page"); assert.equal(f.scrolls(),1);
    f.shortcuts[1].click();
    assert.equal(f.links.find(l=>l.dataset.secao==="agenda").classList.contains("active"),true);
    assert.equal(f.shortcuts[1].getAttribute("aria-current"),"page"); assert.equal(f.scrolls(),2);
});

test("desktop uses original navigation and switches automatically with viewport", () => {
    const f=fixture(false); assert.equal(f.sidebar.inert,false);
    f.links[2].click(); assert.equal(f.scrolls(),0);
    f.media.matches=true; f.media.emit("change"); assert.equal(f.sidebar.inert,true);
    f.toggle.click(); assert.equal(f.main.inert,true);
    f.media.matches=false; f.media.emit("change");
    assert.equal(f.sidebar.inert,false); assert.equal(f.main.inert,false);
});

test("shortcuts respect authentication and defer an early agenda selection until modules are loaded", () => {
    const f=fixture(true,false,false);
    assert.equal(f.nav.hidden,true); assert.equal(f.toggle.disabled,true);
    f.area.classList.remove("d-none"); f.flush(f.area);
    assert.equal(f.nav.hidden,false); assert.equal(f.toggle.disabled,false);
    f.shortcuts[1].click(); assert.equal(f.scrolls(),1);
    f.app.hidden=false; f.flush(f.app); assert.equal(f.scrolls(),2);
});

test("every mobile shortcut reuses a real admin menu destination",()=>{
    const menu = [...html.matchAll(/data-secao="([^"]+)"/g)].map(m=>m[1]);
    for (const [,id] of html.matchAll(/data-mobile-section="([^"]+)"/g)) assert.ok(menu.includes(id));
    for (const id of menu) assert.ok(html.includes('id="'+id+'"'));
});
