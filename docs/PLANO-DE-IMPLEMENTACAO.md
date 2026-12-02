# Etapas de implementação do Nagabot

## 1. Fundação e gestão — criada nesta entrega

Painel com login, demonstração local, clientes, usuários/papéis, concessão de módulos/provedores, cofre de credenciais, diagnóstico e impedimento de vendas sem teste e homologação. Firebase/Auth próprios previstos, sem tocar na infraestrutura Zanotto. Isolamento entre empresas e autorização de operações cobertos por testes.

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

- Repositório privado próprio criado pelo usuário e configurado: [TechLoui/Nagabot](https://github.com/TechLoui/Nagabot), branch `main`. Infraestrutura de publicação ainda precisa ser definida.
- Provisionar Firebase/Auth, chave mestra, Railway e domínio próprios. Não copiar segredos, IAM, regras ou dados Zanotto.
- Node persistente para WhatsApp/webhooks. Frontend separado pode usar gateway próprio; o pacote Hostinger herdado aponta para Zanotto e não deve ser publicado como Nagabot.
- Backups, retenção, auditoria, logs redigidos, alertas e controle de consumo por cliente.
- Antes de escalar, coordenação distribuída e versão/CAS para concessões, credenciais, testes e confirmação financeira.
- Aceite: empresas A/B isoladas; atendimento-only sem APIs de hospedagem/venda; conectores homologados; webhooks duplicados/fora de ordem; reconexão WhatsApp; revogação de módulos/chave expirada; pagamento recebido com falha PMS; retorno seguro após reinício.

## Informações ainda necessárias

Documentação iPag prometida; acesso técnico de Tô de Férias/Hsystem; contratação e credenciais PMS; projeto Firebase próprio e UID do admin geral; domínio/infraestrutura Nagabot. Essas definições não impedem revisar a fundação local, mas impedem declarar atendimento e vendas prontos para produção.
