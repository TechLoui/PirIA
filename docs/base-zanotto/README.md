# Agente Zanotto

Plataforma de atendimento e reservas do Grupo Zanotto Hotelaria, com WhatsApp por QR Code, DeepSeek, propriedades, leads, atendimentos, relatórios e laboratório de IA.

## Desenvolvimento

Use Node.js 24 ou superior.

```sh
npm ci
cp .env.agente.example .env.agente.local
npm start
```

Abra `http://localhost:8091/agente/`. Configure Firebase Admin, a chave de criptografia e o acesso Firebase Auth no ambiente privado: `AGENTE_ADMIN_EMAIL`, `AGENTE_ADMIN_UID` e `AGENTE_FIREBASE_WEB_API_KEY`. Use a conta administrativa existente do projeto `grupo-zanotto`; não coloque senha, tokens ou credenciais no código. Detalhes em [AGENTE-ZANOTTO-AUTH.md](AGENTE-ZANOTTO-AUTH.md).

```sh
npm test
```

Os testes usam pagamentos, WhatsApp e serviços externos simulados. Nenhuma cobrança ou reserva real é criada pela suíte.

## Produção

O Dockerfile inicia o agente na porta 8091. No Railway, configure `PORT=8091` junto de `AGENTE_PORT=8091`, pois o healthcheck utiliza `PORT`. Use uma réplica. Um volume em `/data`, com `AGENTE_DATA_DIR=/data/agente`, pode guardar o cache opcional das fotos; os dados do aplicativo e a autenticação WhatsApp não dependem de arquivos JSON nesse volume. O healthcheck é `/api/health`.

URL: https://agent.grupozanottohotelaria.com.br

O runtime usa Firestore por padrão: projeto `grupo-zanotto`, banco `(default)`, namespace `agenteZanotto/main`. Dados de negócio e autenticação WhatsApp são criptografados com AES-256-GCM. Em produção não há fallback para JSON nem journal local de dados. Coleções, arquivos, regras e usuários do blog são preservados.

Configure `AGENTE_STORE=firestore`, `AGENTE_FIREBASE_PROJECT_ID=grupo-zanotto`, `AGENTE_FIREBASE_SERVICE_ACCOUNT_B64` e `AGENTE_STORE_ENCRYPTION_KEY` no servidor. Preserve a chave original para recuperar os registros. A compatibilidade JSON existe somente para testes/legado offline explicitamente isolados e é recusada em produção. Não execute um segundo escritor contra os dados de produção. A importação legada usa arquivo criptografado em `imports/{hash}`, com aplicação e confirmação atômicas no startup; veja [AGENTE-ZANOTTO-FIREBASE.md](AGENTE-ZANOTTO-FIREBASE.md).

Os arquivos privados e credenciais ficam fora do repositório. Configure as integrações nas variáveis do Railway ou pelos campos administrativos específicos. O painel não devolve os valores das chaves Artax cadastradas.

O navegador usa um session cookie Firebase HttpOnly, Secure e SameSite=Strict em produção HTTPS, válido por oito horas e preservado em reinícios do Node. O logout persiste somente o hash de revogação no namespace do agente, sem revogar sessões de outros aplicativos. O agente usa a conta Firebase permitida por e-mail/UID e não cria usuários, altera senhas ou muda o blog.

Casa Elizabeth e Casa Jardim Piri possuem configurações separadas. O briefing, as fotos e a cotação pertencem à propriedade selecionada. Cotação real usa somente a API privada Artax da casa; sem chave não há fallback público nem pagamento. Pix Itaú e cartão e.Rede usam o checkout próprio do agente. Após confirmação bancária, a integração envia a reserva ao Artax; esse POST ainda precisa de homologação real.

O agente pesquisa todas as propriedades habilitadas, responde dúvidas, envia fotos e links e compara cotações antes de uma preferência de reserva. O checkout só segue para a casa escolhida, com preço e condições reconfirmados. O laboratório começa na recepção do grupo. Capas e fotos da conversa usam cache e versões otimizadas pelo servidor, mantendo os originais no cadastro.

Veja [AGENTE-ZANOTTO.md](AGENTE-ZANOTTO.md) para operação e configuração.

A entrega para publicação está descrita em [HOSTINGER.md](HOSTINGER.md). O frontend e o gateway PHP são enviados à pasta já existente do subdomínio na Hostinger; o gateway encaminha a API ao Node no Railway. Não exige alteração de DNS. Somente o pacote público vai para a hospedagem; código Node, dados e credenciais ficam fora dela. A publicação desta atualização ainda depende de verificação final.
