# Estado de acesso às integrações

`getDeepSeekStatus({settings, env})` e o `getStatus()` dos clientes Artax retornam `configured`, `status`, `verified`, `lastCheckedAt` e `lastError`. Estados: `pending` sem credencial, `not_checked` configurado sem verificação, `verified` com acesso validado e `failed` após falha. Erros têm somente código permitido, mensagem fixa e data; respostas brutas, chaves e fingerprints não são expostos.

DeepSeek observa as operações normais de `runDeepSeek`. O estado é separado por fingerprint interno da chave/modelo; trocar esses campos evita mostrar verificação de outra configuração. `checkDeepSeekAccess` usa exclusivamente **GET `https://api.deepseek.com/models`**, verifica se o modelo está disponível e não envia prompt, completion ou pedido de geração. Checagens simultâneas são deduplicadas; o intervalo padrão é 60 segundos, com timeout de 10 segundos e resposta de até 256 KB. A checagem não atesta saldo ou uma conclusão futura. [Endpoint oficial](https://api-docs.deepseek.com/api/list-models/).

Falhas de autenticação, saldo, rate limit, parâmetros, modelo, contexto/tokens, timeout e resposta inválida usam mensagens fechadas. O erro externo de `runDeepSeek` continua `DEEPSEEK_UNAVAILABLE`, mantendo o fallback do atendimento. Falhas locais de ferramentas não se tornam falhas de acesso do provedor. [Códigos oficiais](https://api-docs.deepseek.com/quick_start/error_codes/).

Artax observa as leituras já feitas pelo cliente; uma consulta válida sem vagas não é uma falha da integração. `providerStatus` mantém a classificação anterior para compatibilidade. `verificationScope='read_access'` e `bookingCreationVerified=false` distinguem acesso de leitura de homologação do POST: configuração de escrita e leitura HTTP bem-sucedida não comprovam aceite de criação de reserva. Não há novo teste de escrita ou pagamento neste recurso.

Estados são mantidos em memória e podem começar como `not_checked` após reiniciar. Esta implementação foi validada com mocks; não foram chamadas APIs reais para testar estas alterações.
