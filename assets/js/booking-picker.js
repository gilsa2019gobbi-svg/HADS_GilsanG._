// ----- INICIO - SELETORES PERSONALIZADOS BILHALVA -----
document.addEventListener("DOMContentLoaded", () => {
    const dialog = document.getElementById("booking-picker");
    const title = document.getElementById("booking-picker-title");
    const list = document.getElementById("booking-picker-list");
    const close = document.getElementById("booking-picker-close");
    // O seletor nativo continua disponível se o navegador não suportar dialog.
    if (!dialog || !title || !list || !close || typeof dialog.showModal !== "function" ||
        typeof MutationObserver !== "function") return;

    const config = [
        ["servico", "Escolha o serviço"],
        ["barbeiro", "Escolha o barbeiro"],
        ["horario", "Escolha o horário"]
    ];
    const fields = [];
    let active = null;
    const available = select => Array.from(select.options).filter(option => option.value && !option.disabled);
    const selectedText = select => select.options[select.selectedIndex]?.textContent || "Selecione uma opção";

    function sync(field) {
        const {select, trigger, caption} = field;
        caption.textContent = selectedText(select);
        trigger.disabled = select.disabled || available(select).length === 0;
    }

    function span(className, value) {
        const element = document.createElement("span");
        element.className = className;
        if (value !== undefined) element.textContent = value;
        return element;
    }

    function render(field, focus = false) {
        list.replaceChildren();
        list.dataset.kind = field.select.id;
        const options = available(field.select);
        let first = null, chosen = null;
        for (const option of options) {
            const item = document.createElement("button");
            item.type = "button";
            item.className = "booking-picker-option";
            item.setAttribute("aria-pressed", String(option.value === field.select.value));
            const mark = span("booking-picker-mark");
            mark.setAttribute("aria-hidden", "true");
            const copy = span("booking-picker-copy");
            copy.appendChild(span("booking-picker-name", option.dataset.nome || option.textContent));
            if (option.dataset.detalhe) copy.appendChild(span("booking-picker-detail", option.dataset.detalhe));
            item.append(mark, copy);
            if (option.dataset.preco) item.appendChild(span("booking-picker-price", option.dataset.preco));
            item.addEventListener("click", () => {
                if (active !== field || !available(field.select).includes(option)) return;
                field.select.value = option.value;
                // O mesmo evento alimenta a consulta de horários e validação existentes.
                field.select.dispatchEvent(new Event("change", {bubbles:true}));
                sync(field);
                dialog.close();
            });
            list.appendChild(item);
            if (!first) first = item;
            if (option.value === field.select.value) chosen = item;
        }
        if (!first) {
            const empty = document.createElement("p");
            empty.className = "booking-picker-empty";
            empty.textContent = selectedText(field.select);
            list.appendChild(empty);
        }
        if (focus) (chosen || first || close).focus();
        else list.scrollTop = 0;
    }

    function open(field) {
        sync(field);
        if (field.trigger.disabled || dialog.open) return;
        active = field;
        title.textContent = field.title;
        render(field);
        try {
            dialog.showModal();
        } catch (_) {
            active = null;
            // Recupera o controle nativo se showModal falhar.
            field.select.hidden = false;
            field.trigger.hidden = true;
            field.label.htmlFor = field.select.id;
            field.select.focus();
            return;
        }
        field.trigger.setAttribute("aria-expanded", "true");
        const target = list.querySelector('[aria-pressed="true"]') || list.querySelector("button") || close;
        target.focus();
        // Mantém o diálogo rolável sem mover o formulário abaixo.
    }

    dialog.addEventListener("close", () => {
        if (!active) return;
        const field = active;
        active = null;
        field.trigger.setAttribute("aria-expanded", "false");
        if (!field.trigger.disabled) field.trigger.focus({preventScroll:true});
    });
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
        if (event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });

    for (const [id, prompt] of config) {
        const select = document.getElementById(id);
        const label = document.querySelector('label[for="' + id + '"]');
        if (!select || !label) continue;
        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.id = id + "-picker-trigger";
        trigger.className = "form-select booking-picker-trigger";
        trigger.setAttribute("aria-haspopup", "dialog");
        trigger.setAttribute("aria-controls", dialog.id);
        trigger.setAttribute("aria-expanded", "false");
        label.id = id + "-picker-label";
        const caption = span("booking-picker-caption");
        caption.id = id + "-picker-value";
        trigger.setAttribute("aria-labelledby", label.id + " " + caption.id);
        trigger.appendChild(caption);
        const field = {select, trigger, label, caption, title:prompt};
        trigger.addEventListener("click", () => open(field));
        select.addEventListener("change", () => sync(field));
        select.addEventListener("invalid", event => {
            if (trigger.hidden) return;
            event.preventDefault();
            if (!trigger.disabled) { trigger.focus(); open(field); }
        });
        const observer = new MutationObserver(() => {
            sync(field);
            if (active === field && dialog.open) render(field, list.contains(document.activeElement));
        });
        observer.observe(select, {childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:["disabled", "selected", "value"]});
        select.insertAdjacentElement("afterend", trigger);
        label.htmlFor = trigger.id;
        select.hidden = true;
        sync(field);
        fields.push(field);
    }
    window.addEventListener("pageshow", () => fields.forEach(sync));
});
// ----- FIM - SELETORES PERSONALIZADOS BILHALVA -----
