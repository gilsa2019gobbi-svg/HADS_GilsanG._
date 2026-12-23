"use strict";
document.addEventListener("DOMContentLoaded",async()=>{
    const button=document.getElementById("atendimento-whatsapp");
    const notice=document.getElementById("atendimento-aviso");
    if(!button || !notice)return;
    try{
        const response=await fetch("/api/atendimento",{cache:"no-store"});
        if(!response.ok)throw Error();
        const {whatsapp}=await response.json();
        if(!/^55[1-9]\d{9,10}$/.test(whatsapp)){
            notice.textContent="O WhatsApp ainda não está disponível. Você pode agendar pelo site.";
            return;
        }
        button.href="https://wa.me/"+whatsapp;
        button.hidden=false;
        notice.textContent="Dúvidas sobre um serviço ou horário? Fale com a equipe.";
    }catch{
        notice.textContent="Não foi possível consultar o WhatsApp agora. Tente novamente mais tarde.";
    }
});
