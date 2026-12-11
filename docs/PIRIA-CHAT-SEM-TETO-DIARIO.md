# Chat público sem teto diário — 11/12/2026

A mensagem do print foi reproduzida em produção: o uso diário estava em 100/100, o backend devolvia `CHAT_DAILY_LIMIT` e a ponte PHP convertia qualquer HTTP 429 em `CHAT_RATE_LIMITED`. Por isso a interface prometia uma pausa curta mesmo quando o período inteiro havia atingido o limite.

Por solicitação do responsável, `PIRIA_CHAT_DAILY_LIMIT=unlimited` retira o teto diário **somente do chat público turístico**. Os limites da IA de cada cliente são independentes. O limite por visitante, a concorrência e os prazos das chamadas continuam ativos; não há promessa de capacidade simultânea infinita.

O contador diário é preservado, sem zerar o uso anterior. A deduplicação passa a guardar recibos com IDs hash em documentos separados (`nagabot/main/publicChatReceipts`) e mantém a leitura dos hashes antigos, evitando o crescimento ilimitado do documento agregado e reconhecendo tentativas já registradas. Os recibos contêm data e instante, sem texto da conversa, dados pessoais ou credenciais. Esta alteração não configura uma política de exclusão automática desses registros.

A ponte PHP agora distingue limite do período, tráfego simultâneo e muitas mensagens por minuto. Em modo com teto finito, a previsão de renovação acompanha a virada UTC do contador e aparece no fuso de São Paulo. O navegador conserva o texto e não repete chamadas ao modelo automaticamente. A versão do JavaScript foi atualizada nas três páginas que carregam o chat.

Testes específicos cobrem mais de mil admissões sem teto, deduplicação após reinício, leitura dos recibos antigos, reativação posterior de um teto finito, isolamento do transporte, mensagens da interface e códigos/prazos da ponte PHP.
