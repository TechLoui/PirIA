# Etapas de implementação da PirIA (base Nagabot)

## Direção PirIA — 02/12/2026

A PirIA é a própria plataforma, usando a base técnica Nagabot: catálogo municipal, gestão de clientes, atendimento pelo site e pelos canais individuais, recomendações e programa de parceiros. O Grupo Zanotto é um dos clientes. Seu atendimento individual poderá recomendar restaurantes, passeios e outros nichos pertinentes ao hóspede, consultando conteúdo público aprovado da cidade. Reservas pelo bot exigem parceria válida e capacidades operacionais concedidas. O [briefing da PirIA](PIRIA.md) registra os campos, as permissões e as definições ainda necessárias. As etapas técnicas abaixo continuam servindo de base e não comprovam que o atendimento da cidade já esteja operacional.

## 1. Fundação e gestão — criada nesta entrega

Painel com login, demonstração local, clientes, usuários/papéis, concessão de módulos/provedores, cofre de credenciais, diagnóstico e impedimento de vendas sem teste e homologação. Firebase compartilhado autorizado da Naga Sistemas (`fut-ia-97aeb`) com namespace exclusivo `nagabot/main`, sem tocar na infraestrutura Zanotto ou nos dados dos demais aplicativos. Isolamento entre empresas e autorização de operações cobertos por testes. Authentication e primeiro login real ainda dependem da conclusão e verificação da configuração.

## 2. Runtime de atendimento por empresa

- Portar WhatsApp com instância e sessão criptografada por empresa, reconexão, deduplicação, pausa sem logout e filas por conversa.
- Remover persona, propriedades, telefone permitido e fallback bancário/PMS do Zanotto. Configuração vem do contexto da empresa, nunca de process.env alterado por requisição.
- IA por empresa: nome, apresentação, tom, instruções, horários, dados comerciais, links, fotos, transferência humana e limite de consumo. Definir chave da plataforma ou do cliente e cobrança de uso.
- Atendimento sem hospedagem não acessa ferramentas de disponibilidade, diárias ou reserva. Módulos revogados são retirados também das ferramentas da IA no servidor.
- Persistir mensagens, leads e eventos por empresa, sem consulta ampla de outros clientes.
- Homologar duas sessões simultâneas sem mistura de mensagens, arquivos, chaves ou contexto.

## 3. Pagamentos próprios e liberação de vendas

- Confirmar documentação iPag enviada pelo usuário e contratação de cada provedor. Recebíveis vão para a conta do cliente, sem usar a conta Zanotto.
- Portar Itaú por cliente: OAuth, mTLS, certificados e permissões. Implementar Asaas e iPag com contratos reais e ambientes separados.
- Criar cobrança, consultar estado, Pix QR/copia e cola, cartão por página/link seguro e cancelamento/estorno quando suportado. Nunca gravar cartão/CVV em mensagens, logs ou Firestore.
- Checkout usa token opaco vinculado a empresa/pedido/valor/moeda/expiração. Valores não vêm do navegador e ninguém define status pago no painel.
- Webhook resolve conta/provedor pelo cadastro interno, valida assinatura/token, deduplica eventos e consulta o banco. O payload não confirma pagamento por si só.
- Comparar valor, moeda e referência; tratar expiração, recusa, atraso, duplicidade, transporte e resultado incerto. Liberar somente métodos/ambiente homologados.
- Suspensão ou troca de chave bloqueia novas cobranças; cobranças existentes continuam conciliadas sob sua versão de credencial para evitar recebimentos sem acompanhamento.
- Definir cartão hospedado/tokenizado, PCI, 3DS e URLs permitidas antes de habilitar cartão no novo produto.

## 4. Hospedagem e PMS

- Modelo comum: propriedades/quartos, fotos, briefing, políticas, disponibilidade, orçamento e criação de reserva. Preservar IDs e capacidades do conector.
- Hospedin: conferir OAuth, escopos, Tarifário v3, conta habilitada para preços e acesso a webhooks.
- Artax: generalizar adaptadores existentes e validar escrita por estabelecimento.
- Tô de Férias/Hsystem: obter contrato técnico e habilitação; não deduzir endpoints.
- Reconferir disponibilidade/preço e definir bloqueio de inventário e compensação. Um pagamento gera uma única reserva no PMS.
- Pagamento confirmado com PMS indisponível: `payment_confirmed_reservation_pending`, retry idempotente, alerta ao operador e mensagem adequada. Não cobrar novamente para reenviar a mesma reserva.

## 5. Publicação e operação

