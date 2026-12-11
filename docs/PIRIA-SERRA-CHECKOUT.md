# Checkout Serra do Juá na PirIA

Conecta a ficha `diretorio-pousada-serra-do-jua` ao checkout da pousada. A ligação é autorizada por configuração privada e exige ficha publicada de hospedagem com a identidade Serra do Juá. Não transforma uma referência de diretório em parceria comercial.

A consulta usa o endpoint fixo do Serra do Juá e apenas a credencial específica da ponte. Não copia as chaves Artax ou Cielo. O modelo pode consultar a tarifa real; não recebe CPF, cartão ou dados de pagamento e não cria reserva ou cobrança. A ficha declara `testOnly`: o único quarto atualmente habilitado para o ensaio é Teste, R$5, um adulto, sem crianças.

O botão abre `/piria/reservar/` com a estadia da consulta. A camada PHP valida os parâmetros, consulta o backend fixo e aceita somente o checkout HTTPS da Serra com ticket da mesma estadia e finalidade. O checkout pede ao hóspede os dados e a confirmação. O Pix é emitido no serviço da pousada após conferência da reserva no Artax.

Configuração no backend PirIA: `PIRIA_SERRA_CHECKOUT_ENABLED`, `PIRIA_SERRA_CHECKOUT_SECRET` e `PIRIA_SERRA_BUSINESS_ID`. O segredo deve corresponder a `PIRIA_CHECKOUT_SECRET` no serviço Serra do Juá. Manter o marcador da PirIA desativado até publicar o checkout da pousada e os arquivos PHP/JS. O pacote Hostinger precisa incluir `CheckoutGateway.php`, a rota `piria/reservar/index.php` e as novas versões dos assets.

Verificações locais: 682 testes Node passaram; os gateways PHP do checkout e chat passaram (12 e 13 casos). Testes cobrem URL/estadia adulteradas, escopo por estabelecimento, mudança de preço, composição incompatível e ausência de privilégio comercial. A publicação e o teste real devem ser registrados abaixo, com IDs e estados sanitizados, sem dados do titular ou credenciais.

Coleta de empresas temporariamente pausada a pedido do usuário. Estado de retomada em `C:/Users/Lenovo/.codex/worktrees/piria-embaixadores/PirIA/docs/PIRIA-COLETA-RETOMADA.md`.

## Publicação e impedimentos — 10/12/2026

Serra do Juá: release `5fd12d9`, deploy `d525d339-bba6-4615-b716-d2ab83d8d393` em SUCCESS. Landing e módulo do checkout retornam 200, chamada sem a credencial retorna 401, e a consulta privada chega ao Artax. Os quinze vídeos originais foram preservados byte a byte por manifesto SHA-256, recuperados do commit público imutável 9409bfb durante o build para respeitar o limite de upload do Railway. As alterações específicas também foram incorporadas ao checkout original, preservando seu trabalho de assistente/WhatsApp.

PirIA: release `ea8f236`, deploy `c724923d-28d3-4443-aebd-46715c1cb063`. Credencial da ponte e ID configurados; o marcador público permanece **desativado** até concluir o upload e conferir o PHP. O tratamento diferencia falta de vaga de falha do fornecedor. Onze testes focados e os 25 testes PHP passaram após o ajuste.

O quarto Artax 8053, unidade 40611, plano 5088 existe, mas a API retornou `rooms: []` nas noites iniciadas em 11, 12, 13, 14, 15 e 18/12/2026. A consulta completa do conector para 12–13/12 retornou `available:false`, `totalOffers:0`, somente leitura. **Nenhuma reserva ou cobrança nova foi criada.** Não mudar tarifa, disponibilidade ou baixa financeira para forçar o ensaio. A pergunta sobre reutilizar o titular anterior ainda aguarda resposta; confirmar também um período que esteja liberado no Artax antes de prosseguir.

Pacote incremental preparado: `output/PiriTur-Checkout-Serra-v1.zip`, sete arquivos, 40.390 bytes, SHA-256 `4F58A07702940F3866DA3B2F7BBEC574761D9910D323477EE19E613A846455D5`. Contém apenas gateways, rota e atualização do asset; não inclui diretório, dados privados ou configurações. Destino conferido no hPanel: **piritur.com.br/public_html**. Upload não executado porque a extensão Chrome não tem a permissão de acesso a URLs de arquivos. Após o responsável habilitar a opção, enviar/extrair preservando as demais pastas, verificar `/piria/reservar/` e a proteção de `_app`, ativar o marcador e testar a conversa pública. Não publicar os pacotes antigos da coleta como parte deste ajuste.


