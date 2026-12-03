# Prospecção e proposta comercial — PiriTur

Implementação de 03/12/2026, a partir da lista e das condições enviadas pelo usuário. O CRM distingue contatos em prospecção dos clientes que já possuem um espaço na plataforma. Somente o administrador geral ativo pode acessar esses dados.

## Uso na central

Em **CRM**, use **Clientes** para os cadastros vinculados à plataforma, **Prospecção** para organizar oportunidades e **Retornos** para acompanhar os contatos agendados. A agenda usa data e hora de São Paulo, independentemente do fuso do computador. Os filtros permitem localizar um contato pelo nome, etapa, tipo e retorno.

O cadastro de prospecção é guiado. Registre somente os dados conhecidos: nome, pessoa física/jurídica ou tipo ainda não definido, contato, e-mail/telefone opcionais, etapa, próximo retorno e notas internas. Criar ou editar um prospect não cria usuário, cliente pagante, parceria pública, assinatura ou cobrança.

Em **Registrar contato**, anote o resultado da conversa e seu resumo. Escolha entre contato realizado, sem resposta, reagendado ou sem interesse. Para reagendar, é obrigatório informar o próximo retorno. Cada registro fica no histórico, com data e autor; contatos anteriores não são substituídos pelo novo resumo. Nenhuma mensagem é enviada automaticamente por e-mail ou WhatsApp. A agenda não é uma automação de lembretes externos.

## Lista recebida

O botão de inclusão da lista inicial apresenta os 16 nomes antes de confirmar. A importação é explícita e idempotente: repeti-la não duplica nem sobrescreve os registros já incluídos. A origem é identificada como `user_list_2026-12-03`; não são criados contatos ou classificações fiscais inventados.

- Casa e Vila Zanotto
- Rancho do Ralf
- Vila Velha
- Caminho dos Pireneus
- Pousada Lara
- Vila Rica
- Pousada Fênix
- Choupanas da Lagoa
- Vagafogo
- Restaurante Serra Colonial
- Papelaria Santiago
- Real Homecenter
- Bazar Flor
- Tora Preço Centro
- Tora Preço Bonfim
- Mercado São Judas

“Casa e Vila Zanotto” permanece como uma entrada, conforme a lista recebida, até definir se haverá dois contratos. Cada oportunidade pode ser editada normalmente; a importação não tenta associar homônimos a fichas públicas ou a contas existentes. A lista fica pronta para inclusão pela central, sem uma importação silenciosa no início do servidor ou durante consultas.

## Primeiros 12 meses

A proposta comercial inicial é uma mensalidade de **R$ 60 para o plano geral** e **R$ 30 para pessoa física**, durante os primeiros 12 meses após a adesão. Não há cobrança por clique ativada. A classificação de um prospect ainda não definido precisa ser conferida antes de formalizar qualquer proposta.

No relacionamento de um cliente existente, informe a data de adesão. O servidor calcula a data de revisão após 12 meses e sinaliza quando ela chega. Para adesão em 29 de fevereiro, a revisão ocorre em 28 de fevereiro do ano seguinte. Sem adesão informada, o sistema não presume que o período já começou. O valor mostrado é uma proposta comercial; salvar o CRM não modifica uma assinatura iPag já existente nem cria boleto automaticamente.

Ao completar 12 meses, a revisão continua manual. Não há conversão automática para cobrança por clique e nenhum preço por clique foi definido. Medição atribuída de cliques por cliente e relatório de cliques para essa negociação ainda exigem implementação própria; as métricas atuais de uso público da IA não comprovam cliques ou vendas de um estabelecimento. Não devem ser usadas como faturamento por clique.

## API privada

Prefixo: `/api/nagabot`.

| Método e rota | Uso |
| --- | --- |
| `GET /admin/crm/prospects` | Lista resumida, política comercial e disponibilidade da importação inicial |
| `GET /admin/crm/prospects/:id` | Cadastro e histórico completo de um contato |
| `POST /admin/crm/prospects` | Cria oportunidade |
| `PUT /admin/crm/prospects/:id` | Atualiza parcialmente os campos permitidos |
| `POST /admin/crm/prospects/import-initial` | Importa a lista após `{ "confirm": true }` |
| `POST /admin/crm/prospects/:id/contacts` | Acrescenta resumo, resultado e próximo retorno |

O horário acordado é armazenado em `nextContactAt`, no formato `YYYY-MM-DDTHH:mm`, no fuso `America/Sao_Paulo`. O histórico usa instantes ISO UTC e é exibido no fuso de São Paulo. A listagem retorna apenas o último contato e a quantidade total; o histórico completo é carregado ao abrir os detalhes.

A persistência permanece em `nagabot/main/crmProspects`, separada do catálogo público e dos clientes. As alterações verificam o administrador persistido e usam transações para não perder contatos concorrentes. Há limite explícito de 500 prospects por listagem e de 100 registros por histórico; atingir o limite exige paginação, sem truncamento silencioso. A auditoria identifica ação, autor e registro, sem copiar notas ou contatos privados.

Validação: 214 testes conjuntos aprovados, incluindo concorrência, autorização persistida, datas, importação idempotente, propostas comerciais e handlers reais da interface exercitados offline. O smoke HTTP local importou os 16 nomes uma vez, repetiu a importação com zero novos registros e preservou dois agendamentos anteriores no histórico. A listagem trouxe só o último contato. Não houve criação de tenant ou chamada ao modelo/financeiro; os dados locais de teste foram removidos reiniciando o processo em memória.

Verificações automatizadas usam memória e Firestore simulado. Não criam prospect, conta, assinatura ou cobrança em produção e não contatam as empresas da lista. A revisão visual do novo CRM continua pendente, pois o navegador de testes não está disponível nesta sessão.
