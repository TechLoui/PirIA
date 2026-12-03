# Mensagens e boletos pelo WhatsApp da PiriTur

A central geral permite revisar modelos, conferir destinatário/texto, colocar mensagens na fila, agendar, enviar ou cancelar um envio ainda pendente. Os contatos em prospecção são separados dos clientes existentes. O cadastro por link pode ser encaminhado antes de criar um cliente na plataforma.

## Revisão e estados

Listar, preparar uma prévia ou iniciar o servidor não envia mensagens nem cria cobranças. A prévia usa o telefone do CRM ou da prospecção, mostra somente sua máscara e mantém destinatário/texto cifrados no repositório. Ela expira em 15 minutos para confirmar sua entrada na fila.

O modelo é personalizado com variáveis conhecidas. Mensagem de boleto precisa manter uma variável que resulte em link ou linha digitável disponível; mensagem de cadastro precisa manter o link do convite. Isso também é exigido no texto personalizado da prévia, não somente ao salvar o modelo. A mensagem final tem limite de 4.000 caracteres.

O boleto precisa estar emitido, em produção, pendente e vinculado ao cliente escolhido. Prévias, sandbox, boletos de outro cliente, pagos ou em revisão não são disparados. O convite precisa pertencer ao contato, estar vigente e ainda não ter sido preenchido ou revogado.

| Estado | Significado |
| --- | --- |
| preview | Revisão salva, sem envio nem inclusão automática na fila |
| queued | Envio autorizado e aguardando ação ou horário agendado |
| sending | Reserva persistente do transporte; não pode haver outra tentativa |
| sent | O transporte confirmou aceitação e devolveu um identificador; não comprova leitura |
| needs_review | Resultado incerto, timeout ou interrupção; conferir a conversa antes de qualquer novo envio |
| failed | Bloqueio definitivo anterior ao transporte, como alteração de cadastro, pagamento, autorização ou conexão |
| cancelled | Envio pendente cancelado pela gestão |

Um registro que permaneceu em sending após uma interrupção aparece como needs_review ao consultar a central depois de um minuto. Ele não volta automaticamente a queued. Repetir a confirmação de uma mensagem sent devolve o resultado salvo, sem novo transporte.

## Agendamento e limites

O agendamento informado sem fuso usa America/Sao_Paulo, com conversão para UTC na persistência. São aceitos horários futuros até 90 dias; datas inexistentes ou normalizadas silenciosamente, como 30 de fevereiro e 24:00, são rejeitadas. O worker processa no máximo um registro por execução, e existe intervalo global persistente de dez segundos entre tentativas de transporte, inclusive entre instâncias.

Uma mensagem obsoleta é encerrada como failed pelo worker para não bloquear as demais. Falha ou resultado incerto de transporte não é reenviado pelo worker. O prazo do serviço é de 15 segundos por padrão, configurável internamente de 1 a 30.000 ms. Se o transporte concluir depois do timeout, o registro continua em conferência; não se presume que o destinatário deixou de receber.

## Autorização e concorrência

Todas as ações administrativas conferem o administrador ativo no cadastro persistido. O envio verifica novamente o CRM, a cobrança/convite, a autorização e a conexão depois de reservar o registro e imediatamente antes de chamar o transporte. Alterações detectadas nessa etapa viram failed sem mensagem externa.

A reserva da fila e o intervalo global são transacionais, com funcionamento equivalente em memória e Firestore. O identificador local é usado como chave de idempotência no transporte, que mantém sua própria reserva persistente. A persistência de sending não é liberada para repetição após resultado incerto ou reinício.

O envio externo não faz parte de uma transação atômica com o CRM. A verificação imediatamente anterior reduz a janela de mudança, mas não constitui garantia de atomicidade entre Firestore e WhatsApp. A conta conectada, o registro local e o histórico da conversa são a referência operacional em resultados incertos.

## Verificação

`test/piritur-communications.test.js` contém 21 testes com os repositórios reais em memória e Firestore contratual simulado, cofre AES-GCM e transporte WhatsApp falso. Não foram enviadas mensagens reais nem realizadas chamadas financeiras. Os testes exercitam papel persistido, configuração/demonstração, modelos e variáveis, prévia cifrada sem efeitos externos, idempotência, concorrência entre instâncias, agendamento, pagamento ocorrido na fila ou durante a reserva, alterações de CRM/autorização, timeout, retorno tardio, reinício e ausência de repetição.

O conjunto com os testes do cadastro por link e da interface passou 39 testes:

```powershell
node --test test/piritur-communications.test.js test/piritur-client-registration.test.js test/piritur-registration-communications-ui.test.js
```

Essa validação não substitui conectar uma conta de WhatsApp com QR Code e homologar um envio autorizado pelo administrador no ambiente de destino.
