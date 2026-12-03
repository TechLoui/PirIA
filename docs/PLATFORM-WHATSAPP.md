# WhatsApp administrativo do PiriTur

`src/nagabot/platform-whatsapp.js` conecta uma conta própria do PiriTur por QR Code, usando o Baileys 7.0.0-rc14 já instalado. A sessão e os registros ficam no namespace `nagabot/main`; não há importação, reaproveitamento ou alteração da sessão do Zanotto.

## Inicialização e conexão

O runtime deve passar `enabled: process.env.PIRITUR_WHATSAPP_ENABLED === 'true'` para `createPlatformWhatsApp`, além do repositório, do cofre e do indicador de demonstração. Demonstração nunca conecta uma conta real. Construir o módulo ou consultar seu status não importa o SDK, não abre conexão e não gera QR.

`connect()` é uma ação administrativa explícita. O módulo carrega o SDK, Pino silencioso e gerador de QR somente nessa ação; confere a versão web com prazo de 12 segundos; e prepara a autenticação persistida antes de criar o socket. O QR fica apenas em memória, é apagado ao conectar e deixa de ser utilizável após o prazo local de 60 segundos. Um QR mais novo substitui o anterior.

`status()` retorna somente `status`, `qrDataUrl`, `phoneMasked`, `lastError` e `configured`. Os estados são `disconnected`, `connecting`, `qr`, `connected` e `error`. A API que expõe QR e gerenciamento deve permanecer exclusiva do administrador geral autenticado. O número conectado aparece mascarado, sem expor a sessão ou as chaves.

## Persistência e exclusividade

As credenciais e cada chave do SDK são serializadas com `BufferJSON` e cifradas com AES-256-GCM pelo cofre existente. O contexto usa `platform/payments/platform-whatsapp/production` e um identificador SHA-256 próprio por registro. O tipo técnico `payments` é apenas o contexto aceito pelo cofre; conectar o WhatsApp não configura um banco ou pagamento.

Os registros de autenticação ficam em `communications_whatsapp-auth`; o identificador da geração e a intenção de manter a conta conectada ficam em `communications_settings/platform-whatsapp-state`. Nenhuma chave, mensagem, corpo de erro remoto, QR ou credencial é enviada a logs. Não há arquivos locais de sessão.

Uma reserva persistida de 60 segundos, renovada a cada 15 segundos, permite somente um proprietário ativo. A época monotônica da reserva impede uma instância anterior de gravar chaves depois que outra assumiu a conexão. A persistência verifica proprietário, época e validade na mesma transação da escrita. O runtime deve manter uma réplica no Railway; a reserva protege também a breve sobreposição entre implantações.

Falha de gravação das credenciais/chaves ou perda da reserva encerra o socket e bloqueia envios. Não se usa a autenticação somente em memória depois de uma falha. A conferência das gravações pendentes ocorre antes e depois de cada envio.

`close()` é o encerramento de uma instância: preserva as credenciais e a intenção de conexão e libera a reserva, sem chamar logout. `resume()` retoma somente quando a conexão já tiver sido solicitada anteriormente e a opção do runtime continuar habilitada. Nunca conectar o WhatsApp não cria uma sessão durante um deploy.

`disconnect()` é a desconexão pelo painel: remove a intenção de retomar, realiza logout do socket disponível e muda a geração de autenticação alcançável. Os registros cifrados anteriores não são destruídos por esta operação. Quedas transitórias tentam reconectar até quatro vezes; logout, sessão inválida, substituição da conexão ou fim das tentativas interrompem a retomada automática.

## Envio

```js
await whatsapp.sendText({
  phone: 'WhatsApp brasileiro com DDD',
  text: 'Texto previamente conferido pelo administrador',
  idempotencyKey: 'identificador-estavel-da-fila'
});
// { messageId, accepted: true }
```

A seleção do contato, a finalidade do disparo, o modelo e a confirmação pertencem ao serviço de comunicações. O transporte não escolhe destinatários nem dispara campanhas por conta própria. `accepted: true` significa que o SDK devolveu um identificador da mensagem, não uma confirmação de leitura ou recebimento pelo destinatário.

Antes de usar a rede, um registro cifrado reserva a chave de idempotência para aquele número e texto. Um resultado confirmado permite repetir a consulta com a mesma chave sem reenviar. A mesma chave com conteúdo diferente é recusada. Resultado incerto, queda, falta de confirmação ou falha de persistência após a chamada permanecem reservados e exigem conferência da conversa; não há repetição automática que possa duplicar mensagens ou cobranças.

O módulo aceita somente conversas individuais com números brasileiros. Grupos, canais, números internacionais explícitos e identificadores de conversa arbitrários são recusados. Texto e telefone não aparecem em claro no registro de idempotência.

## Validação

`node --test test/piritur-platform-whatsapp.test.js test/piritur-client-registration.test.js` usa SDK, eventos e relógio simulados. Cobre QR/expiração, BufferJSON, credenciais cifradas, reinício, conexão concorrente, reserva/época, falhas de persistência, envios idempotentes e incertos, desconexão e reconexão limitada. Os testes não abrem sockets WhatsApp nem enviam mensagens reais. A leitura de QR por um responsável e a confirmação de um envio autorizado precisam ser verificadas com a conta que será conectada no painel.

Referência primária: [exemplo oficial do Baileys](https://github.com/WhiskeySockets/Baileys/blob/master/Example/example.ts), complementado pelo código da versão 7.0.0-rc14 presente no projeto.
