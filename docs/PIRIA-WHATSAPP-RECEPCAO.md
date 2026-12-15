# Recepção do WhatsApp principal

Em 15/12/2026, a conta principal aparecia conectada, com a assistente habilitada, mas sem mensagens encaminhadas ao atendimento. A configuração bloqueava todos os tipos de sincronização do SDK. A própria versão instalada do Baileys registra um alerta de que isso impede os mapeamentos iniciais de LID e pode causar falhas de sessão e recepção.

O socket mantém `syncFullHistory: false` e passa a aceitar a sincronização técnica, excluindo o tipo `FULL`. Isso permite bootstrap, nomes e mapeamentos de contatos. Esses eventos não são enviados à IA: `append`, histórico, mensagens anteriores à conexão, mensagens próprias e eventos fora do limite de validade continuam descartados pelo adaptador da aplicação.

A recepção também aceita os identificadores individuais `hosted` e `hosted.lid` suportados pelo SDK. Um LID precisa ser resolvido para telefone por um alias fornecido pelo protocolo ou pelo repositório de mapeamentos; nenhum endpoint HTTP pode inventar o remetente.

O diagnóstico administrativo distingue conexão de transporte, buffer, sincronização, eventos brutos, entrada elegível, despacho, resolução de remetente, erros e gravações de autenticação pendentes. Os logs do SDK só alimentam classes e contadores limitados; pacotes, textos, números de visitantes e chaves não aparecem nesse diagnóstico. O encerramento normal da aplicação preserva as credenciais e libera sua concessão, sem executar logout nem criar outro QR automaticamente.

Validação: testes de reinício e credenciais, exclusividade da conexão, sincronização técnica, bloqueio de histórico e respostas acumuladas, identificadores Business, unidades de timestamp e ausência de dados privados no diagnóstico. A resposta real depende de uma mensagem nova enviada pelo protocolo do WhatsApp após a retomada; status `connected` sozinho não comprova atendimento.

Referências de implementação: alerta do [socket do Baileys](https://github.com/WhiskeySockets/Baileys/blob/master/src/Socket/socket.ts) e [relato do mesmo bloqueio de sincronização](https://github.com/NousResearch/hermes-agent/issues/11951). O alerta também está presente no código da dependência instalada em `node_modules/@whiskeysockets/baileys/lib/Socket/socket.js`.
