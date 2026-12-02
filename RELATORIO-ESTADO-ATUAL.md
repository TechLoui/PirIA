# Agente Zanotto — revisão e entrega

Data da revisão: 02/12/2026. Escopo: painel administrativo, login, propriedades, atendimento, checkout, armazenamento, publicação e segurança dos arquivos entregues.

## Parecer de uso

O sistema tem login Firebase por e-mail/senha e nove áreas funcionais. O backend foi publicado no Railway, com login, sessão, logout e leitura do painel verificados pelo domínio da Hostinger. O frontend e o gateway PHP permanecem na Hostinger, sem alteração de DNS; a nova entrega visual está pronta para upload. Os dados e a sessão WhatsApp foram transferidos ao Firestore. O WhatsApp permanece desconectado: não foi enviada mensagem nesta verificação.

As integrações de pagamento e de criação de reserva foram verificadas com respostas simuladas. As consultas autenticadas de preços e disponibilidade das duas propriedades já tiveram validação real. O ciclo completo com cobrança real, confirmação bancária e criação real de reserva no Artax ainda precisa de validação operacional controlada. Portanto, a revisão local não equivale a homologação financeira de ponta a ponta.

## Telas existentes

| Tela | Recursos disponíveis |
| --- | --- |
| Login | E-mail, senha, mostrar/ocultar senha, restauração de sessão e saída. Sem cadastro público. |
| Visão geral | Atendimentos, leads, reservas, receita, conversas recentes, propriedades e situação das integrações. |
| Atendimentos | Histórico por conversa, filtros por propriedade/origem/situação e alternância entre agente e atendimento humano. |
| Leads | Carteira separada das conversas; etapas Novo, Em contato, Qualificado, Convertido e Perdido, dados de contato, etiquetas e observações. |
| Reservas | Resumo de estadia, valor, modo real/demonstração, pagamento, situação Artax e confirmação demonstrativa. |
| Propriedades | Cadastro, edição, ativação e desativação; briefing, fotos, capacidade, políticas, site, Instagram e credenciais específicas por propriedade. |
| Relatórios | Período, conversas, funil, receita real, comparação por propriedade e exportação. Demonstrações ficam identificadas e separadas. |
| WhatsApp | Conexão por QR Code, situação da conta, desconexão e ativação/pausa das respostas sem perder a sessão. |
| Laboratório de IA | Recepção geral do grupo ou casa específica, dúvidas, fotos, comparação de opções e checkout demonstrativo, sem enviar mensagens ao telefone de um hóspede. |
| Configurações | Identidade, modelo DeepSeek, criatividade, instruções, orientações comuns do grupo e fonte de cotações. Ativar e pausar respostas fica exclusivamente em WhatsApp. |

O checkout do hóspede é uma tela externa adicional, acessada por link individual da reserva. Não exige login administrativo.

## Login administrativo e aparência

O acesso usa a conta administrativa existente no Firebase Auth do projeto `grupo-zanotto`, restrita pelo e-mail e UID configurados no ambiente do servidor. A senha é verificada pelo Firebase e não acompanha o código ou pacote; o antigo hash scrypt não autentica este fluxo. A integração não cria usuários, altera senhas/claims ou modifica o blog.

A sessão usa session cookie Firebase HttpOnly, Secure e SameSite=Strict em produção HTTPS, com duração de oito horas. Um cookie válido sobrevive a reinícios do Node. Logout aguarda a gravação do hash de revogação e das datas em `authSessionRevocations`, sem guardar o cookie ou revogar sessões de outros aplicativos. Senha, ID token e refresh token não são persistidos pelo agente. O Bearer legado não autentica produção.

Existe um administrador configurado por ambiente. Gestão de vários usuários, recuperação de senha por e-mail e autenticação em dois fatores não fazem parte desta versão.

O visual do painel segue o administrativo atual do PWA Zanotto, com Manrope, creme, terracota, cartões arredondados e navegação lateral. O login tem um único bloco central sobre o fundo animado GlassFold adaptado às cores Zanotto. O brasão oficial fica acima da escrita serifada em Cormorant Garamond 600. Três ícones 3D foram gerados especificamente para o login: conversa com brasão, sino de atendimento e chave. Flutuam maiores no desktop e ficam discretos no celular. Não há foto, banner ou card lateral; a preferência por movimento reduzido é respeitada.

## Atendimento e propriedades

Casa Elizabeth e Casa Jardim Piri estão cadastradas com informações e fotos próprias. Dados de uma casa não devem ser reutilizados para cotar a outra. As orientações comuns usam `groupBrief`; as características e regras de cada casa permanecem em seus respectivos briefings. Alterar as orientações do grupo preserva os dois briefings individuais.

