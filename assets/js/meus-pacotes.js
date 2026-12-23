"use strict";
document.addEventListener("DOMContentLoaded",()=>{
    const details=document.getElementById("meus-pacotes");
    const target=document.getElementById("saldo-pacotes");
    let busy=false;
    details.addEventListener("toggle",async()=>{
        if(!details.open||busy)return;busy=true;target.textContent="Consultando saldo...";
        try{
            const r=await fetch("/api/v11/me/pacotes",{credentials:"same-origin",cache:"no-store"});
            const data=await r.json();
            if(!r.ok)throw new Error(data.mensagem||"Não foi possível consultar seus pacotes.");
            target.replaceChildren();
            if(!data.pacotes.length)target.textContent="Você ainda não possui pacotes.";
            for(const p of data.pacotes){
                const row=document.createElement("p"),title=document.createElement("strong");
                title.textContent=p.nome;row.append(title,document.createElement("br"));
                const expiration=p.expira_em?new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short"}).format(new Date(p.expira_em)):"Sem vencimento";
                row.append("Saldo: "+p.saldo+"/"+p.quantidade+" • "+expiration+(p.expira_em&&new Date(p.expira_em)<=new Date()?" (expirado)":""));target.append(row);
            }
        }catch(e){target.textContent=e.message;}finally{busy=false;}
    });
    // Link only for staff/admin accounts. The API still validates every operation.
    fetch("/api/v11/gestao/me?opcional=1",{credentials:"same-origin",cache:"no-store"}).then(async r=>{if(r.ok&&(await r.json()).acesso)document.getElementById("link-gestao-v11").hidden=false;}).catch(()=>{});
});
