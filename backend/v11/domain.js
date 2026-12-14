"use strict";
class DomainError extends Error {
    constructor(status,message){super(message);this.status=status;}
}
const fail=(status,message)=>{throw new DomainError(status,message)};
const id=v=>{const t=String(v??"");if(!/^[1-9]\d{0,18}$/.test(t)||BigInt(t)>9223372036854775807n)fail(400,"Identificador inválido.");return t;};
const int=(v,min,max)=>{if(typeof v!=="number"||!Number.isInteger(v)||v<min||v>max)fail(400,"Valor inteiro inválido.");return v;};
const text=(v,max)=>{if(typeof v!=="string"||!v.trim()||v.trim().length>max)fail(400,"Texto inválido.");return v.trim();};
const bool=v=>{if(typeof v!=="boolean")fail(400,"Valor lógico inválido.");return v;};
const validDate=v=>{if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+"T12:00:00Z"))||new Date(v+"T12:00:00Z").toISOString().slice(0,10)!==v)fail(400,"Data inválida.");return v;};
const instant=v=>{if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)||!Number.isFinite(Date.parse(v)))fail(400,"Data e hora inválidas.");validDate(v.slice(0,10));return new Date(v);};
const formatter=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
const localParts=t=>Object.fromEntries(formatter.formatToParts(t).filter(p=>p.type!=="literal").map(p=>[p.type,p.value]));
const localDate=t=>{const p=localParts(t);return p.year+"-"+p.month+"-"+p.day;};
const minutesLabel=n=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
function localInstant(date,minutes){
    // Resolve via IANA timezone rather than relying on the server's timezone.
    const base=Date.parse(date+"T00:00:00Z")+minutes*60000;
    let guess=base;
    for(let i=0;i<3;i++){
        const p=localParts(new Date(guess));
        const represented=Date.parse(p.year+"-"+p.month+"-"+p.day+"T"+p.hour+":"+p.minute+":"+p.second+"Z");
        const delta=base-represented;
        if(!delta)return new Date(guess);
        guess+=delta;
    }
    return null;
}
function normalizeSchedule(body){
    if(!Array.isArray(body?.dias)||body.dias.length!==7)fail(400,"Informe os sete dias.");
    const dias=body.dias.map(d=>{
        const dia=int(d.dia,0,6),abertura=int(d.abertura,0,1439),fechamento=int(d.fechamento,1,1440),ativo=bool(d.ativo);
        const pi=d.pausa_inicio===null?null:int(d.pausa_inicio,0,1439);
        const pf=d.pausa_fim===null?null:int(d.pausa_fim,1,1440);
        if(abertura>=fechamento||(pi===null)!==(pf===null)||(pi!==null&&(pi<abertura||pi>=pf||pf>fechamento)))fail(400,"Expediente ou intervalo inválido.");
        return {dia,abertura,fechamento,ativo,pausa_inicio:pi,pausa_fim:pf};
    });
    if(new Set(dias.map(d=>d.dia)).size!==7)fail(400,"Dias repetidos.");
    const intervalo=int(body.intervalo_minutos,5,60);
    if(![5,10,15,20,30,60].includes(intervalo))fail(400,"Intervalo de agenda inválido.");
    return {dias,intervalo_minutos:intervalo,nome:text(body.nome,100),notificacoes_email:bool(body.notificacoes_email)};
}
function slots({date,day,step,duration,busy=[],now=Date.now()}){
    if(!day?.ativo)return [];
    const out=[];
    for(let m=day.abertura;m+duration<=day.fechamento;m+=step){
        if(day.pausa_inicio!==null&&day.pausa_inicio!==undefined&&m<day.pausa_fim&&m+duration>day.pausa_inicio)continue;
        const start=localInstant(date,m),end=localInstant(date,m+duration);
        if(!start||!end||start.getTime()<=now||end-start!==duration*60000)continue;
        if(busy.some(x=>start<new Date(x.fim)&&end>new Date(x.inicio)))continue;
        out.push({horario:minutesLabel(m),data_hora:start.toISOString()});
    }
    return out;
}
function packageInput(body){
    const raw=body.preco;
    if(typeof raw!=="number"||!Number.isFinite(raw)||raw<0||raw>9999999999.99||Math.abs(raw*100-Math.round(raw*100))>0.0001)fail(400,"Preço inválido.");
    return {nome:text(body.nome,100),quantidade:int(body.quantidade,1,100),preco:raw.toFixed(2),validade_dias:body.validade_dias===null?null:int(body.validade_dias,1,730),servico_id:body.servico_id===null?null:id(body.servico_id),ativo:bool(body.ativo)};
}
module.exports={DomainError,fail,id,int,text,bool,validDate,instant,localDate,localInstant,normalizeSchedule,slots,packageInput};