O agente consulta todas as propriedades habilitadas, inclusive antes de uma escolha de reserva. Pode apresentar informações e fotos, pesquisar preços nas mesmas datas e ocupação e comparar condições. Uma consulta malsucedida fica identificada como resultado parcial, sem declarar uma opção a mais barata entre casas não consultadas. A escolha posterior preserva datas, hóspedes e contato; o checkout reconsulta a tarifa e pede nova confirmação se valor ou condições mudarem.

O briefing da Jardim Piri foi ampliado com fontes oficiais: quartos e camas, recepção central, estrutura, serviços, regras próprias e 26 fotos verificadas. A atualização dos registros existentes substitui apenas os campos que ainda correspondem ao cadastro padrão anterior, preservando personalizações e snapshots de reservas. Site e Instagram são campos institucionais. O site da Jardim Piri foi confirmado; Elizabeth permanece sem site institucional cadastrado, pois seu endereço anterior era um motor Artax. Perfis próprios de Instagram não foram confirmados e permanecem vazios. O cadastro ativo e o contexto da IA não incluem link de checkout externo.

As fotos do painel agora usam miniaturas WebP, cache e DOM estável entre atualizações. O WhatsApp usa JPEG preparado no servidor, sem gravar o conteúdo binário no Firestore. Pedidos por ambiente usam legendas e até três fotos por vez, com paginação. Nas duas capas medidas, as miniaturas ficaram aproximadamente 70% menores; consulta em cache local levou até 1 ms. Documentação em `AGENTE-ZANOTTO-FOTOS.md`.

O atendimento entende dúvidas e intenção de reserva, pergunta o nome com naturalidade e coleta as informações necessárias. Para reservar, consulta datas e hóspedes, apresenta resumo e condições da tarifa e pergunta a forma de pagamento. A resposta usa mensagens organizadas e emojis pertinentes. O WhatsApp aplica espera de 3 a 5 segundos antes de cada envio e presença de digitação.

A restrição ao contato de teste autorizado continua ativa. Os demais contatos são ignorados antes de salvar a mensagem ou chamar a IA. Esse número não está mais embutido no JavaScript público; o painel o recebe somente na configuração autenticada.

Ativar e pausar respostas é um controle exclusivo da aba WhatsApp; não aparece na barra global ou nas configurações da IA. Pausar o agente mantém a conexão WhatsApp. O laboratório continua disponível para testar separadamente, com pagamentos demonstrativos. O servidor local antigo e o túnel antigo permanecem fora desta publicação.

## Cotações, pagamentos e Artax

| Integração | Estado e limites da verificação |
| --- | --- |
| DeepSeek | Integração implementada e chave configurada no ambiente privado. A revisão visual local usa respostas locais/simuladas e não mede qualidade do modelo em atendimento real. |
| Artax Elizabeth | Leitura autenticada validada; unidade 6819, plano 4534. Tarifas do próprio motor, incluindo condições da cotação; sem usar preços Airbnb. |
| Artax Jardim Piri | Leitura autenticada validada; unidade 7296, plano 4730. Credenciais e dados separados da Elizabeth. |
| Itaú Pix | Certificado válido e chave correspondente; autenticação real OAuth HTTP 200 e consulta de referência inexistente HTTP 404 esperado, sem criar cobrança. Adapter de geração/QR/copia e cola testado em demonstração; confirmação depende de consulta autoritativa ao banco. |
| e.Rede cartão | Autenticação real OAuth HTTP 200, sem cobrar cartão. Checkout externo com resumo e formulário em etapas; valor definido no servidor. Adapter e recuperação de estado testados com respostas simuladas. |
| Criação de reserva Artax | Implementada; na consulta real de estado do responsável, ambas as APIs estavam configuradas com `writeEnabled=true` e `writesReady=true`. Esses indicadores validam configuração, não comprovam permissão/aceite do POST. Envio validado com mocks; criação real ainda não homologada. |
| Lançamento financeiro no Artax | Não há lançamento financeiro separado. Os dados do pagamento acompanham a observação da reserva, conforme a integração atual. |

O pagamento é próprio: Pix Itaú envia QR Code/copia e cola na conversa; cartão e.Rede usa a página de checkout do agente, fora do WhatsApp. O formulário divide Resumo → Dados → Pagamento; com hóspede completo, abre pagamento e permite rever o resumo. O Artax não processa o pagamento desse fluxo. Seu motor público não é cadastrado nem enviado como link para reservar/pagar. A disponibilidade/cotação real exige API privada da casa, sem fallback público.

