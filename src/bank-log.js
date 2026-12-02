const banks = new Set(['itau', 'rede']);
const operations = new Set(['oauth', 'pix_create', 'pix_status', 'webhook_register', 'card_authorize', 'card_capture', 'card_refund']);
const statuses = new Set(['ATIVA', 'CONCLUIDA', 'REMOVIDA_PELO_USUARIO_RECEBEDOR', 'REMOVIDA_PELO_PSP',
  'Pending', 'Approved', 'Canceled', 'Cancelled', 'Declined', 'Authorized', 'Captured', 'Failed', 'SIMULATED']);
// Only codes already handled by these adapters and standard OAuth error names.
// Unknown upstream strings are omitted, even if they look like a diagnostic.
const codes = new Set(['00', '63', '220', '359', 'invalid_request', 'invalid_client', 'invalid_grant',
  'unauthorized_client', 'unsupported_grant_type', 'invalid_scope', 'access_denied', 'temporarily_unavailable', 'server_error']);

/** Closed allowlist: never pass bank bodies, identifiers, amounts or free text. */
export function logBankEvent(bank, operation, { http, status, code } = {}, level = 'warn') {
  if (!banks.has(bank) || !operations.has(operation)) return;
  const fields = { operation,
    ...(Number.isInteger(http) && http >= 100 && http <= 599 ? { http } : {}),
    ...(statuses.has(status) ? { status } : {}),
    ...(codes.has(code) ? { code } : {}),
  };
  console[['log', 'warn', 'error'].includes(level) ? level : 'warn'](`[${bank}]`, fields);
}
