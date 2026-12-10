# Checkout Serra do Juá na PirIA

Conecta a ficha `diretorio-pousada-serra-do-jua` ao checkout da pousada. A ligação é autorizada por configuração privada e exige ficha publicada de hospedagem com a identidade Serra do Juá. Não transforma uma referência de diretório em parceria comercial.

A consulta usa o endpoint fixo do Serra do Juá e apenas a credencial específica da ponte. Não copia as chaves Artax ou Cielo. O modelo pode consultar a tarifa real; não recebe CPF, cartão ou dados de pagamento e não cria reserva ou cobrança. A ficha declara `testOnly`: o único quarto atualmente habilitado para o ensaio é Teste, R$5, um adulto, sem crianças.

O botão abre `/piria/reservar/` com a estadia da consulta. A camada PHP valida os parâmetros, consulta o backend fixo e aceita somente o checkout HTTPS da Serra com ticket da mesma estadia e finalidade. O checkout pede ao hóspede os dados e a confirmação. O Pix é emitido no serviço da pousada após conferência da reserva no Artax.

Configuração no backend PirIA: `PIRIA_SERRA_CHECKOUT_ENABLED`, `PIRIA_SERRA_CHECKOUT_SECRET` e `PIRIA_SERRA_BUSINESS_ID`. O segredo deve corresponder a `PIRIA_CHECKOUT_SECRET` no serviço Serra do Juá. Manter o marcador da PirIA desativado até publicar o checkout da pousada e os arquivos PHP/JS. O pacote Hostinger precisa incluir `CheckoutGateway.php`, a rota `piria/reservar/index.php` e as novas versões dos assets.

Verificações locais: 682 testes Node passaram; os gateways PHP do checkout e chat passaram (12 e 13 casos). Testes cobrem URL/estadia adulteradas, escopo por estabelecimento, mudança de preço, composição incompatível e ausência de privilégio comercial. A publicação e o teste real devem ser registrados abaixo, com IDs e estados sanitizados, sem dados do titular ou credenciais.

Coleta de empresas temporariamente pausada a pedido do usuário. Estado de retomada em `C:/Users/Lenovo/.codex/worktrees/piria-embaixadores/PirIA/docs/PIRIA-COLETA-RETOMADA.md`.
