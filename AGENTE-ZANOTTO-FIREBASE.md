# Persistência do Agente Zanotto no Firebase

Arquitetura do agente no projeto `grupo-zanotto`, Firestore `(default)` e namespace `agenteZanotto/main`. Firebase Auth valida a conta administrativa existente. Backend e migração foram conferidos em produção em 02/12/2026: 6 conversas legadas, 161 mensagens, 4 bookings e 138 IDs preservados; importação `applied`; 838 registros de autenticação WhatsApp transferidos e validados. Login, sessão e logout funcionaram pelo domínio final. Metadados do blog e regras permaneceram inalterados.

## Dados e espaços exclusivos

| Caminho relativo ao namespace | Conteúdo |
| --- | --- |
| `config/settings` | Configurações de atendimento e IA |
| `config/state` | Versão e IDs de deduplicação |
| `properties/{id}` | Cadastro e conhecimento por propriedade |
| `leads/{id}` | Contatos, etapas, etiquetas e anotações |
| `conversations/{id}` | Contexto e metadados do atendimento |
| `conversations/{id}/messages/{id}` | Mensagens com IDs preservados |
| `bookings/{id}` | Cotação, hóspede, pagamento e integração PMS |
| `private/*` | Configurações privadas e controle do escritor |
| `imports/{hash}` | Arquivo legado criptografado e confirmação da importação |
| `whatsappSessions/{session}` | Manifesto criptografado da sessão WhatsApp |
| `whatsappSessions/{session}/auth/{id}` | Credenciais e chaves WhatsApp criptografadas |
| `authSessionRevocations/{hash}` | Hash do cookie encerrado e datas de revogação/expiração |

Dados de negócio e autenticação WhatsApp são criptografados com AES-256-GCM, autenticados pelo caminho do registro. IDs lógicos são preservados; mensagens separadas evitam um documento crescente. Manifesto, lease e metadados de controle não contêm senhas ou tokens. A revogação administrativa guarda somente SHA-256 do cookie e datas, nunca o cookie completo.

Preserve `AGENTE_STORE_ENCRYPTION_KEY`: perder ou trocar essa chave sem migrar os registros impede a recuperação dos dados. Credenciais de integração definidas no ambiente não são copiadas para os documentos privados. Chaves opcionalmente cadastradas pelo painel podem ser persistidas criptografadas, sem devolução nas respostas.

## Runtime sem banco JSON

`createRuntimeStore()` usa Firestore por padrão e desativa journal local. Produção recusa `AGENTE_STORE=json`; falha do Firebase não ativa um banco em arquivos. Não são criados `state.json`, backup JSON, token administrativo de produção ou journal de dados pelo runtime Firestore.

O processo mantém um cache em memória e confirma alterações no Firestore. Rotas aguardam `flush()` antes de responder sucesso; intenção de cobrança, reserva PMS e notificações deve estar persistida antes do efeito externo, com o resultado confirmado depois. Falha de gravação bloqueia o fluxo, sem retornar sucesso ou executar o próximo efeito. A recuperação parte do último estado confirmado no banco.

O adapter preserva um escritor por lease e verifica revisão/posse na transação. Usar uma réplica; não iniciar outra instância com o mesmo namespace ou sessão WhatsApp. Os limites de segurança são até 380 mutações e 8 MB por commit e 900 KB por documento; um lote maior falha sem escrita parcial.

JSON continua disponível apenas para compatibilidade de testes/legado offline explicitamente isolados. Isso não é a configuração de produção nem um fallback. O volume do Railway serve somente ao cache opcional de fotos e não é a fonte dos dados do aplicativo.

## Importação do legado

A auditoria local identificou **6 conversas, 161 mensagens, 4 bookings e 138 IDs de deduplicação** em um `state.json` legado. Na leitura anterior à transferência, o Firestore já tinha as duas propriedades e suas configurações, mas não esses históricos. Os campos originais são `version`, `settings`, `conversations`, `bookings` e `messageIds`; não havia campo separado de webhooks.

