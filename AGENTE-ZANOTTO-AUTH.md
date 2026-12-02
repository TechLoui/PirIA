# Login administrativo no Firebase

O Firebase Authentication do projeto `grupo-zanotto` é a autoridade de e-mail/senha. O agente usa somente a conta administrativa existente e permitida pelo ambiente; não cria usuários, altera senhas, define claims ou modifica regras/blog/Storage.

O frontend mantém os endpoints `POST /api/agente/admin/auth/login`, `GET /api/agente/admin/auth/session` e `POST /api/agente/admin/auth/logout`. O login encaminha e-mail/senha ao endpoint oficial `accounts:signInWithPassword` em HTTPS. O ID token recebido é validado pelo Admin SDK, inclusive projeto, usuário permitido, revogação e autenticação recente, antes de criar o session cookie Firebase. Senha, ID token e refresh token ficam somente na memória dessa solicitação; não vão para JSON, Firestore, localStorage ou respostas da API. [REST oficial](https://firebase.google.com/docs/reference/rest/auth#section-sign-in-email-password), [session cookies oficiais](https://firebase.google.com/docs/auth/admin/manage-cookies).

## Ambiente do servidor

| Variável | Uso |
| --- | --- |
| `AGENTE_AUTH_PROVIDER=firebase` | Declara o provedor de autenticação. |
| `AGENTE_FIREBASE_WEB_API_KEY` | Chave pública do aplicativo Firebase do projeto correto, usada na API Auth. Não é a chave privada Admin. |
| `AGENTE_ADMIN_EMAIL` | Único e-mail administrativo autorizado, normalizado para minúsculas. |
| `AGENTE_ADMIN_UID` | UID exato da conta existente; recomendado para vincular também a identidade, além do e-mail. |
| `AGENTE_FIREBASE_PROJECT_ID=grupo-zanotto` | Projeto fixo validado pelo código. |
| `AGENTE_FIREBASE_SERVICE_ACCOUNT_B64` ou `AGENTE_FIREBASE_SERVICE_ACCOUNT_JSON` | Credencial privada Admin existente, somente no ambiente servidor. |
| `AGENTE_PUBLIC_URL` | Origem HTTPS pública usada pelo painel e pelo controle de origem. |

Com e-mail e web API key configurados, o provedor efetivo é Firebase. Em produção esses campos são obrigatórios: o hash local antigo e o Bearer administrativo legado não permitem acesso. O antigo `AGENTE_ADMIN_PASSWORD_HASH` deixa de ser usado; remover sua variável após confirmar a migração com sucesso. Fora de produção, somente um ambiente sem credenciais Firebase mantém o token de desenvolvimento para testes locais.

## Permissões mínimas

O papel IAM Auth da conta de serviço contém somente:

- `firebaseauth.users.createSession`, para criar o session cookie.
- `firebaseauth.users.get`, para validar o usuário e verificar revogação/desativação.

Não exige `roles/firebaseauth.admin`, criação/exclusão de usuários, `firebaseauth.users.update` ou modificação das regras. A conta de serviço também conserva sua permissão Firestore já autorizada. [Mapeamento oficial de métodos e permissões](https://docs.cloud.google.com/identity-platform/docs/access-control).

## Sessão e saída

O navegador recebe apenas `__Host-agente_session`, um session cookie Firebase com `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, sem `Domain`, com duração padrão de oito horas. O backend chama `verifySessionCookie(cookie, true)` em cada solicitação administrativa e verifica novamente o e-mail/UID permitido. Uma sessão válida pode continuar após reiniciar o Node; senha alterada, conta desativada ou revogação no Firebase bloqueiam o acesso conforme a validação do provedor.

O logout grava de forma aguardada somente o SHA-256 do cookie e as datas de revogação/expiração em `agenteZanotto/main/authSessionRevocations/{hash}`. O cookie completo e os tokens não são gravados. Isso invalida também uma cópia daquele cookie após reinícios, sem revogar sessões da mesma conta em outros aplicativos nem alterar usuários do Firebase Auth. Essa coleção é independente do manifesto dos dados de negócio e das sessões WhatsApp.

Se Firebase Auth, IAM ou a consulta Firestore de revogação estiverem indisponíveis, o acesso falha com erro redigido e sem aceitar hash/token antigo. O gateway PHP Hostinger repassa os cookies na mesma origem; ele não guarda credenciais nem precisa receber configuração privada Firebase.

## Verificação local sem chamadas externas

```sh
node --test test/agente-admin-auth.test.js
```

Os testes usam Auth/REST/Firestore falsos e HTTP local para validar autorização por e-mail/UID/projeto, cookies, expiração, desativação, logout persistente, falhas de IAM, ausência de tokens/senha em dados e bloqueio de requisições de outra origem. Testar autenticação real não implica criar cobranças, reservas, usuários ou alterar o blog.
