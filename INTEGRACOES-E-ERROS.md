# Integrações e erros

As credenciais bancárias ficam nas variáveis privadas do serviço Agente Zanotto no Railway: OAuth, chave Pix, certificado/chave mTLS, credenciais Rede, URLs, expiração do Pix e parcelamento. O painel recebe somente indicadores e diagnósticos redigidos. O pacote da Hostinger não contém credenciais.

O dashboard distingue configuração, acesso verificado, verificação em andamento, falha de integração e atenção em pagamento. Uma recusa de cartão ou exigência de 3DS não significa que o banco esteja fora do ar. Os resultados exibem horário e uma orientação segura, sem resposta bruta do provedor, token, número do cartão ou chave privada.

## Verificações manuais

- `GET /api/agente/admin/integrations/payments`: consulta o estado em memória, sem contatar bancos.
- `POST /api/agente/admin/integrations/payments/check` com `{ "provider": "itau" | "rede" | "all" }`: OAuth fresco; no Itaú, consulta GET de uma referência aleatória inexistente. Não cria Pix, autoriza/captura cartão ou envia reserva.
- `POST /api/agente/admin/integrations/check` com `{ "provider": "deepseek" }`: consulta somente a lista de modelos, sem gerar conversa ou consumir tokens de completion.

Endpoints exigem sessão administrativa e mesma origem. Verificações têm limite de tempo, controle de concorrência e intervalo entre tentativas. A atualização automática do painel não dispara OAuth/consultas bancárias.

Resultados bancários são temporários por processo; após reinício, voltam a aguardar verificação. Configuração declarada não comprova o aceite de uma cobrança, captura ou POST de reserva no Artax. Os limites de homologação estão em [FLUXO-RESERVAS.md](FLUXO-RESERVAS.md).

Firebase Auth reflete validação real da sessão; Firestore reflete confirmação de escrita/lease. WhatsApp reflete a conexão do socket. Artax acompanha consultas autenticadas por propriedade, preservando a distinção entre acesso de leitura e gravação de reserva. DeepSeek acompanha acesso/modelo e falhas de chamadas do atendimento.

Se o painel perder contato com a API, deve indicar que os dados estão desatualizados e permitir tentar novamente. Sessão expirada retorna ao login. Falhas de banco, TLS, credenciais, timeout e respostas inesperadas são apresentadas com mensagens controladas; resultados financeiros incertos continuam em revisão e nunca provocam repetição automática da cobrança.