- Repositório privado configurado: [TechLoui/PirIA](https://github.com/TechLoui/PirIA), branch `main`.
- Projeto, ambiente de produção e serviço Nagabot criados no Railway; domínio atribuído [nagabot-production.up.railway.app](https://nagabot-production.up.railway.app). A conta de serviço Firebase, chave mestra e variáveis privadas do Nagabot estão no Railway. Ainda verificar a implantação final; cadastro de infraestrutura não comprova aplicação operacional.
- Firestore e Authentication de `fut-ia-97aeb` configurados e verificados em produção. Admin `naga@nagasistemas.com` autorizado por UID privado, login/sessão HTTP 200, logout e revogação validados. Perfil administrativo persistido em `nagabot/main`; zero clientes fictícios criados. Infraestrutura e acesso estão concluídos; conectores operacionais permanecem nas etapas anteriores deste plano.
- Preservar os demais aplicativos do Firebase compartilhado. O arquivo `deploy/nagabot/firestore.rules.fragment` é referência de fragmento: não publicar como regras completas do projeto nem executar `firebase deploy --only firestore:rules` a partir do template herdado. Qualquer integração deve considerar regras abrangentes e manter as permissões dos demais sistemas.
- Não copiar segredos, IAM, regras, sessões ou dados Zanotto. Não reutilizar credenciais de bancos do projeto original.
- Node persistente para WhatsApp/webhooks. Frontend separado pode usar gateway próprio; o pacote Hostinger herdado aponta para Zanotto e não deve ser publicado como Nagabot.
- Backups, retenção, auditoria, logs redigidos, alertas e controle de consumo por cliente.
- Antes de escalar, coordenação distribuída e versão/CAS para concessões, credenciais, testes e confirmação financeira.
- Aceite: empresas A/B isoladas; atendimento-only sem APIs de hospedagem/venda; conectores homologados; webhooks duplicados/fora de ordem; reconexão WhatsApp; revogação de módulos/chave expirada; pagamento recebido com falha PMS; retorno seguro após reinício.

## Informações ainda necessárias

Conta iPag da plataforma e homologação das mensalidades; acesso técnico de Tô de Férias/Hsystem; contratação e permissões de cada sistema de reserva; implementação e homologação das operações comerciais. O Firebase compartilhado da Naga, Authentication e o primeiro login da fundação já foram configurados e verificados, conforme [IMPLANTACAO.md](IMPLANTACAO.md). Atendimento por IA/WhatsApp e vendas continuam pendentes de suas etapas próprias.


## Entrega do catálogo — 02/12/2026

Concluídos nesta branch: nome PirIA no repositório e painel, guia público `/explorar`, base de 1.272 registros com fontes, sendo 78 publicados e 1.194 rascunhos, busca/categorias/paginação, edição administrativa guiada em cinco etapas, publicação/arquivamento, parceria e benefício separado da habilitação comercial. O lote 3 acrescenta fontes cartográficas, diretórios locais e um índice separado de 447 páginas editoriais. Cache de consultas e sobreposição das edições persistidas mantêm os cadastros administrativos após novos deploys.

Validação: 459 testes automatizados aprovados; conferência anterior no navegador do guia, filtros, ficha Casa Zanotto e cadastro em etapas; smoke HTTP do lote ampliado com 78 fichas públicas, 1.272 administrativas e sem vazamento de rascunhos. Código na branch `feat/piria-pirenopolis`; produção ainda usa `main` até publicar a entrega.

Pendentes: ampliar cobertura da cidade, selecionar fotos autorizadas, migrar IA/WhatsApp por cliente, integrar catálogo aos atendimentos e habilitar reservas somente com conectores homologados.

## Ampliação e persistência — 03/12/2026

O lote 4 acrescentou 262 entradas de pesquisa em natureza/experiências, gastronomia e artesanato/cultura, combinando novas fichas com revisões de IDs existentes. A consolidação tem 1.451 registros (130 publicados e 1.321 rascunhos), com 383 briefings e 118 referências de imagens. O [relatório do lote](PESQUISA-AMPLIADA-LOTE4.md) descreve as fontes e a cobertura ainda parcial.

A importação autorizada gravou e conferiu os 1.451 registros no Firestore `fut-ia-97aeb`, em `nagabot/main/businesses`, usando 30 transações limitadas. Futuras importações só atualizam pesquisas cujo hash e autor continuam intactos; edições administrativas e arquivamentos prevalecem. Editor e importador atualizam uma revisão compartilhada, evitando releituras integrais sem mudança. A suíte passou com 465 testes; após a QA final de aliases, mais 19 verificações direcionadas passaram. O código continua na branch `feat/piria-pirenopolis`; a publicação Railway não foi realizada nesta etapa.

## Clientes e mensalidades — 03/12/2026

Implementados perfis de cliente por nicho, edição guiada do estabelecimento/orientações privadas, envio para revisão, permissões do administrador da empresa e gestão central de mensalidades. A consulta iPag confere cliente/assinatura, ambiente, valor e plano; divergências não confirmam pagamento e removem o link de cobrança. O Paytour possui teste de autenticação/leitura por loja, sem venda. Tô de Férias usa o domínio confirmado `www.todeferias.com.br`; Hsystem e os demais sistemas exibem a documentação e os acessos necessários.

Validação: 488 testes aprovados, QA de desktop/mobile e fluxos em demonstração local com dados fictícios. Nenhuma assinatura, cobrança ou reserva real foi criada. Os próximos passos concretos estão em [CLIENTES-ASSINATURAS.md](CLIENTES-ASSINATURAS.md), [INTEGRACOES-IPAG.md](INTEGRACOES-IPAG.md) e [INTEGRACOES-RESERVAS.md](INTEGRACOES-RESERVAS.md).
