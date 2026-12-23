/* ----- INICIO - NAVEGACAO MOBILE ADMIN ----- */
document.addEventListener("DOMContentLoaded", () => {
    const media = window.matchMedia("(max-width: 768px)");
    const sidebar = document.getElementById("admin-sidebar");
    const menu = document.getElementById("menu-admin");
    const area = document.getElementById("admin-area");
    const app = document.getElementById("app");
    const header = document.querySelector(".admin-mobile-header");
    const main = document.querySelector(".conteudo");
    const nav = document.querySelector(".admin-mobile-nav");
    const backdrop = document.querySelector(".admin-mobile-backdrop");
    const toggle = document.querySelector(".admin-mobile-menu");
    const more = document.querySelector(".admin-mobile-more");
    const closer = document.querySelector(".admin-mobile-close");
    const notify = document.querySelector(".admin-mobile-notify");
    if (!sidebar || !menu || !area || !app || !header || !main || !nav || !backdrop || !toggle || !more || !closer || !notify) return;
    const links = [...menu.querySelectorAll("[data-secao]")];
    const buttons = [...document.querySelectorAll("[data-mobile-section]")];
    const modules = new Set(["agenda", "config", "bloqueios", "pacotes", "acessos"]);
    let opener = null;
    let pending = null;
    const authorized = () => !area.classList.contains("d-none");
    const opened = () => document.body.classList.contains("admin-mobile-open");

    function syncActive() {
        const active = links.find(link => link.classList.contains("active"))?.dataset.secao || "dashboard";
        const shortcut = active === "agendamentos" ? "agenda" : active;
        for (const button of nav.querySelectorAll("[data-mobile-section]")) {
            if (button.dataset.mobileSection === shortcut) button.setAttribute("aria-current", "page");
            else button.removeAttribute("aria-current");
        }
        if (!["dashboard", "agenda", "clientes"].includes(shortcut)) more.setAttribute("aria-current", "page");
        else more.removeAttribute("aria-current");
        for (const link of links) {
            if (link.dataset.secao === active) link.setAttribute("aria-current", "page");
            else link.removeAttribute("aria-current");
        }
    }

    function setDrawer(open, restore = true) {
        open = open && media.matches && authorized();
        document.body.classList.toggle("admin-mobile-open", open);
        backdrop.hidden = !open;
        sidebar.inert = media.matches && !open;
        header.inert = open;
        main.inert = open;
        nav.inert = open;
        toggle.setAttribute("aria-expanded", String(open));
        more.setAttribute("aria-expanded", String(open));
        if (open) {
            sidebar.setAttribute("role", "dialog");
            sidebar.setAttribute("aria-modal", "true");
            closer.focus();
        } else {
            sidebar.removeAttribute("role");
            sidebar.removeAttribute("aria-modal");
            if (restore && media.matches && opener) opener.focus();
            opener = null;
        }
    }

    function openDrawer(button) {
        opener = button;
        setDrawer(true);
    }

    function syncAccess() {
        const ready = authorized();
        toggle.disabled = !ready;
        notify.disabled = !ready;
        nav.hidden = !ready;
        if (!ready && opened()) setDrawer(false, false);
        if (ready && !app.hidden && pending) {
            const link = pending;
            pending = null;
            link.click();
        }
    }

    function goTo(link) {
        if (!media.matches) return;
        if (opened()) setDrawer(false, false);
        syncActive();
        const section = document.getElementById(link.dataset.secao);
        if (modules.has(link.dataset.secao) && app.hidden) {
            pending = link;
        } else {
            pending = null;
        }
        const title = section?.querySelector("h1, h2, h3, h4");
        const status = document.getElementById("status");
        const focus = (section && !section.closest("[hidden]")) ? title : status;
        if (focus) {
            focus.setAttribute("tabindex", "-1");
            focus.focus({preventScroll: true});
        }
        window.scrollTo({top: 0, left: 0, behavior: "instant"});
    }

    menu.addEventListener("click", event => {
        const link = event.target.closest("[data-secao]");
        if (link && links.includes(link)) goTo(link);
    });
    for (const button of buttons) button.addEventListener("click", () => {
        if (!media.matches || !authorized()) return;
        links.find(link => link.dataset.secao === button.dataset.mobileSection)?.click();
    });
    toggle.addEventListener("click", () => openDrawer(toggle));
    more.addEventListener("click", () => openDrawer(more));
    closer.addEventListener("click", () => setDrawer(false));
    backdrop.addEventListener("click", () => setDrawer(false));
    document.addEventListener("keydown", event => {
        if (!opened()) return;
        if (event.key === "Escape") { event.preventDefault(); setDrawer(false); }
        if (event.key === "Tab") {
            const focusable = [...sidebar.querySelectorAll("a[href],button:not([disabled])")].filter(el => el.getClientRects().length && !el.closest("[hidden]"));
            const first = focusable[0], last = focusable.at(-1);
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }
    });
    media.addEventListener("change", () => { pending = null; setDrawer(false, false); syncActive(); });
    new MutationObserver(syncAccess).observe(area, {attributes: true, attributeFilter: ["class"]});
    new MutationObserver(syncAccess).observe(app, {attributes: true, attributeFilter: ["hidden"]});
    for (const link of links) new MutationObserver(syncActive).observe(link, {attributes: true, attributeFilter: ["class"]});

    // Mantém os dados e ações originais: só acrescenta rótulos aos cartões das tabelas.
    for (const table of area.querySelectorAll(".tabela-container.table-responsive > table")) {
        const labels = [...table.querySelectorAll("thead th")].map(th => th.textContent.trim());
        const tbody = table.tBodies[0];
        if (!labels.length || !tbody) continue;
        table.classList.add("admin-mobile-table");
        table.setAttribute("role", "table");
        table.tHead?.setAttribute("role", "rowgroup");
        tbody.setAttribute("role", "rowgroup");
        for (const row of table.tHead?.rows || []) {
            row.setAttribute("role", "row");
            for (const cell of row.cells) cell.setAttribute("role", "columnheader");
        }
        const labelRows = () => {
            for (const row of tbody.rows) {
                row.setAttribute("role", "row");
                [...row.cells].forEach((cell, index) => {
                    cell.setAttribute("role", "cell");
                    if (cell.colSpan === 1 && labels[index]) cell.dataset.mobileLabel = labels[index];
                });
            }
        };
        labelRows();
        new MutationObserver(labelRows).observe(tbody, {childList: true, subtree: true});
    }
    document.body.classList.add("admin-mobile-ready");
    setDrawer(false, false);
    syncActive();
    syncAccess();
});
/* ----- FIM - NAVEGACAO MOBILE ADMIN ----- */
