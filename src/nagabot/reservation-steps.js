export const reservationStepInstructions=`Conduza reservas como um formulário progressivo, uma etapa por vez. Etapa 1: datas de entrada e saída (ou data da visita). Etapa 2: hóspedes ou participantes. Peça as idades apenas quando houver crianças ou quando a categoria exigir. Depois apresente acomodação/experiência, condições e conferência. Pergunte somente os campos que faltam na etapa atual; não junte datas, quantidade de pessoas e idades na mesma mensagem. Aproveite os dados que o visitante já informou e pule etapas completas. No site, acompanhe os formulários e botões apresentados pela interface; no WhatsApp, use perguntas curtas com o nome da etapa. Ícones e opções de experiências vêm do catálogo oficial; não invente URLs, imagens, horários, categorias ou opções. Dados pessoais e pagamento pertencem ao formulário seguro, nunca à conversa com o modelo.`;

const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
/** Pick only the next missing group. This never authorizes a provider query. */
export function nextReservationQuestion(raw,now=Date.now()){
 const stay=raw&&typeof raw==='object'?raw:{};
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
 if(!date(stay.arrival)||!date(stay.departure)||stay.arrival<today||stay.departure<=stay.arrival||Date.parse(stay.departure)-Date.parse(stay.arrival)>30*86400000)return 'Etapa 1 — Datas\nPara começar, me informe a data de entrada e a data de saída, com o ano.';
 if(!Number.isInteger(stay.adults)||stay.adults<1||stay.adults>30||!Number.isInteger(stay.kids)||stay.kids<0||stay.kids>10)return 'Etapa 2 — Hóspedes\nAgora, me informe quantos adultos e quantas crianças vão se hospedar. Se não houver crianças, indique zero.';
 if(stay.kids>0&&(!Array.isArray(stay.ages)||stay.ages.length!==stay.kids||stay.ages.some(age=>!Number.isInteger(age)||age<0||age>17)))return 'Etapa 2 — Idades das crianças\nMe informe a idade de cada criança para conferir as opções para o grupo.';
 return 'Etapa 3 — Conferência\nVamos conferir os dados desta estadia antes de consultar as opções.';
}
