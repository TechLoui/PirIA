# Agente Zanotto

Central de atendimento e reservas do Grupo Zanotto Hotelaria. O painel segue os componentes atuais do administrativo do PWA Zanotto: Manrope, terracota, cartões arredondados e navegação lateral. Os oito ícones de navegação foram gerados para este aplicativo.

## Executar

1. Instale as dependências com `npm ci`.
2. Copie `.env.agente.example` para `.env.agente.local` e configure o ambiente privado.
3. Execute `npm run agente` e abra `http://localhost:8091/agente/`.
4. Configure Firebase Admin, a chave de criptografia, `AGENTE_AUTH_PROVIDER=firebase`, `AGENTE_ADMIN_EMAIL`, `AGENTE_ADMIN_UID` e `AGENTE_FIREBASE_WEB_API_KEY` no ambiente privado. Entre com a conta existente e autorizada do Firebase Auth; não grave a senha no repositório.

O carregamento mantém compatibilidade com `.env.reservapiri.local` e variáveis `RESERVAPIRI_*`. As variáveis `AGENTE_*` têm preferência. O runtime usa Firestore por padrão; JSON só existe em testes/legado offline isolados, nunca como fallback de produção.

O banco é o Firestore `grupo-zanotto/(default)`, com registros exclusivos em `agenteZanotto/main`. Configurações, propriedades, leads, conversas, reservas e sessão WhatsApp usam dados criptografados com AES-256-GCM; não há banco JSON nem journal local de produção. O volume é opcional para cache de fotos. Veja [configuração Firebase](AGENTE-ZANOTTO-FIREBASE.md).

O login usa Firebase Auth, restrito ao e-mail e UID configurados. O session cookie HttpOnly/Secure/SameSite=Strict dura oito horas e continua válido após reiniciar o Node. O logout aguarda a revogação por hash em `authSessionRevocations`, sem alterar usuários ou sessões de outros aplicativos. O token legado não autentica produção. A permissão Auth da conta de serviço se limita a consultar usuários e criar session cookies; não permite administrar contas. Veja [autenticação](AGENTE-ZANOTTO-AUTH.md).

## Áreas do painel

- **Dashboard:** indicadores e visão geral calculados dos registros reais.
- **Leads:** contatos, etapas comerciais, tags e observações, separados do histórico de atendimento.
- **Atendimentos:** conversas, propriedade associada, acompanhamento e atendimento humano.
- **Propriedades:** cadastro, briefing, fotos, políticas, capacidade e conexão Artax por propriedade.
- **Relatórios:** período, propriedade, funil, volume de atendimento e receita confirmada. Testes ficam identificados por origem.
- **Laboratório:** teste da IA com seleção de propriedade.
- **WhatsApp:** conexão por QR e controle das respostas sem apagar a sessão.
- **Configurações:** comportamento do agente, instruções e DeepSeek.

Casa Elizabeth e Casa Jardim Piri começam com briefing e fotos verificados nos sites oficiais de cada casa. Cada uma utiliza sua própria chave da API Artax. Uma casa não recebe fotos, capacidade ou preços da outra.

O atendimento funciona como recepção do grupo e consulta todas as propriedades habilitadas no cadastro. Informações, fotos, links e comparações não exigem escolher uma casa antes. A pesquisa de preços usa as mesmas datas e hóspedes nas integrações correspondentes, com até duas consultas simultâneas e indicação de resultados parciais. A preferência de reserva só muda após a escolha do cliente; o checkout reconfirma valor e condições da mesma propriedade antes de continuar.

O laboratório inicia em **Recepção do grupo** e também permite selecionar uma casa. Site institucional e Instagram são campos opcionais por propriedade; o bot consulta os links cadastrados, sem inventar perfis. Não há campo ativo de motor de reservas, e URLs de fonte não são links de pagamento. Veja [links oficiais](AGENTE-ZANOTTO-LINKS-OFICIAIS.md).

