import {createHmac,createHash} from 'node:crypto';
const BASE='https://serra-do-ju-production.up.railway.app';
export const SERRA_TENANT='3bb6f568-4b0b-4e0c-8e00-387c61836342';
export const SERRA_BUSINESS='tenant-'+SERRA_TENANT;
const properties={arrival:{type:'string',description:'YYYY-MM-DD informado pelo visitante; omita se não souber.'},departure:{type:'string'},adults:{type:'integer',minimum:1,maximum:4},kids:{type:'integer',minimum:0,maximum:4},ages:{type:'array',maxItems:4,items:{type:'integer',minimum:0,maximum:17}},first_name:{type:'string',maxLength:80},last_name:{type:'string',maxLength:100},email:{type:'string',maxLength:150},phone:{type:'string',maxLength:20},categoryPreference:{type:'string',maxLength:160},paymentMethod:{type:'string',enum:['pix','credit']},installments:{type:'integer',minimum:1,maximum:12}};
export const serraContinuationTool={type:'function',function:{name:'continuar_reserva_serra',description:'Salva somente os dados já informados e gera link temporário para continuar na própria pousada. Cartão abre a etapa de pagamento com o restante preenchido. Não reserva, cobra ou confirma disponibilidade. Pode salvar resumo parcial; nunca invente campos.',parameters:{type:'object',additionalProperties:false,properties:{draft:{type:'object',additionalProperties:false,properties}},required:['draft']}}};
export const serraContinuationInstructions=`Para continuar a reserva, use continuar_reserva_serra com apenas os dados explicitamente fornecidos na conversa. Preserve nome, sobrenome, datas, adultos, crianças, idades, e-mail, telefone, categoria e pagamento informados. Não assuma datas, ano, duas pessoas ou ausência de crianças. Não peça CPF, cartão, CVV ou senhas no chat; serão tratados no formulário da pousada. Se o visitante pedir cartão, use paymentMethod credit. O link abre a página da Serra na etapa de pagamento, mantendo o resumo, e permite completar campos faltantes. A ferramenta não cria reserva, Pix ou cobrança e pode funcionar mesmo com tarifas pendentes. Não diga que a reserva está feita ou o pagamento habilitado. Links somente os retornados pela ferramenta. Se ainda faltar informação, pergunte um detalhe por vez ou ofereça continuar no formulário sem inventar dados.`;
const fault=()=>Object.assign(Error('Não foi possível preparar a continuação agora.'),{code:'SERRA_CONTINUATION_UNAVAILABLE',status:503});
export function createSerraContinuation({repository,env=process.env,fetchImpl=fetch}={}){
 const secret=env.PIRIA_SERRA_ASSISTANT_SECRET;
 const configured=env.PIRIA_SERRA_ASSISTANT_ENABLED==='true'&&env.PIRIA_SERRA_ASSISTANT_TENANT_ID===SERRA_TENANT&&/^[\w-]{48,128}$/.test(secret||'');
 return{configured,async conversation({conversationId,message,requestId,source='whatsapp',signal}){
  if(!configured||typeof conversationId!=='string'||!conversationId||conversationId.length>200||typeof message!=='string'||message.length>1800)throw fault();
  const tenant=await repository.getTenant(SERRA_TENANT);if(tenant?.status!=='active'||tenant.modules?.ia!==true||tenant.catalogueBusinessId!==SERRA_BUSINESS)throw fault();
  const conversation=createHmac('sha256',secret).update(SERRA_TENANT+'|'+conversationId).digest('hex');
  const response=await fetchImpl(BASE+'/api/booking/piria-conversation',{method:'POST',redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(40000)]):AbortSignal.timeout(40000),headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({conversation,requestId:createHash('sha256').update(String(requestId)).digest('hex'),message,source})});
  if(!response.ok||!/^application\/json/i.test(response.headers.get('content-type')||''))throw fault();
  let bytes=0;const parts=[];for await(const c of response.body){bytes+=c.length;if(bytes>12000)throw fault();parts.push(Buffer.from(c));}const result=JSON.parse(Buffer.concat(parts).toString('utf8'));
  if(result.provider!=='piria'||result.exclusive!==true||typeof result.reply!=='string'||result.reply.length>6000||result.reservationCreated!==false)throw fault();return result.reply;
 },async handoff({draft,source='piria',signal}){
  if(!configured||!draft||typeof draft!=='object'||Array.isArray(draft)||Object.keys(draft).some(k=>!Object.hasOwn(properties,k))||JSON.stringify(draft).length>4000||!['piria','whatsapp','simulation'].includes(source))throw fault();
  const [tenant,business]=await Promise.all([repository.getTenant(SERRA_TENANT),repository.getBusiness(SERRA_BUSINESS)]);
  if(tenant?.status!=='active'||tenant.modules?.ia!==true||tenant.catalogueBusinessId!==SERRA_BUSINESS||business?.tenantId!==SERRA_TENANT||business.publicationStatus!=='published')throw fault();
  const response=await fetchImpl(BASE+'/api/booking/piria-handoff',{method:'POST',redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(12000)]):AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({draft,source})});
  if(!response.ok||!/^application\/json/i.test(response.headers.get('content-type')||''))throw fault();
  let size=0;const chunks=[];for await(const c of response.body){size+=c.length;if(size>4000)throw fault();chunks.push(Buffer.from(c));}const result=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const url=new URL(result.url);if(url.origin!==BASE||url.pathname!=='/reserva'||url.search||!/^#continuar=[\w-]{43}$/.test(url.hash)||result.reservationCreated!==false||result.paymentCreated!==false)throw fault();
  return{url:url.href,reply:'Seu planejamento pode continuar na página da Serra do Juá, com os dados que você informou já preenchidos. Confira o resumo e complete o que faltar. Nenhuma reserva ou cobrança foi criada.\n\n'+url.href};
 }};
}
