# Central administrativa Piritur

Entrega de 03/12/2026. O Piritur é a plataforma e a PirIA é sua assistente. A central reutiliza a autenticação Firebase e a sessão HttpOnly existentes; nenhuma conta ou senha foi recriada.

- **Dashboard:** clientes ativos, recebimentos observados, valores em aberto/vencidos, publicações do catálogo e consumo diário da PirIA. Seleção de cliente e período de até 366 dias. Consulta interna, sem chamar iPag, PMS ou DeepSeek.
- **Clientes:** cadastro guiado de empresa, módulos e conectores permitidos; perfil, suspensão e permissões existentes preservados. Uma empresa cadastrada ainda não representa assinatura criada no iPag.
- **PirIA:** revisão e publicação do catálogo de estabelecimentos e atrações. O chat público consulta apenas conteúdo publicado.
- **Financeiro:** plano mensal, vínculo de assinatura iPag já existente e sincronização manual. O histórico das faturas observadas persiste no Firestore; atualizar o vínculo não apaga o histórico anterior.
- **Relatórios:** mesmos filtros, gráficos, comparação financeira por cliente, CSV e impressão formatada. Use **Imprimir relatório → Salvar como PDF** no navegador. Não há um gerador de PDF no servidor nesta entrega.
- **Acessos e Integrações:** gestão existente de usuários e configurações por empresa; as autorizações são verificadas no servidor.

## O que os números representam

Valores da API são centavos inteiros BRL. Uma mensalidade cadastrada, um status genérico ou uma fatura sandbox não contam como recebimento. O recebido usa fatura validada e data real de pagamento; registros duplicados, divergentes ou estornados não aumentam o total. O aberto usa a data de vencimento e a situação atual das faturas observadas. Cadastros/publicações são o retrato atual, não uma reconstituição histórica.

A cobertura financeira é **parcial**: começou a ser capturada nas sincronizações desta versão. Não há importação de todos os lançamentos anteriores ou conciliação automática por webhook. Os totais da PirIA vêm do contador diário UTC de solicitações reservadas, incluindo tentativas que falhem; não medem conversas concluídas. O chat público ainda não tem atribuição por cliente. O filtro individual mostra a indisponibilidade dessa atribuição, sem inventar consumo.

## iPag

As credenciais existentes ficam no servidor, em ambiente **sandbox**. A implementação faz consulta autenticada da assinatura vinculada; esta entrega não cria cobranças, assinaturas, recebedores, contas ou splits. Os recursos white label/Master, onboarding/KYC e marketplace dependem de habilitação comercial e homologação. Ver [contrato e fontes oficiais](INTEGRACOES-IPAG.md).

## Chat público e página PHP

A página PHP em `/piria/` tem um balão com conversa DeepSeek, histórico temporário apenas na aba e links oficiais das fontes. O proxy PHP não recebe a chave do modelo. Limites: 100 solicitações/dia UTC persistidas no Firestore, 8 requisições/minuto por IP e 2 consultas simultâneas; sem repetição automática. Uma resposta real em inglês sobre a Reserva do Abade foi validada pela página local conectada ao Railway.

O frontend PHP é entregue separadamente para Hostinger. Publicar o backend não atualiza os arquivos hospedados em `piritur.com.br`.

## Validação

- 150 testes Node aprovados, incluindo autorização, isolamento de clientes, persistência, iPag, dashboard e chat; transportes financeiros simulados.
- 9 grupos de testes PHP aprovados sem requisições externas.
- Interface local: cadastro temporário de cliente em três etapas, seleção individual, exportação CSV, navegação desktop e telas móveis de 390×844 e 320×568, sem transbordamento horizontal.
- O cliente de QA existiu apenas no repositório em memória local e foi removido ao reiniciar o processo. Não foi cadastrado em produção.
- Nenhuma cobrança, conta financeira, reserva, mensagem WhatsApp ou alteração de status de quarto foi criada por estes testes.

Em produção o painel requer o administrador geral já cadastrado. A demonstração sem senha só existe quando explicitamente habilitada em localhost; não fica disponível no Railway.

## Publicação verificada

PR [#4](https://github.com/TechLoui/PirIA/pull/4) integrado à main no commit `d688fc1c53f18c4b7836ea5db66ccd1a38507a76`. Deployment Railway `79ce2f80-18fe-449d-bb3e-17dea3e8c764` confirmado como **SUCCESS** em 03/12/2026. A página pública e seus novos assets responderam; a sessão anônima informou `demo:false`; o dashboard privado retornou 401 sem login. O status do chat continuou disponível com limite de 100 solicitações/dia. Não foi criado acesso temporário de produção para testar o dashboard autenticado; os fluxos autenticados foram conferidos na demonstração local e nos testes automatizados.

Entrega PHP separada: `output/PiriTour-PirIA-Hostinger-v14.zip`, 49 entradas verificadas, 3.322.196 bytes. SHA-256: `3e19063f2760cd0a10fd7d61a9acd804302cb752f3d9283eb79cbf0595ac4945`. O pacote mantém somente a pasta `piria/`, para extrair na raiz pública da Hostinger. O upload não foi executado nesta revisão.
