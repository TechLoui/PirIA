import { assertId, failure, requireSuperadmin, resolveActor } from './policy.js';

const DAY = 86400000, MAX_CLIENTS = 500, MAX_EVENTS = 5000;
const plain = value => value && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const safeText = (value, length = 160) => typeof value === 'string' ? value.replace(/[\x00-\x1f]/g, '').trim().slice(0, length) : '';
const cents = value => Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000 ? value : null;
const isoDate = value => typeof value === 'string' && /^(?:20\d\d|2100)-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value ? value : '';
const dateParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
function localDay(value) {
  if (isoDate(value)) return value;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) return '';
  const parts = Object.fromEntries(dateParts.formatToParts(new Date(value)).filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
const currentDay = now => localDay(new Date(now()).toISOString());
const invalid = () => failure('Informe datas válidas e um período de até 366 dias.', 'dashboard_invalid_period');

export function normalizeDashboardQuery(raw = {}, now = Date.now) {
  if (!plain(raw) || Object.keys(raw).some(key => !['from', 'to', 'tenantId'].includes(key))) throw failure('Filtros de relatório inválidos.', 'dashboard_invalid_query');
  const to = raw.to === undefined || raw.to === '' ? currentDay(now) : isoDate(raw.to);
  const from = raw.from === undefined || raw.from === '' ? to.slice(0, 7) + '-01' : isoDate(raw.from);
  if (!from || !to || from > to || (Date.parse(to) - Date.parse(from)) / DAY + 1 > 366) throw invalid();
  const tenantId = raw.tenantId === undefined || raw.tenantId === '' ? '' : assertId(raw.tenantId, 'Cliente');
  return { from, to, tenantId };
}
function days(from, to) {
  const list = [];
  for (let at = Date.parse(from); at <= Date.parse(to); at += DAY) list.push(new Date(at).toISOString().slice(0, 10));
  return list;
}
function subscriptionView(raw, tenantId) {
  const valid = plain(raw) && raw.tenantId === tenantId && raw.provider === 'ipag' && raw.currency === 'BRL' && raw.interval === 'monthly' && ['production', 'sandbox'].includes(raw.environment);
  const statuses = ['not_configured', 'pending', 'paid', 'overdue', 'inactive', 'cancelled', 'requires_review'];
  return { raw: valid ? raw : null, subscriptionStatus: valid && statuses.includes(raw.status) ? raw.status : valid ? 'requires_review' : 'not_configured',
    planName: valid ? safeText(raw.planName, 120) : '', monthlyAmount: valid ? cents(raw.amountCents) ?? 0 : 0,
    subscriptionEnvironment: valid ? raw.environment : null, nextDueDate: valid ? isoDate(raw.nextDueDate) : '' };
}
function invoiceRecord(event, fallback = false) {
  if (!plain(event) || event.provider !== 'ipag' || event.environment !== 'production' || event.configMatched !== true || typeof event.tenantId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(event.tenantId) || typeof event.externalSubscriptionId !== 'string' || !/^[1-9]\d{0,29}$/.test(event.externalSubscriptionId)) return null;
  const invoice = event.invoice;
  const statuses = ['pending', 'paid', 'overdue', 'refunded', 'partially_refunded', 'cancelled', 'failed', 'requires_review'];
  if (!plain(invoice) || !Number.isSafeInteger(invoice.number) || invoice.number < 1 || !statuses.includes(invoice.status) || cents(invoice.amountCents) === null || cents(invoice.paidAmountCents) === null || invoice.currency !== undefined && invoice.currency !== 'BRL') return null;
  const observedAt = typeof event.observedAt === 'string' && Number.isFinite(Date.parse(event.observedAt)) ? event.observedAt : '';
  return { key: [event.tenantId, event.externalSubscriptionId, invoice.number].join('/'), tenantId: event.tenantId, externalSubscriptionId: event.externalSubscriptionId, number: invoice.number,
    status: invoice.status, amountCents: invoice.amountCents, paidAmountCents: invoice.paidAmountCents, dueDate: isoDate(invoice.dueDate), paidAt: localDay(invoice.paidAt),
    transactionId: typeof invoice.transactionId === 'string' && /^[1-9]\d{0,29}$/.test(invoice.transactionId) ? invoice.transactionId : '', observedAt, fallback };
}
const emptyBoletoSummary = (available = false) => ({ available, issued: 0, pendingCount: 0, pendingAmountCents: 0, confirmedAmountCents: 0, confirmedCount: 0, observationBasis: 'first_confirmation' });
const confirmationDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value ? localDay(value) : '';

/** Read-only administrative snapshot. Never calls the billing, PMS or LLM providers. */
export function createPlatformDashboardService({ repository, catalogue, now = Date.now, chatUsageReader } = {}) {
  return {
    async getAdmin(actor, query = {}) {
      requireSuperadmin(await resolveActor(repository, actor));
      const { from, to, tenantId } = normalizeDashboardQuery(query, now), today = currentDay(now), notes = [];
      const note = text => { if (!notes.includes(text)) notes.push(text); };
      const tenantRows = tenantId ? [await repository.getTenant(tenantId)].filter(Boolean) : await repository.listTenants();
      if (tenantId && !tenantRows.length) throw failure('Cliente não encontrado.', 'tenant_not_found', 404);
      if (!Array.isArray(tenantRows) || tenantRows.length > MAX_CLIENTS) throw failure('O relatório aceita até 500 clientes por consulta. Selecione um cliente.', 'dashboard_client_limit', 422);
      const subscriptions = tenantId && repository.getPlatformSubscription ? [await repository.getPlatformSubscription(tenantId)].filter(Boolean)
        : typeof repository.listPlatformSubscriptions === 'function' ? await repository.listPlatformSubscriptions() : [];
      if (!Array.isArray(subscriptions) || subscriptions.length > MAX_CLIENTS) throw failure('A lista de mensalidades exige uma consulta por cliente.', 'dashboard_subscription_limit', 422);
      const bySubscription = new Map(subscriptions.filter(s => plain(s) && typeof s.tenantId === 'string').map(s => [s.tenantId, s]));
      const clients = tenantRows.map(tenant => {
        const subscription = subscriptionView(bySubscription.get(tenant.id), tenant.id);
        return { id: safeText(tenant.id, 128), name: safeText(tenant.name) || 'Cliente sem nome', status: ['active', 'suspended'].includes(tenant.status) ? tenant.status : 'unknown', mode: safeText(tenant.mode, 40),
          subscriptionStatus: subscription.subscriptionStatus, planName: subscription.planName, monthlyAmount: subscription.monthlyAmount,
          subscriptionEnvironment: subscription.subscriptionEnvironment, nextDueDate: subscription.nextDueDate,
          receivedAmount: 0, openAmount: 0, overdueAmount: 0, publishedBusinesses: 0, invoicesCount: 0, receivedInvoicesCount: 0, openInvoicesCount: 0, lastPaymentAt: '', chatRequests: null, boletoSummary: emptyBoletoSummary() };
      }).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      const clientById = new Map(clients.map(client => [client.id, client]));
      const series = days(from, to).map(date => ({ date, receivedAmount: 0, openAmount: 0, chatRequests: 0 })), byDate = new Map(series.map(row => [row.date, row]));

      let published = [], catalogueComplete = true;
      if (typeof catalogue?.listAdmin === 'function') {
        for (let page = 1; page <= 50; page++) {
          const result = await catalogue.listAdmin(actor, { publicationStatus: 'published', page: String(page), pageSize: '100' });
          if (!Array.isArray(result?.businesses) || !Number.isInteger(result.total) || result.total > 5000 || !Number.isInteger(result.pages) || result.pages > 50) throw failure('O catálogo exige uma consulta de relatório mais específica.', 'dashboard_catalogue_limit', 422);
          published.push(...result.businesses);
          if (page >= result.pages) break;
        }
      } else {
        published = typeof repository.listBusinesses === 'function' ? (await repository.listBusinesses()).filter(b => b.publicationStatus === 'published') : [];
        catalogueComplete = false; note('As publicações consideram apenas os registros locais disponíveis; a base compartilhada não pôde ser conferida.');
      }
      published = [...new Map(published.filter(b => plain(b) && b.publicationStatus === 'published').map(b => [b.id, b])).values()];
      for (const business of published) if (clientById.has(business.tenantId)) clientById.get(business.tenantId).publishedBusinesses++;

      let ledger = [], ledgerAvailable = false;
      if (typeof repository.listPlatformBillingEvents === 'function') {
        try {
          ledger = await repository.listPlatformBillingEvents({ ...(tenantId ? { tenantId } : {}), limit: MAX_EVENTS });
          if (!Array.isArray(ledger) || ledger.length > MAX_EVENTS) throw new Error('Invalid billing history');
          ledgerAvailable = true;
        } catch { ledger = []; note('O histórico de faturas não pôde ser consultado; os valores usam somente as últimas faturas verificadas.'); }
      }
      const invoices = new Map();
      const add = candidate => {
        if (!candidate || !clientById.has(candidate.tenantId)) return;
        const previous = invoices.get(candidate.key);
        if (!previous || Date.parse(candidate.observedAt || '1970-01-01') > Date.parse(previous.observedAt || '1970-01-01') || candidate.observedAt === previous.observedAt && previous.fallback && !candidate.fallback) invoices.set(candidate.key, candidate);
      };
      for (const event of ledger) add(invoiceRecord(event));
      for (const raw of subscriptions) {
        const view = subscriptionView(raw, raw?.tenantId), sub = view.raw;
        if (!sub || view.subscriptionStatus === 'requires_review' || sub.lastSync?.status !== 'success') continue;
        add(invoiceRecord({ tenantId: sub.tenantId, provider: sub.provider, environment: sub.environment, externalSubscriptionId: sub.externalSubscriptionId,
          configMatched: true, invoice: sub.lastInvoice, observedAt: sub.lastSync.at || sub.updatedAt || '' }, true));
      }
      note(ledgerAvailable ? 'Histórico parcial: inclui somente faturas observadas nas sincronizações, sem importação completa de períodos anteriores.' : 'Histórico parcial: somente a última fatura verificada de cada assinatura está disponível.');
      note('Clientes, planos e publicações refletem o cadastro atual; o período selecionado filtra os valores das faturas e dos recebimentos.');
      note('Recebimentos são agrupados pela data de pagamento; valores em aberto, pela data de vencimento e situação atual da fatura. Planos mensais cadastrados não comprovam recebimento.');
      const receipts = new Map();
      for (const invoice of invoices.values()) {
        const client = clientById.get(invoice.tenantId);
        if (['refunded', 'partially_refunded', 'cancelled', 'failed', 'requires_review'].includes(invoice.status)) { note('Faturas canceladas, estornadas ou em revisão não compõem os totais; o valor líquido de estornos exige conciliação própria.'); continue; }
        if (invoice.dueDate >= from && invoice.dueDate <= to || invoice.paidAt >= from && invoice.paidAt <= to) client.invoicesCount++;
        if (invoice.paidAmountCents > 0) {
          if (!invoice.paidAt) note('Há pagamentos informados sem data validada; eles não foram atribuídos a um período nem somados aos recebimentos.');
          else if (invoice.paidAt >= from && invoice.paidAt <= to) {
            const receiptId = [invoice.tenantId, invoice.externalSubscriptionId, invoice.transactionId || 'invoice-' + invoice.number, invoice.paidAt].join('/');
            const previous = receipts.get(receiptId);
            if (!previous || previous.paidAmountCents < invoice.paidAmountCents) receipts.set(receiptId, invoice);
          }
        }
        if (['pending', 'overdue'].includes(invoice.status)) {
          const outstanding = Math.max(0, invoice.amountCents - invoice.paidAmountCents);
          if (outstanding && !invoice.dueDate) note('Há faturas em aberto sem vencimento validado; elas não foram atribuídas a um período.');
          if (outstanding && invoice.dueDate >= from && invoice.dueDate <= to) {
            client.openAmount += outstanding; client.openInvoicesCount++; byDate.get(invoice.dueDate).openAmount += outstanding;
            if (invoice.status === 'overdue' || invoice.dueDate < today) client.overdueAmount += outstanding;
          }
        }
      }
      for (const invoice of receipts.values()) {
        const client = clientById.get(invoice.tenantId);
        client.receivedAmount += invoice.paidAmountCents; client.receivedInvoicesCount++;
        if (invoice.paidAt > client.lastPaymentAt) client.lastPaymentAt = invoice.paidAt;
        byDate.get(invoice.paidAt).receivedAmount += invoice.paidAmountCents;
      }

      // Boleto observations have their own basis and are never added to the
      // subscription receipts/series above. A known subscription transaction
      // also cannot appear again as a standalone boleto observation.
      let boletoSummary = emptyBoletoSummary();
      if (typeof repository.listPlatformBoletos === 'function') {
        try {
          const rows = await repository.listPlatformBoletos({ ...(tenantId ? { tenantId } : {}), limit: MAX_EVENTS });
          if (!Array.isArray(rows) || rows.length > MAX_EVENTS) throw Error('Invalid boleto history');
          boletoSummary = emptyBoletoSummary(true);
          for (const client of clients) client.boletoSummary = emptyBoletoSummary(true);
          const subscriptionTransactions = new Set([...invoices.values()].filter(value => value.transactionId).map(value => value.transactionId));
          const transactions = new Map(), conflicting = new Set();
          for (const row of rows) {
            if (!plain(row) || row.provider !== 'ipag' || row.environment !== 'production' || !clientById.has(row.tenantId) || cents(row.amountCents) === null || row.amountCents < 1 || !plain(row.result) || typeof row.result.externalId !== 'string' || !/^[1-9]\d{0,29}$/.test(row.result.externalId)) continue;
            const key = row.result.externalId, previous = transactions.get(key);
            if (subscriptionTransactions.has(key)) { note('Transações já vinculadas a faturas de assinatura não são repetidas nos indicadores separados de boletos.'); continue; }
            if (previous && previous.tenantId !== row.tenantId) { conflicting.add(key); note('Há uma transação de boleto vinculada a mais de um cliente; ela não compõe os totais até conferência.'); continue; }
            if (previous && (previous.amountCents !== row.amountCents || previous.dueDate !== row.dueDate)) { conflicting.add(key); note('Há cópias de uma transação de boleto com valores ou vencimentos divergentes; elas não compõem os totais até conferência.'); continue; }
            const newer = !previous || String(row.updatedAt || '') > String(previous.updatedAt || '');
            const tiedReversal = previous && row.updatedAt === previous.updatedAt && ['cancelled', 'failed', 'disputed', 'requires_review', 'needs_reconciliation'].includes(row.status);
            if (newer || tiedReversal) transactions.set(key, row);
          }
          for (const [key, row] of transactions) {
            if (conflicting.has(key) || !['pending', 'paid'].includes(row.status)) continue;
            const local = clientById.get(row.tenantId).boletoSummary, due = isoDate(row.dueDate), dueInPeriod = due && due >= from && due <= to;
            const confirmed = row.status === 'paid' && row.reconciliation?.paymentConfirmed === true && row.reconciliation.statusCode === 8 && row.reconciliation.capturedAmountCents === row.amountCents;
            const observed = confirmed ? confirmationDay(row.reconciliation.firstPaymentConfirmedAt) : '', confirmedInPeriod = observed && observed >= from && observed <= to;
            if (row.status === 'paid' && !confirmed || row.status === 'pending' && row.reconciliation?.paymentConfirmed === true) continue;
            if (dueInPeriod || confirmedInPeriod) { local.issued++; boletoSummary.issued++; }
            if (row.status === 'pending' && dueInPeriod) { local.pendingCount++; local.pendingAmountCents += row.amountCents; boletoSummary.pendingCount++; boletoSummary.pendingAmountCents += row.amountCents; }
            if (confirmed && !observed) note('Há boletos confirmados sem data válida da primeira conferência; eles não foram atribuídos a um período.');
            if (confirmedInPeriod) { local.confirmedCount++; local.confirmedAmountCents += row.amountCents; boletoSummary.confirmedCount++; boletoSummary.confirmedAmountCents += row.amountCents; }
          }
        } catch {
          boletoSummary = emptyBoletoSummary(); for (const client of clients) client.boletoSummary = emptyBoletoSummary();
          note('O histórico de boletos está indisponível; nenhum valor de boleto foi estimado neste relatório.');
        }
      } else note('O histórico de boletos não está disponível nesta fonte.');
      note('Boletos conferidos usam a data da primeira confirmação no PiriTur, no horário de São Paulo; ela não representa a data bancária de pagamento. Valores em aberto usam o vencimento. Esses indicadores ficam separados das faturas de assinatura.');

      let chatRequests = 0, chatUsage = false;
      const readChat = chatUsageReader || (repository.publicChatUsageAvailable !== false && typeof repository.listPublicChatUsage === 'function' ? repository.listPublicChatUsage.bind(repository) : null);
      if (tenantId) note('O consumo público da PirIA não possui atribuição por cliente; este relatório não estima consultas individuais.');
      else if (typeof readChat === 'function') {
        try {
          const rows = await readChat({ from, to });
          if (!Array.isArray(rows) || rows.length > 366 || rows.some(row => !isoDate(row.date) || !Number.isSafeInteger(row.requests) || row.requests < 0)) throw new Error('Invalid chat usage');
          const unique = new Map(rows.filter(row => byDate.has(row.date)).map(row => [row.date, row.requests]));
          for (const [date, requests] of unique) { byDate.get(date).chatRequests = requests; chatRequests += requests; }
          chatUsage = true; note('Consultas da PirIA usam os contadores diários do provedor em UTC, sem armazenar conversas ou atribuir consumo a clientes.');
        } catch { note('Os contadores de consumo da PirIA estão indisponíveis; nenhum uso foi estimado.'); }
      } else note('Os contadores de consumo da PirIA ainda não estão disponíveis neste relatório; nenhum uso foi estimado.');
      const sum = key => clients.reduce((total, client) => total + client[key], 0);
      const recurringPlanAmount = clients.filter(c => c.status === 'active' && c.subscriptionEnvironment === 'production' && !['inactive', 'cancelled'].includes(c.subscriptionStatus)).reduce((total, client) => total + client.monthlyAmount, 0);
      return { period: { from, to }, currency: 'BRL', amountUnit: 'cents', asOf: new Date(now()).toISOString(),
        metrics: { clientsTotal: clients.length, clientsActive: clients.filter(c => c.status === 'active').length, recurringPlanAmount,
          receivedAmount: sum('receivedAmount'), openAmount: sum('openAmount'), overdueAmount: sum('overdueAmount'), publishedBusinesses: tenantId ? sum('publishedBusinesses') : published.length, chatRequests },
        series, clients, boletoSummary, coverage: { billingHistory: false, billingHistoryMode: ledgerAvailable ? 'observed_invoices' : 'last_invoice', boletoHistory: boletoSummary.available, chatUsage, catalogue: catalogueComplete, notes } };
    },
  };
}
