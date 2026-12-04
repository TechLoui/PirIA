import { randomUUID } from 'node:crypto';
import { assertId, failure, requireTenantRole } from './policy.js';
import { normalizeTenantProfile } from './profile.js';

export const REVISION_FIELDS = Object.freeze({ summary: 'Apresentação', address: 'Endereço', website: 'Site', instagram: 'Instagram', phone: 'Telefone', whatsapp: 'WhatsApp', mapsUrl: 'Localização no mapa', reservationUrl: 'Link de reservas', serviceNotes: 'Orientações do atendimento' });
const profileKeys = ['businessName', 'businessCategory', ...Object.keys(REVISION_FIELDS), 'location', 'photos'];
export const revisionError = (code, message, status = 422) => failure(message, 'profile_ai_' + code, status);
export const profileFields = profile => Object.fromEntries(profileKeys.filter(key => profile?.[key] !== undefined).map(key => [key, structuredClone(profile[key])]));
export const plain = value => value && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const safeText = (value, limit) => typeof value === 'string' && value.length <= limit && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);

/** Proposed text must be extractable from the client's request. The model may
 * select a field and replace a specific existing note, never invent new facts. */
export function buildProfileRevision(profile, tenantId, instruction, output) {
  if (!plain(output) || Object.keys(output).some(key => !['changes', 'explanation'].includes(key)) || !Array.isArray(output.changes) || !output.changes.length || output.changes.length > 8 || !safeText(output.explanation || '', 500)) throw revisionError('invalid_output', 'Não foi possível interpretar as alterações. Explique de outra forma.');
  const values = profileFields(profile), fields = new Set();
  for (const change of output.changes) {
    if (!plain(change) || Object.keys(change).some(key => !['field', 'operation', 'value', 'oldText', 'evidence'].includes(key)) || !Object.hasOwn(REVISION_FIELDS, change.field) || !safeText(change.value ?? '', 2000) || !safeText(change.evidence, 2000) || !change.evidence.trim() || !instruction.includes(change.evidence)) throw revisionError('invalid_output', 'A proposta contém uma informação que não foi solicitada.');
    const { field, operation, value = '' } = change;
    if (operation === 'clear') {
      if (value || change.oldText !== undefined || field === 'serviceNotes') throw revisionError('invalid_output', 'Confira a informação que deseja remover.');
      values[field] = '';
    } else {
      if (!value.trim() || !instruction.includes(value)) throw revisionError('unsupported_fact', 'A proposta deve usar as informações exatas que você informou.');
      if (field === 'serviceNotes' && operation === 'append') values[field] = [values[field], value.trim()].filter(Boolean).join('\n');
      else if (field === 'serviceNotes' && operation === 'replace_text' && safeText(change.oldText, 500) && change.oldText.trim() && (values[field] || '').includes(change.oldText)) values[field] = values[field].replace(change.oldText, value.trim());
      else if (field !== 'serviceNotes' && operation === 'set' && change.oldText === undefined) {
        // A typed handle is sufficient evidence. Only construct this fixed
        // official URL after the exact literal has passed the request check.
        values[field] = field === 'instagram' && /^@[A-Za-z0-9._]{1,30}$/.test(value.trim())
          ? 'https://www.instagram.com/' + value.trim().slice(1) + '/'
          : value.trim();
        if (field === 'instagram') {
          let link; try { link = new URL(values[field]); } catch { throw revisionError('invalid_output', 'Informe o Instagram como @usuario ou um link oficial.'); }
          if (link.protocol !== 'https:' || !['instagram.com', 'www.instagram.com'].includes(link.hostname)) throw revisionError('invalid_output', 'Use um perfil do domínio oficial do Instagram.');
        }
      }
      else throw revisionError('invalid_output', 'Não foi possível conferir esta alteração.');
    }
    fields.add(field);
  }
  const normalized = normalizeTenantProfile(values, tenantId), patch = {}, changes = [];
  for (const field of fields) if ((profile[field] || '') !== normalized[field]) {
    patch[field] = normalized[field];
    changes.push({ field, label: REVISION_FIELDS[field], before: profile[field] || '', after: normalized[field] });
  }
  if (!changes.length) throw revisionError('no_changes', 'As informações já estão assim. Nenhuma alteração é necessária.');
  return { patch, changes, explanation: (output.explanation || '').trim() };
}

export function revisionAccess(tenant, user) {
  if (!user || user.status !== 'active') throw revisionError('access_denied', 'Acesso não autorizado.', 403);
  requireTenantRole(user, tenant, ['admin']);
  if (tenant.status !== 'active' || tenant.modules?.ia !== true && user.platformRole !== 'superadmin') throw revisionError('module_disabled', 'A assistente não está habilitada neste cliente.', 403);
}

export function assertProfileVersion(tenant, expectedVersion) {
  if (typeof expectedVersion !== 'string' || expectedVersion !== (tenant.businessProfile?.version || '')) throw revisionError('version_changed', 'As informações foram atualizadas. Recarregue antes de continuar.', 409);
}

/** Called inside both repository transactions, using the persisted proposal. */
export function applyStoredProfileRevision({ tenant, user, preview, tenantId, previewId, expectedVersion, at }) {
  assertId(tenantId); assertId(previewId); revisionAccess(tenant, user);
  if (!preview || preview.id !== previewId || preview.tenantId !== tenantId || preview.actorUid !== user.uid) throw revisionError('not_found', 'Proposta não encontrada neste acesso.', 404);
  if (preview.status !== 'pending') throw revisionError('already_used', 'Esta proposta já foi aplicada.', 409);
  if (!Number.isFinite(Date.parse(preview.expiresAt)) || Date.parse(preview.expiresAt) <= Date.parse(at)) throw revisionError('expired', 'Esta proposta expirou. Peça uma nova revisão.', 409);
  if (preview.expectedVersion !== expectedVersion) throw revisionError('version_changed', 'A proposta pertence a outra versão das informações.', 409);
  assertProfileVersion(tenant, expectedVersion);
  if (!plain(preview.patch) || !Object.keys(preview.patch).length || Object.keys(preview.patch).some(key => !Object.hasOwn(REVISION_FIELDS, key))) throw revisionError('invalid_output', 'A proposta não pode ser aplicada.');
  const existing = tenant.businessProfile || {}, normalized = normalizeTenantProfile({ ...profileFields(existing), ...preview.patch }, tenantId);
  const patch = Object.fromEntries(Object.keys(preview.patch).map(key => [key, normalized[key]]));
  const businessProfile = { ...existing, ...patch, status: 'draft', version: randomUUID(), submittedAt: null, updatedAt: at, updatedBy: user.uid, createdAt: existing.createdAt || at };
  return { tenant: { ...tenant, businessProfile, updatedAt: at }, preview: { ...preview, status: 'applied', appliedAt: at, appliedVersion: businessProfile.version }, profile: businessProfile };
}
