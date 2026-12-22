"use strict";

// ----- INICIO - INSTALACAO PWA -----
(() => {
    let installEvent = null;
    const mode = window.matchMedia("(display-mode: standalone)");
    let installed = mode.matches || navigator.standalone === true;
    const buttons = () => Array.from(document.querySelectorAll("[data-bilhalva-install]"));
    function render() { buttons().forEach(button => { button.hidden = installed; }); }
    window.addEventListener("beforeinstallprompt", event => {
        event.preventDefault();
        installEvent = event;
    });
    window.addEventListener("appinstalled", () => {
        installed = true;
        installEvent = null;
        render();
    });
    if (mode.addEventListener) mode.addEventListener("change", () => {
        installed = mode.matches || navigator.standalone === true;
        render();
    });
    function instructions() {
        const apple = /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
            (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
        const android = /Android/i.test(navigator.userAgent);
        if (apple) return [
            "Abra o site no Safari (se estiver em outro aplicativo).",
            "Toque em Compartilhar e procure Adicionar à Tela de Início.",
            "Se aparecer Abrir como App da Web, mantenha essa opção ativada. Toque em Adicionar."
        ];
        if (android) return [
            "Abra este site no Chrome, caso esteja dentro de outro aplicativo.",
            "Toque no menu de três pontos do navegador.",
            "Escolha Instalar aplicativo ou Adicionar à tela inicial e confirme."
        ];
        return [
            "Abra o site no Chrome ou Edge (ou Safari no Mac).",
            "Procure Instalar aplicativo no menu do navegador ou na barra de endereço. No Safari do Mac, procure Adicionar ao Dock.",
            "Confirme a instalação, se a opção estiver disponível."
        ];
    }
    function showInstructions(trigger) {
        const steps = instructions();
        if (typeof HTMLDialogElement === "undefined" || !HTMLDialogElement.prototype.showModal) {
            window.alert("Instalar Barbearia Bilhalva\n\n" + steps.map((s,i) => (i+1)+". "+s).join("\n"));
            return;
        }
        const dialog = document.createElement("dialog");
        dialog.className = "bilhalva-install-dialog";
        dialog.setAttribute("aria-labelledby", "bilhalva-install-title");
        const title = document.createElement("h2");
        title.id = "bilhalva-install-title";
        title.textContent = "Instalar Barbearia Bilhalva";
        const intro = document.createElement("p");
        intro.textContent = "Adicione o aplicativo à sua tela inicial para agendar com mais facilidade.";
        const list = document.createElement("ol");
        steps.forEach(step => {
            const item = document.createElement("li");
            item.textContent = step;
            list.appendChild(item);
        });
        const close = document.createElement("button");
        close.type = "button";
        close.className = "bilhalva-install";
        close.textContent = "Entendi";
        close.addEventListener("click", () => dialog.close());
        dialog.append(title, intro, list, close);
        dialog.addEventListener("close", () => { dialog.remove(); trigger.focus(); });
        document.body.appendChild(dialog);
        dialog.showModal();
        close.focus();
    }
    async function requestInstall(event) {
        const trigger = event.currentTarget;
        if (installed) return;
        if (installEvent) {
            const prompt = installEvent;
            installEvent = null;
            try {
                await prompt.prompt();
                const result = await prompt.userChoice;
                if (result.outcome === "accepted") { installed = true; render(); }
                return;
            } catch (_) { /* instrucoes manuais em navegadores sem suporte */ }
        }
        showInstructions(trigger);
    }
    function init() {
        buttons().forEach(button => button.addEventListener("click", requestInstall));
        render();
        if ("serviceWorker" in navigator && window.isSecureContext) {
            navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
                .catch(error => console.warn("Instalação PWA indisponível:", error.message));
        }
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, {once:true});
    else init();
})();
// ----- FIM - INSTALACAO PWA -----
