export const BASE_MODULES = Object.freeze(['atendimento', 'whatsapp', 'ia', 'leads', 'relatorios']);
export const MODULES = Object.freeze([...BASE_MODULES, 'propriedades', 'reservas', 'checkout']);
export const TENANT_MODES = Object.freeze(['atendimento', 'hospedagem', 'experiencias', 'gastronomia', 'comercio', 'servicos']);
export const failure = (message, code = 'invalid_request', status = 422) => Object.assign(new Error(message), { code, status });

export function assertId(value, label = 'Identificador') {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw failure(`${label} inválido.`, 'invalid_id');
  return value;
}

export function normalizeModules(raw = {}, mode = 'atendimento', previous) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !MODULES.includes(key)) || Object.values(raw).some(value => typeof value !== 'boolean')) throw failure('Selecione somente módulos válidos.', 'invalid_modules');
  const result = previous ? { ...previous } : Object.fromEntries(MODULES.map(key => [key, BASE_MODULES.includes(key) || mode === 'hospedagem' && ['propriedades', 'reservas'].includes(key) || mode === 'experiencias' && key === 'reservas']));
  Object.assign(result, raw);
  if (mode === 'hospedagem' && result.reservas && !result.propriedades) throw failure('Reservas de hospedagem exigem o módulo de propriedades.', 'module_dependency');
  if (result.checkout && mode === 'hospedagem' && (!result.propriedades || !result.reservas)) throw failure('Checkout de hospedagem exige propriedades e reservas.', 'module_dependency');
  return result;
}

export async function resolveActor(repository, actor) {
  const uid = assertId(typeof actor === 'string' ? actor : actor?.uid, 'Usuário');
  const user = await repository.getUser(uid);
  if (!user || user.status !== 'active') throw failure('Acesso não autorizado.', 'access_denied', 403);
  return user;
}

export function requireSuperadmin(user) {
  if (user.platformRole !== 'superadmin') throw failure('Esta ação exige o administrador geral.', 'superadmin_required', 403);
}

export function requireTenantRole(user, tenant, roles = ['admin', 'operator']) {
  if (!tenant) throw failure('Cliente não encontrado.', 'tenant_not_found', 404);
  if (user.platformRole === 'superadmin') return 'superadmin';
  const role = user.memberships?.[tenant.id];
  if (!roles.includes(role)) throw failure('Acesso não autorizado a este cliente.', 'tenant_access_denied', 403);
  if (tenant.status !== 'active') throw failure('Este cliente está suspenso.', 'tenant_suspended', 403);
  return role;
}