Um aviso de webhook ou um comprovante enviado pelo usuário não confirma pagamento por si só. O servidor consulta o banco e reconcilia cobranças pendentes. A reserva deve ser enviada ao Artax somente depois do pagamento confirmado. Uma resposta incerta na criação externa fica para revisão humana e não dispara repetição automática que possa duplicar a reserva.

Consulta de disponibilidade não bloqueia inventário. Essa limitação precisa ser considerada antes de iniciar atendimento público com volume de reservas.

## Firebase, Railway e blog

O processo Node, a conexão WhatsApp, a API e as integrações executam no serviço `agente-zanotto` do Railway, com uma réplica. O volume em `/data` serve apenas ao cache opcional de fotos; não é o banco do agente nem o armazenamento ativo da autenticação WhatsApp.

O Firestore permanece no projeto `grupo-zanotto`, banco `(default)`, em `agenteZanotto/main`. Configurações, propriedades, leads, conversas e reservas são criptografados por registro com AES-256-GCM. A chave de criptografia e a credencial de serviço ficam no servidor e não acompanham o pacote. Preservar a chave original é necessário para recuperar os registros existentes.

O runtime usa Firestore por padrão, sem banco JSON, journal local ou fallback em produção. Lease e revisão protegem o escritor; operações aguardam persistência antes de efeitos externos. Falha de armazenamento bloqueia o fluxo. A autenticação WhatsApp usa `whatsappSessions` criptografada: foram transferidos 838 registros e confirmado estado saudável, sem conectar a conta ou enviar mensagens. Não operar outra instância com a mesma sessão.

Os 6 atendimentos legados, 161 mensagens, 4 bookings e 138 IDs de deduplicação foram importados e conferidos em produção. O arquivo criptografado em `imports/{hash}` está com confirmação `applied`; referências bancárias, modos de pagamento e IDs originais foram preservados. A aplicação manteve o atendimento que já existia no cloud: a conferência após o deploy encontrou 2 propriedades, 7 conversas, 7 leads e 4 bookings. Propriedades/configurações existentes prevaleceram. Os 838 registros da sessão WhatsApp também foram transferidos e autenticados no Firestore, sem conectar ou enviar mensagens.

Credenciais bancárias, DeepSeek, Artax, Firebase Admin, chave de criptografia e configuração de e-mail/UID/web API key do login ficam no ambiente do Railway. A inspeção anterior à transferência não encontrou chaves de integração preenchidas nos registros privados cloud. Campos de escrita do painel podem persistir chaves DeepSeek/Artax criptografadas, sem devolvê-las nas respostas; não se trata de uma promessa de que toda credencial só pode existir no ambiente.

