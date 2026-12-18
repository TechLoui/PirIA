import {createHash} from 'node:crypto';
import {failure} from './policy.js';

const fold = value => value.normalize('NFD').replace(/\p{Diacritic}/gu,'').trim().toLowerCase();
const invalid = message => failure(message,'DAY_WORK_INTERVIEW',422);
const tasks = {
  limpeza:'limpeza de ambientes', camareira:'arrumação e conferência de quartos',
  cozinha:'preparo e organização de alimentos', garcom:'atendimento de mesas',
  recepcao:'recepção de hóspedes', jardinagem:'cuidados com jardins',
  manutencao:'manutenção de instalações', eventos:'montagem e apoio a eventos', gerais:'serviços gerais',
};
const special = [
  [/cafe da manha/,'organização do café da manhã'], [/piscina/,'cuidados na área da piscina'],
  [/check.?in/,'check-in de hóspedes'], [/enxova|roupa de cama/,'troca de enxoval'],
  [/banheir[oa]s?\b/,'higienização de banheiros'], [/poda\b/,'poda de plantas'],
  [/banquete|buf[eê]|buffet/,'serviço de bufê'], [/caixa\b/,'operação de caixa'],
];
const taskFor = job => {
  const specific=special.find(([re])=>re.test(fold(job.description)))?.[1];
  return tasks[job.role]+(specific?' com foco em '+specific:'');
};
const sensitive = /\b(?:idade|anos de idade|nascimento|filh\w*|estado civil|casad\w*|solteir\w*|sexo|genero|sexual\w*|homens?|homem|mulher\w*|relig\w*|igreja|politic\w*|partido|sindicat\w*|cor|raca|etni\w*|origem|nacionalidade|grav\w*|gestante|saude|doenca\w*|deficien\w*|pcd|diagnostic\w*|medicamento\w*|altura|peso|foto\w*|endereco|cep|bairro|mora|documento\w*|cpf|cnpj|rg|pix|banco|senha|telefone|whatsapp|contato|email|e-mail|celular|recebimento)\b/;
export const privateData = text => /(?:\d[\s./()+-]*){9}|\b(?:[a-z0-9][./-]?){12}-?\d{2}\b|@|https?:|www\.|\b(?:cpf|cnpj|pix|senha)\b/i.test(text);
function professional(text,max) {
  if(typeof text!=='string'||text.trim().length<2||text.length>max||/[<>\x00-\x1f]/.test(text)||privateData(text))
    throw invalid('Use de 2 a '+max+' caracteres, sem contato, links ou documentos.');
  return text.trim();
}

export function interviewConfig(raw) {
  if(raw===null||raw===undefined)return null;
  if(raw.mode!=='auto'||Object.keys(raw).some(key=>!['mode','questions'].includes(key))||
     !Array.isArray(raw.questions)||raw.questions.length>2)throw invalid('Escolha a entrevista automática com até duas perguntas extras.');
  const questions=raw.questions.map(value=>{
    const q=professional(value,140);
    if(sensitive.test(fold(q))||!q.endsWith('?')||q.indexOf('?')!==q.length-1)
      throw invalid('Faça uma pergunta por vez, só sobre a atividade profissional, terminando com “?”.');
    return q;
  });
  if(new Set(questions.map(fold)).size!==questions.length)throw invalid('Use perguntas diferentes.');
  return {mode:'auto',questions};
}

// New applications change the revision, but do not invalidate another worker's review.
export const offerId = job => createHash('sha256').update(JSON.stringify(
  ['id','tenantId','businessName','role','date','startTime','endTime','area','location','amountCents','slots','description']
    .map(key=>job[key]).concat([job.interview?.questions??null])
)).digest('hex');

export function interviewSteps(job,answers=[]) {
  if(!job.interview)return [];
  const task=taskFor(job);
  const steps=[{key:'available',text:'Em '+job.date.split('-').reverse().join('/')+', consegue cumprir o horário das '+job.startTime+' às '+job.endTime+(job.area==='rural'?' na zona rural':'')+'?',options:['Sim','Parcial','Não']}];
  if(answers[0]&&answers[0]!=='Sim')steps.push({key:'hours',text:'Que horário você poderia combinar com a empresa nesse dia?'});
  const practice=answers[steps.length];
  steps.push({key:'practice',text:'Você já trabalhou com '+task+'?',options:['Sim','Não']});
  steps.push({key:'example',text:practice==='Sim'?'Conte um exemplo de como você fez esse trabalho de '+task+'.':'Em quais tarefas de '+task+' você gostaria de receber orientação?'});
  job.interview.questions.forEach((text,i)=>steps.push({key:'extra'+i,text}));
  return steps;
}
export function interviewAnswer(step,value) {
  const answer=professional(value,180);
  if(!step?.options)return answer;
  const normalized=fold(answer).replace(/[!.]+$/,'');
  const option=step.options.find(x=>fold(x)===normalized);
  if(option)return option;
  if(step.key==='available'&&/^(em parte|so um periodo|parcialmente|apenas parte)$/.test(normalized))return 'Parcial';
  if(/^(consigo|posso|ja trabalhei|tenho experiencia|com certeza)$/.test(normalized))return 'Sim';
  if(/^(nao consigo|nunca|ainda nao|nao tenho experiencia|sem experiencia)$/.test(normalized))return 'Não';
  throw invalid('Responda com uma destas opções: '+step.options.join(', ')+'.');
}
export function reviewInterview(job,answers) {
  if(!Array.isArray(answers)||answers.length!==interviewSteps(job,answers).length)throw invalid('Termine a entrevista antes de confirmar.');
  const rows=interviewSteps(job,answers).map((step,i)=>{
    if(interviewAnswer(step,answers[i])!==answers[i])throw invalid('Revise sua resposta.');
    return {key:step.key,question:step.text,answer:answers[i]};
  });
  return rows;
}
