import {randomUUID} from 'node:crypto';
import {assertId,failure,requireTenantRole,resolveActor} from './policy.js';
import {DEFAULT_BOOKING_CONFIRMATION_TEMPLATE,validateBookingConfirmationTemplate} from './booking-notifications.js';
import {defaultTenantWorkspaceSettings} from './tenant-workspace.js';

const configOf=record=>({enabled:record?.bookingNotifications?.enabled===true,template:record?.bookingNotifications?.template||DEFAULT_BOOKING_CONFIRMATION_TEMPLATE,version:record?.bookingNotifications?.version||''});
const invalid=()=>failure('Confira a mensagem e a configuração das confirmações.','booking_notifications_invalid',422);
const requireModules=tenant=>{
 if(!tenant||tenant.status!=='active'||tenant.mode!=='hospedagem'||tenant.modules?.reservas!==true||tenant.modules?.whatsapp!==true||tenant.modules?.atendimento!==true)throw failure('Confirmações de hospedagem não estão habilitadas neste estabelecimento.','booking_notifications_module_disabled',403);
};

/** Template management does not activate an undocumented event source or send a
 * message. The runtime must supply an authoritative PMS booking verifier. */
export function createBookingNotificationSettingsService({repository,notifications,whatsapp,now=Date.now}){
 const access=async(actor,tenantId,write=false)=>{
  assertId(tenantId);const user=await resolveActor(repository,actor),tenant=await repository.getTenant(tenantId);requireTenantRole(user,tenant,write?['admin']:['admin','operator']);requireModules(tenant);return{user,tenant};
 };
 const read=async(actor,tenantId)=>{
  const{user}=await access(actor,tenantId),record=await repository.getTenantWorkspaceRecord(tenantId,'settings','main');
  const sourceConfigured=notifications?.status?.().configured===true,connection=whatsapp?.status?await whatsapp.status(tenantId):{status:'not_configured'};
  const list=notifications?.list?await notifications.list(user.uid,tenantId):{notifications:[]};
  return{settings:configOf(record),readiness:{sourceConfigured,whatsappConnected:connection.status==='connected',reason:!sourceConfigured?'Aguardando configurar e validar o evento de confirmação do Artax.':connection.status!=='connected'?'Conecte o WhatsApp da pousada para enviar as confirmações.':''},notifications:list.notifications||[]};
 };
 return{
  get:read,
  async save(actor,tenantId,raw){
   const{user}=await access(actor,tenantId,true);
   if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).some(key=>!['enabled','template','expectedVersion'].includes(key))||typeof raw.enabled!=='boolean'||typeof raw.expectedVersion!=='string'||raw.expectedVersion.length>128)throw invalid();
   const template=validateBookingConfirmationTemplate(raw.template);
   if(raw.enabled&&notifications?.status?.().configured!==true)throw failure('O evento de confirmação do Artax precisa ser configurado e validado antes da ativação.','booking_notifications_source_pending',409);
   await repository.updateTenantWorkspaceRecord(tenantId,'settings','main',(previous,{tenant})=>{
    requireModules(tenant);const current=configOf(previous);
    if(current.version!==raw.expectedVersion)throw failure('A mensagem foi alterada. Reabra o editor antes de salvar.','booking_notifications_version_changed',409);
    return{...previous,id:'main',tenantId,ai:previous?.ai||defaultTenantWorkspaceSettings().ai,bookingNotifications:{enabled:raw.enabled,template,version:randomUUID(),updatedAt:new Date(now()).toISOString(),updatedBy:user.uid},updatedAt:new Date(now()).toISOString()};
   },{actorUid:user.uid,module:'whatsapp',roles:['admin']});
   await repository.appendAudit({actorUid:user.uid,tenantId,action:'tenant.booking_notification_settings_saved',at:new Date(now()).toISOString(),enabled:raw.enabled}).catch(()=>{});
   return read(user.uid,tenantId);
  },
 };
}