Documentos, regras, Storage e usuários do blog não foram alterados. O papel Auth personalizado só permite `firebaseauth.users.get` e `firebaseauth.users.createSession`, sem administrar contas. O adapter restringe seus caminhos ao namespace do agente. A permissão Firestore IAM abrange o banco `(default)` compartilhado; não é uma barreira por coleção. [Referência oficial sobre IAM por banco](https://firebase.google.com/docs/firestore/manage-databases#configure_per-database_access_permissions).

## Segurança revisada

- Nenhuma chave real detectada nos arquivos versionados ou no histórico Git examinado. Arquivos `.env`, conta de serviço, certificados e sessão WhatsApp estão ignorados pelo Git e excluídos do build Docker.
- O JavaScript não recebe senha, ID/refresh token ou chaves privadas de integração. O session cookie Firebase é protegido por HttpOnly; o acesso administrativo é autenticado e respostas de API usam `no-store`.
- Requisições de alteração de outra origem são recusadas. O checkout usa link individual imprevisível e política `no-referrer`.
- O preço enviado ao banco é o da cotação validada pelo servidor; campos arbitrários do cliente não alteram valor ou referência.
- Os logs Itaú/e.Rede passaram a aceitar apenas operação, status HTTP e códigos/status conhecidos. Respostas completas, tokens, dados de cartão e identificadores bancários não entram nesses logs.
- Retirados o telefone e o nome pessoais que estavam no fallback do JavaScript público, preservando a restrição de contatos no servidor.
- Auditoria de dependências de produção realizada nesta revisão: zero vulnerabilidades reportadas pelo npm audit.

Essa revisão cobre os caminhos e artefatos examinados. Não substitui uma auditoria externa de toda a infraestrutura ou homologação dos provedores financeiros.

## Verificação local

A revisão de navegador usou uma instância isolada em loopback, com armazenamento em memória e serviços de banco, PMS, WhatsApp e IA externos substituídos por demonstração. Foram conferidos login, restauração após recarga, saída, navegação nas nove áreas, seleção das propriedades e conversa/fotos no laboratório. No checkout foram percorridas as três etapas, conferida a abertura direta no pagamento para hóspede já preenchido e gerados QR e copia e cola demonstrativos. Não houve erros de console nesses fluxos.

A suíte completa terminou com **354 testes aprovados e zero falhas**, cobrindo autenticação/logout, persistência, migração, pesquisa/comparação, propriedades, fotos, checkout, valores financeiros, confirmação idempotente, PMS e logs. O login Firebase real retornou HTTP 200 no domínio final, com cookie HttpOnly/Secure/SameSite=Strict; sessão, leitura do painel e logout foram verificados. O estado confirmou Firestore, `localJournal=false`, nenhuma alteração pendente e ausência de campos de checkout Artax nas propriedades ativas. Leitura anônima do namespace foi recusada (HTTP 403). Metadados e regras do blog permaneceram inalterados. Não houve cobrança ou criação de reserva real nesta revisão.

Uma comparação real e somente de leitura consultou ambas as APIs Artax para 17–20/12/2026, dois adultos: Elizabeth R$ 3.328,00, Jardim Piri R$ 2.770,00. São valores daquela consulta, sujeitos a reconfirmação, e não tarifas fixas cadastradas. Nenhuma preferência foi selecionada, cobrança ou reserva criada nessa validação.

O login final, com um único card de acesso, logo centralizada e ícones discretos, foi conferido no navegador em celular de 375 × 812 px e desktop de 1366 × 900 px. No celular, o bloco mede 343 px, com 16 px de margem lateral e sem transbordamento horizontal. O acesso chegou ao painel sem erros de console. A instância isolada usada para revisão foi encerrada ao concluir os testes.

## Entrega e publicação

O pacote de upload é gerado por `scripts/package-hostinger.mjs`, contendo apenas frontend e gateway PHP. ZIP e pasta pública são separados do manifesto operacional de hashes. Dados, credenciais, relatórios e código Node não devem ir para a pasta pública. Uma entrega técnica antiga em `entrega-hostinger/aplicacao-node/` não é o pacote de upload.

Na arquitetura escolhida, a Hostinger já atende o subdomínio e recebe os arquivos públicos. O gateway PHP encaminha `/api/agente/*` ao Node fixo no Railway, preservando cookies e origem. Node, banco, sessão WhatsApp e integrações não são enviados à Hostinger. Não são necessárias mudanças de DNS.

O endereço é `https://agent.grupozanottohotelaria.com.br/`. A entrega atual é `output/agent` e `output/agent.zip`, com 25 arquivos públicos e sem credenciais. Copiar o conteúdo diretamente para `public/agent`, deixando `index.html` na raiz, sem pasta intermediária. O gateway físico `proxy.php?path=...` e o checkout `checkout.html?token=...` dispensam rewrite no fluxo principal. A pasta foi validada com PHP real: raiz, login Firebase, estado do painel e leitura de checkout retornaram HTTP 200; 365 testes passaram. Na inspeção desta rodada, o domínio público ainda exibiu “Em breve” e `/index.html` retornou 404; esta entrega precisa ser enviada ao diretório servido pelo subdomínio. Os demais sites/blog e registros DNS foram preservados.

## O que falta para uso público

1. Subir a nova entrega visual/gateway na Hostinger, sem alterar DNS. O backend já está publicado.
2. Conectar ou restaurar o WhatsApp já migrado e repetir o atendimento a partir do contato autorizado.
3. Homologar um ciclo autorizado de Pix/cartão e criação Artax, verificando o aceite real de `POST /booking/create`. Conferir também o callback bancário, o lançamento financeiro separado no PMS, os casos de indisponibilidade após pagar e o limite de cartões com 3DS. Detalhes em [FLUXO-RESERVAS.md](FLUXO-RESERVAS.md).
4. Alterar a allowlist somente quando houver decisão de abrir o atendimento. No estado atual, o bot permanece restrito ao contato autorizado de teste.

As etapas pendentes de publicação e homologação não são preenchidas por resultados simulados do laboratório.

## Integrações e tratamento de erros

O dashboard separa configuração de verificação real, com estados por Itaú Pix, Rede, DeepSeek, Firebase Auth, Firestore, WhatsApp e Artax por propriedade. Há horário, código seguro e orientação de erro; recusa de cartão e 3DS são atenções de pagamento, não indisponibilidade do banco. As verificações manuais não geram cobranças ou completions. Falha ao atualizar o painel marca os dados como anteriores e permite tentar novamente. Requisições bancárias têm limite de 25 segundos, sem retentativas financeiras automáticas. Credenciais de pagamento e parâmetros de URLs, validade Pix e parcelamento estão no ambiente Railway. Detalhes em [INTEGRACOES-E-ERROS.md](INTEGRACOES-E-ERROS.md).
