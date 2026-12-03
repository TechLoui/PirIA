# Ativação do painel de um cliente

Depois de aprovar o cadastro, o administrador gera um link de acesso para o responsável já conferido no CRM. O responsável abre o link no celular, define e repete sua senha e recebe a opção de entrar no próprio painel. Não precisa informar um UID Firebase à equipe.

O link tem validade de sete dias e só aparece inteiro quando é gerado. Ele não envia e-mail ou WhatsApp por conta própria. O administrador copia e encaminha pelo canal acordado. Um novo link substitui um convite anterior ainda não iniciado; uma ativação que já tentou criar a conta precisa ser conferida antes de gerar outro convite.

## API e páginas

- `POST /api/nagabot/admin/tenants/:id/access-invites`: `{ "confirm": true, "email"?: "mesmo e-mail do CRM" }`; retorna `{ invitation, activationUrl }`.
- A consulta administrativa usa `service.getAdmin(actor, tenantId)`, retornando convite resumido, configuração e estado de acesso.
- `GET /api/piria/access-activation`, com `X-Access-Token`: apresenta nome do negócio, e-mail mascarado, validade e estado da ativação, sem consultar o Firebase.
- `POST` na mesma rota, com o mesmo cabeçalho: recebe somente `{ password }` ou `{ "recover": true }`.
- `GET /ativar/` serve `public/nagabot/activate.html`, com estilos e comportamento nos arquivos `activate.css` e `activate.js`.

A senha tem entre 8 e 128 caracteres, até 256 bytes, sem caracteres de controle. A confirmação é local no formulário. A página não salva senha ou token em armazenamento do navegador. O token aparece no fragmento `#acesso=...`, fora do caminho e da query enviados ao servidor, e é enviado à API somente no cabeçalho dedicado. A API deve usar `Cache-Control: no-store`, limitar tentativas e exigir a origem publicada para alterações.

## Identidade e permissões

O convite usa 32 bytes aleatórios; somente o SHA-256 é persistido em `nagabot/main/tenantAccessInvites`. O UID é calculado pelo servidor a partir do cliente e de seu cadastro aprovado. E-mail, UID, papel e cliente não são aceitos na ativação pública.

O provisionamento usa somente `getUser`, `getUserByEmail` e `createUser` do Firebase Admin. A criação aceita um UID próprio e uma senha escolhida pelo usuário; identidade duplicada é recusada pelo provedor. Não se chama `updateUser`, não se redefine senha e não se atribuem privilégios gerais. Referência: [gerenciamento de usuários do Firebase Admin](https://firebase.google.com/docs/auth/admin/manage-users).

Conta preexistente com aquele e-mail ou UID interrompe a ativação por convite. O responsável deve entrar na conta existente e solicitar o vínculo administrativo correspondente. Possuir o link não comprova titularidade de uma conta Firebase anterior. O e-mail continua com `emailVerified: false`; o fluxo não simula verificação por e-mail.

Criar a identidade não libera o painel sozinho. A transação final confere novamente cliente ativo, cadastro aprovado, e-mail e revisão do CRM, convite vigente e UID esperado. Ela grava o usuário com `platformRole: null`, associação `admin` somente ao cliente do convite e `tenant.accessStatus: active`, junto do estado final do convite. Uma falha nessa transação deixa a identidade sem novas permissões na plataforma.

## Concorrência, resultado incerto e recuperação

A ativação reserva uma tentativa por até dois minutos antes de chamar o provedor. O servidor grava `providerAttemptedAt` antes de criar a conta e nunca persiste a senha ou seu resumo. Confirmações simultâneas não criam duas contas nem disputam senhas diferentes.

Quando a chamada pode ter chegado ao Firebase, o mesmo convite não faz outro `createUser`. A opção **Verificar ativação** consulta o UID reservado e permite finalizar uma criação já confirmada, sem pedir outra senha. A identidade precisa ter UID/e-mail esperados, estar ativa e ter data de criação compatível com a tentativa persistida. Uma conta antiga não passa a ser aceita como recuperação.

Se a criação ainda não puder ser confirmada, o acesso fica em conferência; não há repetição automática nem redefinição de senha. Se o processo caiu antes de registrar qualquer tentativa de criação, após expirar a reserva o responsável pode preencher novamente sua senha. Alterações no CRM, suspensão do cliente ou revogação de um convite não iniciado impedem o uso do link.

## Validação

`node --test test/piritur-tenant-access.test.js test/nagabot-auth.test.js test/piritur-client-registration.test.js` passou com 29 testes: memória e Firestore simulado, autorização persistida, e-mail conferido, identidade existente, concorrência, recuperação sem senha, falha de persistência antes da liberação, reinício, expiração, troca de link, cadastro alterado e bloqueio de privilégios gerais. Nenhum usuário real foi criado; os SDKs de identidade são substituídos nos testes. A inspeção visual da página e o fluxo HTTP completo dependem da montagem das rotas pelo runtime.