## Atualização de 10/12/2026 — catálogo comercial futuro

O responsável confirmou que as acomodações reais ainda serão cadastradas no Artax. A leitura atual encontrou apenas categoria 8053 e plano 5088 (Teste), sem oferta para dois adultos no período consultado. A venda comercial permanece desativada. Não foram alterados quartos, tarifas, capacidades, pagamentos ou a baixa no PMS.

Criado o cliente Serra do Juá `3bb6f568-4b0b-4e0c-8e00-387c61836342`, com perfil canônico publicado, 12 fotos do acervo fornecido, logo e informações verificadas no projeto. O antigo registro municipal foi arquivado com referência ao perfil oficial para evitar duplicidade. O inventário local identificou 184 fotos e nove vídeos. Não foi autorizado um número gestor pelo WhatsApp para esta empresa nem criado acesso novo.

A conexão privada de acompanhamento consulta somente GET `/api/piria-checkout/readiness`, usando o segredo próprio da ponte; chaves Artax e Cielo permanecem no Serra. O painel mostra conexão consultada, quantidade de categorias/tarifas comerciais e a etapa de cadastro/validação. O retorno nunca libera vendas automaticamente. Após cadastrar as acomodações, ainda será preciso validar o checkout comercial com as regras e tarifas reais.

A hero foi corrigida para tocar os nove vídeos completos em sequência, usando os arquivos originais 1080 × 1920, sem ampliação/corte e sem botão de reprodução/pausa. A espera pelo download integral foi substituída por buffer inicial e confirmação de quadro decodificado. O HTML local em 4173 também foi atualizado, preservando o trabalho de assistente ainda não publicado. O teste isolado de navegador percorreu as nove fontes, verificou o enquadramento contain e a ausência do botão.

## Fluxo dentro da conversa — 10/12/2026

A ficha canônica do Serra usa `confirmationMode: piria_inline`. A intenção de reservar recebe uma resposta determinada pelo estado real da conexão, sem inventar um botão externo. No estado atual, informa que acomodações e tarifas comerciais ainda precisam ser cadastradas e validadas. O link institucional continua disponível para conhecer a pousada, mas não é apresentado como checkout habilitado.

O módulo `inline-booking.js` mantém no próprio chat as etapas de datas/hóspedes, acomodação e condições, formulário do titular, conferência, registro e Pix/andamento. O formulário chama uma rota própria; dados pessoais e tokens não entram no histórico nem são enviados ao modelo. Registrar reserva e gerar Pix exigem cliques distintos. Não há repetição automática de operações de escrita; erros incertos levam à consulta do andamento. Polling de status é somente leitura, e não confirma hospedagem a partir do navegador.

A ponte usa somente o serviço fixo do Serra e a credencial específica já existente, sem copiar chaves Artax/Cielo. Consulta e sessão têm assinaturas, prazo, estabelecimento, estadia, oferta e versão do perfil vinculados. O fornecedor precisa manter sua criação atômica e sua revalidação de preço, estoque, identidade da reserva e pagamento.

**A venda comercial não foi liberada.** O serviço real consultado retornou `technical_only`, zero categorias/tarifas comerciais e `canBook:false`. O novo conector exige simultaneamente `PIRIA_SERRA_INLINE_CHECKOUT_ENABLED=true`, `externalCheckout.bookingEnabled=true` no cliente e um retorno autenticado do Serra em modo `commercial`, com autorização e catálogo. Contagens positivas sozinhas não liberam vendas. O checkout atual do Serra permanece técnico: além do cadastro real no Artax, ainda será necessário adaptar e homologar seu contrato comercial (ocupação, seleção de oferta, políticas, total, registro e Cielo) antes de acionar essas liberações.

64 testes Node passaram, incluindo origem HTTP, escopo, bloqueios, assinatura, expiração, dados do titular separados da IA e reserva/Pix em simulação. Os gateways PHP de chat e checkout anteriores passaram (14 e 12 casos); o novo gateway valida e reduz o contrato público. Um navegador isolado percorreu o estado pendente e o fluxo completo com respostas locais simuladas, inclusive imagem do QR e status, sem navegar a outro site e sem criar reserva ou pagamento real. A consulta privada de produção foi somente GET readiness. O PHP/JS/CSS da Hostinger ainda depende da publicação do novo pacote incremental.

