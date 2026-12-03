# CRM comercial da PiriTur

O CRM registra o relacionamento comercial com clientes já existentes na plataforma. Há um perfil por `tenantId`, persistido em `nagabot/main/tenantCrm/{tenantId}`. O cadastro de clientes existente não foi alterado; consultar um perfil ainda não configurado apresenta os valores iniciais sem criar registros.

Somente o administrador geral ativo pode consultar e editar o CRM. Cada operação verifica novamente o usuário persistido. Administradores de estabelecimentos não têm acesso a esses dados.

## API

- `GET /api/nagabot/admin/crm`: `{ profiles, summary }`; inclui os clientes existentes, com até 500 registros por consulta.
- `GET /api/nagabot/admin/tenants/:id/crm`: `{ profile }`.
- `PUT /api/nagabot/admin/tenants/:id/crm`: edição parcial; retorna `{ profile }`.

O perfil retornado contém `id`, `tenantId`, `tenantName`, `personType`, `legalName`, `documentMasked`, `documentConfigured`, `contactName`, `email`, `phone`, `billingAddress`, `stage`, `partnerStatus`, `isFeatured`, `paymentMethod`, `nextContactDate`, `commercialStartDate`, `commercialTerms`, `notes` e `updatedAt`. O resumo contém `total`, `configured`, `activePartners`, `featured` e `byStage`.

Campos aceitos no PUT:

| Campo | Regra |
| --- | --- |
| `personType` | `pf` ou `pj`; inicial `pj` |
| `legalName` | Até 160 caracteres; inicial é o nome do cliente |
| `document` | CPF numérico com 11 dígitos ou CNPJ com 12 caracteres alfanuméricos e 2 dígitos verificadores, com verificação dos dígitos; aceita pontuação e CNPJs numéricos existentes |
| `contactName` | Até 120 caracteres |
| `email` | Opcional; válido, até 254 caracteres |
| `phone` | Opcional; 11 a 13 dígitos, aceita formatação brasileira |
| `billingAddress` | Objeto opcional com `street`, `number`, `district`, `city`, `state`, `zipcode` e `complement`; `null` limpa o endereço |
| `stage` | `lead`, `contacted`, `proposal`, `active` ou `paused`; inicial `lead` |
| `partnerStatus` | `inactive` ou `active`; inicial `inactive` |
| `isFeatured` | Booleano; exige parceria ativa; inicial `false` |
| `paymentMethod` | `boleto`, `pix`, `credit_card` ou `not_defined`; inicial `not_defined` |
| `nextContactDate` | Opcional; data real em `YYYY-MM-DD` |
| `commercialStartDate` | Opcional; data de adesão em `YYYY-MM-DD`, usada para calcular a revisão comercial após 12 meses |
| `notes` | Até 2.000 caracteres |

Omitir `document` preserva o documento existente. Enviar `document: ""` remove o documento. Alterar PF/PJ quando há documento exige substituí-lo ou removê-lo explicitamente. Nenhum endpoint devolve o documento integral, mesmo ao administrador geral.

O endereço comercial aceita rua até 120 caracteres, número até 20, bairro até 80, cidade até 100 e complemento até 80. A UF é normalizada para maiúsculas e deve ser brasileira; o CEP aceita formatação com hífen e é armazenado com oito dígitos. Campos vazios são permitidos no CRM. A emissão de boleto exige endereço completo e respeita limites menores do iPag, detalhados em [IPAG-BOLETO.md](IPAG-BOLETO.md).