`scripts/import-legacy-agent.mjs` prepara um arquivo autenticado e criptografado, identificado pelo hash do conteúdo, em `agenteZanotto/main/imports/{hash}`. A aplicação no startup insere registros ausentes e confirma a importação na mesma transação do estado e do manifesto. Repetir o mesmo arquivo não duplica registros. Propriedades e configurações já existentes no cloud prevalecem; IDs de mensagens, deduplicação, modos demo/live, pagamentos e snapshots históricos são preservados.

O arquivo bruto criptografado é mantido para rastreabilidade. A normalização pode inferir a propriedade Elizabeth para o legado e preencher snapshots que antes não existiam; isso não autoriza substituir snapshots históricos existentes ou dados personalizados. Importar histórico não cria cobrança, confirma pagamento, envia WhatsApp nem cria reserva real no Artax. Bookings de laboratório continuam identificados por sua origem.

Verificar o estado de confirmação da importação, as contagens e a reabertura do serviço antes de declarar a transferência concluída. Não apagar arquivos de origem por inferência ou usar um JSON antigo para substituir o banco atual.

## Sessão WhatsApp

O adapter `whatsapp-firestore-auth.js` substitui a persistência por arquivos do Baileys por registros criptografados em `whatsappSessions`. Pode importar a sessão legada quando a sessão remota ainda não existe, preservando a origem para conferência. A sessão remota existente tem precedência; não mesclar cegamente arquivos de contas distintas.

Atualizações de credenciais e chaves são aguardadas no Firestore. Uma falha de persistência bloqueia os envios; não continua silenciosamente usando arquivos locais. Reinícios carregam a sessão remota, sem exigir QR por depender de um diretório JSON. Desconectar continua sendo uma ação separada de pausar respostas. Confirmar a migração da sessão legada antes de descartá-la.

## Login e permissões

Configure `AGENTE_AUTH_PROVIDER=firebase`, `AGENTE_ADMIN_EMAIL`, `AGENTE_ADMIN_UID` e `AGENTE_FIREBASE_WEB_API_KEY` no servidor. E-mail/senha são verificados pelo Firebase Auth; o backend valida projeto, identidade e autenticação recente antes de emitir um session cookie de oito horas, HttpOnly/Secure/SameSite=Strict. A sessão permanece válida após reiniciar o Node. Logout aguarda a revogação por hash no namespace do agente, sem revogar sessões da conta em outros aplicativos.

A conta de serviço tem papel Auth personalizado com somente `firebaseauth.users.get` e `firebaseauth.users.createSession`. Não cria/exclui usuários, altera senhas/claims ou regras. A web API key Firebase não é a chave privada Admin. Senha, ID token e refresh token não são persistidos pelo agente. Detalhes em [AGENTE-ZANOTTO-AUTH.md](AGENTE-ZANOTTO-AUTH.md).

No servidor: `AGENTE_STORE=firestore`, `AGENTE_FIREBASE_PROJECT_ID=grupo-zanotto`, `AGENTE_FIREBASE_SERVICE_ACCOUNT_B64` e `AGENTE_STORE_ENCRYPTION_KEY`. A credencial Admin também pode vir do mecanismo de credencial já configurado no servidor; nunca acompanhá-la no pacote público.

A permissão Firestore IAM abrange o banco compartilhado `(default)`, inclusive documentos do blog: não há barreira IAM por coleção. O adapter restringe seus caminhos ao namespace do agente; regras de clientes não limitam o SDK Admin. A atualização não substitui regras, modifica o blog ou acessa seu Storage.

## Verificação antes da publicação

Validar falha de persistência antes de efeito financeiro, posse/revisão do escritor, importação idempotente, contagens e pagamentos históricos, sessão WhatsApp após reinício, login Firebase, logout persistente e reabertura com cookie válido. Um teste real de login local retornou HTTP 200 e validou sessão/saída; isso não confirma a publicação no domínio final nem substitui testes de pagamentos/PMS.