Publicado o runtime `0dec5b3`, deploy Railway `9fc4ef3c-f595-478c-915a-bf9e57706b14`, SUCCESS. GET público da conexão e a conversa real “quero reservar no serra o juá” retornaram `piria_inline`, `bookingEnabled:false`, `awaiting_catalogue`, parceiro Serra do Juá primeiro e 12 fotos. A ponte PHP local com o servidor de produção também retornou 200 e preservou esse descritor. Zero novas reservas ou pagamentos. Evidências sanitizadas em `output/reserva-inline/`.

Entrega incremental: `C:/Users/Lenovo/Documents/ChatGPT/PiriIA/output/reserva-inline/PiriTur-Reserva-PirIA-v1.zip`, 25 arquivos, 135.698 bytes, SHA-256 `3BA51167494229D63BAAC2A244BFD751C74BA3D864AFE161BE4FD822E7F8D9AB`. Substitui os incrementais anteriores e preserva o catálogo e a configuração privada existentes. Upload da Hostinger segue pendente da permissão de arquivos da extensão Chrome; a publicação do novo formulário não foi afirmada como concluída.

### Reteste do site publicado após pedido do responsável

Os arquivos já foram publicados na Hostinger: a página real carrega `inline-booking.js`, e os SHA-256 públicos desse módulo, `assistant.js` e `assistant.css` coincidem com a entrega local. Teste em navegador isolado, sem interceptação ou respostas simuladas, percorreu `Serra` → `Onde ficar` → `quero reservar no serra o juá`. As quatro chamadas do chat e a conexão do formulário responderam 200, sem falhas de rede. O Serra do Juá apareceu primeiro após a categoria de hospedagem e o botão abriu o bloco de reserva na mesma conversa, com selo dourado e aviso verdadeiro de catálogo pendente. A consulta pública de acomodação respondeu 409 `SERRA_BOOKING_NOT_READY`, sem criar reserva ou pagamento. A venda real continua desativada; a pendência de publicação dos arquivos está resolvida por evidência do site público. Evidências: `output/reserva-inline/ultimo-teste-publicado.json` e `C:/Users/Lenovo/Documents/ChatGPT/PiriIA/output/reserva-inline/teste-chat-publicado.png`.

### Regra de produto: reservas progressivas e ícones oficiais — 11/12/2026

Toda coleta de reserva deve seguir etapas de formulário, sem pedir datas, hóspedes e idades no mesmo bloco. O fluxo de hospedagem separa datas, hóspedes, idades condicionais, acomodação, titular, conferência e pagamento. A consulta de pousadas conectadas também tem formulário progressivo e só envia a composição completa à conversa após a conferência; seus dados de consulta não incluem documentos ou pagamento. Voltar preserva o rascunho. Nenhuma criança ou participante é acrescentado por inferência do sistema.

O fluxo da Vagafogo usa as categorias reais do catálogo e separa experiência, data, participantes, idades apenas quando exigidas, conferência e horários recebidos da agenda. Alterar a experiência atualiza seu ícone e os preços por categoria; rever datas e participantes invalida resultados anteriores. As consultas são explícitas e somente leitura. Os três ícones oficiais vêm de `iconeUrl` do catálogo; caminhos relativos apontam para `https://vagafogo.com.br/icons/reservas/`, não para o domínio da API (que retorna 404 para esses arquivos). O backend e o PHP aceitam somente imagens dos hosts e caminhos oficiais permitidos. A mesma imagem acompanha a escolha, as etapas e a cotação; falha de imagem usa o acervo local da marca.

A orientação progressiva foi centralizada em `reservation-steps.js` para o chat público, a IA por estabelecimento/WhatsApp e o canal exclusivo do Serra. Um pedido de esclarecimento de ferramenta conserva os campos já fornecidos e pergunta apenas o próximo grupo que falta. A regra não libera conectores nem vendas comerciais.

Validação: 76 testes Node passaram, além dos gateways PHP de experiências, chat e reserva. O navegador isolado percorreu hospedagem nativa em simulação, consulta guiada de hospedagem e experiências com categorias/ícones reais e respostas de consulta simuladas; conferiu idades com zero, ausência de crianças, voltar sem perda, consultas somente após conferência, horário obrigatório vindo da agenda, troca de experiência e largura de 390 px. Zero reservas ou pagamentos reais. A nova interface usa a versão de cache `reservation-steps-2` e requer novo incremental na Hostinger.