A validação do CNPJ alfanumérico segue o [manual técnico da Receita Federal](https://www.gov.br/receitafederal/pt-br/centrais-de-conteudo/publicacoes/documentos-tecnicos/cnpj/manual-dv-cnpj.pdf): conversão dos caracteres por ASCII menos 48 e cálculo módulo 11. Letras minúsculas são normalizadas para maiúsculas antes de cifrar.

## Privacidade e exibição pública

O documento é cifrado com AES-256-GCM pelo cofre existente. O contexto inclui cliente, versão e a identidade exclusiva `crm-document`, separada dos provedores reais. Esse cofre utiliza o tipo técnico `payments` e o ambiente de contexto `sandbox`; isso não configura integração nem executa operação financeira. A máscara revela apenas os dois últimos dígitos. O registro de auditoria contém somente ação, autor, cliente e horário.

`repository.listPublicPartners()` devolve somente `tenantId`, `partnerStatus` e `isFeatured`, e somente quando a parceria está ativa e o cliente correspondente está ativo. O Firestore consulta projeções desses campos e do estado do cliente. Notas, contatos, documentos e dados cifrados nunca fazem parte dessa resposta pública. A associação com uma empresa do catálogo usa o campo interno `tenantId`.

Ativar uma parceria representa aprovação comercial manual. Não confirma pagamento nem altera o estado financeiro da assinatura. A suspensão do cliente retira sua elegibilidade pública mesmo que a parceria esteja marcada como ativa.

## Assinaturas e boletos

A proposta inicial é R$ 60 por mês para pessoa jurídica/plano geral ou R$ 30 por mês para pessoa física, durante os primeiros 12 meses de adesão. `commercialTerms` é calculado pelo servidor com valor sugerido, início, data da revisão e sinalização de revisão necessária. O campo é somente leitura: não configura preço no iPag, não modifica contratos existentes e não ativa cobrança por clique ao completar o período. A área **Prospecção** e a agenda de **Retornos** organizam contatos antes da contratação, sem criar tenants ou acessos; consulte [PIRITUR-PROSPECCAO.md](PIRITUR-PROSPECCAO.md).

`paymentMethod` é apenas a preferência comercial de pagamento. Salvar `boleto` não emite boleto, cria cobrança, abre conta ou cria assinatura. A vinculação e consulta de assinaturas existentes permanece na área financeira já implementada; novas configurações financeiras continuam iniciando no ambiente de testes (`sandbox`). Nenhuma integração ou credencial financeira é alterada ao salvar o CRM.

O fluxo administrativo de boleto está implementado em uma ação separada: o administrador geral prepara uma prévia com competência, valor, vencimento e descrição, confere o pagador salvo no CRM e confirma explicitamente a emissão. A prévia expira em 15 minutos, exibe o documento mascarado e não faz chamada financeira. Mudanças no cadastro ou na configuração exigem uma nova prévia. O histórico e as ações de emissão permanecem exclusivos do administrador geral; administradores de estabelecimentos não têm acesso.

A emissão fica bloqueada sem `PIRIA_IPAG_BOLETO_CALLBACK_URL` e a chave privada `PIRIA_IPAG_CALLBACK_SIGNATURE_KEY`; produção exige também `PIRIA_IPAG_BOLETO_LIVE_ENABLED=true`. O receptor autenticado e a conciliação por consulta estão implementados: somente o retorno consultado na iPag pode confirmar o pagamento de um boleto de produção já conhecido. A recorrência documentada pela iPag usa cartão; boleto mensal é emitido separadamente, com prévia e confirmação administrativa. O CNPJ alfanumérico permanece aceito no CRM e bloqueado especificamente na emissão até homologação do método de boleto. A documentação completa está em [IPAG-BOLETO.md](IPAG-BOLETO.md).

A reserva exclusiva por cliente, competência e ambiente impede emissões concorrentes ou repetidas. Resultado incerto mantém o bloqueio e pode ser conferido pela consulta administrativa, sem repetir a emissão. Emitir não confirma recebimento; o pagamento depende da conciliação, e parceria/destaque continuam sob aprovação comercial. A central Cadastros e WhatsApp oferece modelos com variáveis, prévia, fila, envio confirmado e agendamento, sem enviar nada ao abrir a tela. Os fluxos estão em [PLATFORM-COMMUNICATIONS.md](PLATFORM-COMMUNICATIONS.md) e [CLIENT-REGISTRATION.md](CLIENT-REGISTRATION.md).

## Validação

A suíte conjunta de backend e descoberta teve 195 testes aprovados. Os testes de boleto usam transporte simulado, incluindo persistência, concorrência e falhas, sem emitir boleto real ou de sandbox. Os handlers da interface foram exercitados offline, sem navegador. O smoke HTTP de demonstração conferiu uma prévia com documento mascarado e zero emissões. A revisão visual dos novos formulários ainda precisa ser realizada no navegador.

Validação local: `node --test test/piritur-crm.test.js`.