As fotos usam miniaturas, cache e carregamento estável no painel, com versões próprias para envio no WhatsApp. Pedidos por ambiente e paginação respeitam as fotos de cada casa. Detalhes e medidas em [fotos](AGENTE-ZANOTTO-FOTOS.md). O [briefing completo da Jardim Piri](AGENTE-ZANOTTO-JARDIM-PIRI.md) registra fontes oficiais, regras próprias e informações ainda não confirmadas. A atualização do cadastro antigo preserva os campos personalizados pela operação.

## Integrações

As credenciais Artax são específicas de cada propriedade: `ARTAX_ELIZABETH_API_KEY` e `ARTAX_JARDIM_PIRI_API_KEY` no servidor, com as chaves públicas separadas. Também é possível configurá-las nos campos de escrita do painel. Uma casa não reutiliza a chave de outra. Tarifas e disponibilidade vêm exclusivamente da API privada Artax, incluindo condições da tarifa. Sem chave, a cotação falha com orientação para a equipe; não existe fallback público. O Airbnb serve apenas como fonte das fotos autorizadas.

Os pagamentos mantêm a integração Itaú Pix e e.Rede já existente. O preço enviado ao banco é definido no servidor, com base na cotação. A confirmação usa consulta ao banco; um webhook não confirma o pagamento por conta própria. O laboratório usa um adaptador de demonstração separado, inclusive em seus links de checkout, e pode ser usado com as respostas do WhatsApp pausadas. Os testes automatizados não executam cobranças reais.

O registro no Artax exige habilitação por propriedade e pagamento confirmado no nosso Itaú/e.Rede. Na consulta real de estado, ambas as casas tinham escrita habilitada, mas o aceite/permissão efetivo do POST ainda não foi homologado. Leituras autenticadas passaram; criação de reservas foi validada somente com mocks. Envio incerto fica para conferência humana, sem repetição automática. Veja [AGENTE-ZANOTTO-ARTAX.md](AGENTE-ZANOTTO-ARTAX.md).

O teste WhatsApp continua restrito ao contato autorizado. O agente aguarda de 3 a 5 segundos antes de cada envio e aciona a presença de digitação. Ativar e pausar respostas fica exclusivamente na aba WhatsApp. Pausar preserva a autenticação; desconectar é uma ação separada.

As orientações comuns ficam em `settings.groupBrief`; cada casa mantém seu briefing específico. Editar as orientações do grupo não altera as informações da Elizabeth ou do Jardim Piri. O login possui arte gerada de atendimento com ícones e brasão, além do fundo GlassFold adaptado à identidade Zanotto; efeitos respeitam a preferência por movimento reduzido.

## Publicação

Repositório: https://github.com/TechLoui/Agente-Zanotto

Destino: https://agent.grupozanottohotelaria.com.br

O Node permanece no Railway, com uma réplica. A Hostinger recebe o frontend e o gateway PHP na pasta já existente do subdomínio, sem mudanças de DNS; veja [HOSTINGER.md](HOSTINGER.md). Configure no backend `AGENTE_HOST=0.0.0.0`, `AGENTE_PORT=8091`, `PORT=8091`, `AGENTE_TRUST_PROXY=true` e `AGENTE_PUBLIC_URL=https://agent.grupozanottohotelaria.com.br`. O healthcheck é `/api/health`. `AGENTE_DATA_DIR=/data/agente` pode abrigar cache de fotos, sem dados JSON ou autenticação WhatsApp de produção. A verificação da publicação desta atualização ainda está pendente.

Não envie `.env` preenchido, conversas, tokens ou arquivos de autenticação ao GitHub. A imagem Docker copia somente o código e os arquivos públicos. O diretório persistente não deve ser incluído no build.

O serviço é separado dos checkouts Casa Zanotto e Vila Zanotto. A publicação do agente não altera os serviços existentes.
