# Entrega Hostinger e backend — 11/12/2026

## Arquivos e publicação

Pasta pronta: `C:/Users/Lenovo/Documents/ChatGPT/PiriIA/output/hostinger-20261211-r2/public_html`.

ZIP: `PiriTur-Hostinger.zip`, com 209 arquivos, 9.562.389 bytes, conteúdo diretamente na raiz. SHA-256: `845527de9b705d1f1c224969490c8c6b87fc2aec73311c81b5c1c22e0c543346`.

O backend foi publicado com sucesso no Railway: commit `dc90e5df63f9837c0bf3d0097ce5a27896b1d2b5`, implantação `a05cad42-a6f0-4d73-be3a-5e28c6ffb63f`. A interface nova ainda não foi enviada à Hostinger, conforme comparação dos arquivos publicados. O usuário solicitou a pasta para esse upload.

Enviar o conteúdo de `public_html` à raiz do domínio, incluindo `.htaccess` e `.piritur`. A configuração privada da ponte está pronta e protegida. Se usar o ZIP, extraí-lo diretamente na raiz e removê-lo após a extração. Não enviar a pasta de relatórios.

## Testes antes da atualização

| Verificação | Resultado |
| --- | --- |
| Testes Node | 1.174 aprovados |
| Testes de interface executados separadamente | 62 aprovados |
| Suítes PHP | 10 aprovadas |
| Sintaxe PHP | 24 arquivos aprovados |
| Sintaxe JavaScript da entrega | 34 arquivos aprovados |
| Arquivos e ZIP | 209 arquivos conferidos por hash |
| Referências estáticas | 128, sem arquivos faltantes |
| Credenciais do backend em arquivos do navegador | Nenhuma encontrada |

Foram corrigidos o retorno da galeria após falha de uma imagem, a exibição do crédito e da fonte da foto, a leitura desnecessária de políticas WhatsApp em empresas sem o módulo e o favicon inexistente na rota legada de reserva. A cópia local do diretório conserva os 5.000 cadastros e inclui a Vila Rica atualizada com as 12 fotos.

## Teste real de QR Code

A API publicada da Vila Rica gerou um QR real PNG de 320 × 320 (5.701 bytes), com HTTP 200. Não havia aparelho vinculado à geração atual da sessão. O teste ocorreu antes da publicação das regras Business, usando a implementação de conexão já existente. O QR não foi escaneado e foi encerrado ao final: HTTP 200 na desconexão, estado desconectado, QR limpo, intenção de conexão falsa e reserva da conexão liberada.

Nenhuma mensagem foi enviada, nenhum celular foi pareado e não foram criados usuário, reserva, cobrança ou pagamento. O responsável deve gerar um QR novo na interface atualizada e lê-lo pelo WhatsApp Business. A confirmação Business é declarada pelo responsável, não uma certificação automática da Meta.

## Verificação após a publicação

Home, guia, PirIA, painel e saúde do backend responderam 200. A configuração privada e o módulo PHP privado responderam 403.

As sete rotas administrativas verificadas responderam 200. Há 17 registros de clientes e 19 usuários. Nas empresas Vila Rica, Serra do Juá e Vagafogo, perfil, configurações, WhatsApp, dashboard, métricas, conexão externa e PDF responderam 200. Os três PDFs são válidos. Os três perfis estão publicados com briefing e 12 fotos.

As contas próprias da Vila Rica e da Vagafogo receberam 200 no seu painel e 403 na administração geral e no painel de outra empresa. A tentativa de conectar a Vila Rica sem confirmar Business recebeu 422 e não iniciou sessão. A prévia da IA retornou o link correto da foto da Vila Luna Master e café até 11h; o chat público retornou as informações atuais e a ficha com 12 fotos.

## Dependências que permanecem

- Enviar a pasta nova à Hostinger: a interface antiga não envia a confirmação Business exigida pelo backend atualizado.
- O responsável de cada empresa precisa confirmar o Business e escanear o QR. As 17 sessões estavam sem conexão ativa antes da atualização; nenhuma conexão em uso foi interrompida.
- Vila Rica consulta valores e disponibilidade no Artax e finaliza a reserva no motor oficial; não possui checkout interno habilitado.
- Vagafogo consulta catálogo/agenda e usa seu checkout oficial externo. O teste desta entrega não executou compra real.
- Serra do Juá continua sem administrador de cliente ativo, com a IA individual desabilitada e sem inventário comercial habilitado no workspace. A continuação pública de planejamento existente foi preservada.
- O financeiro de mensalidades permanece em `sandbox`; a auditoria de leitura não comprova emissão/baixa bancária em produção.

Evidências sanitizadas em `relatorios`: testes, auditoria HTTP de produção, QR, implantação e validação do pacote. Essas pendências não foram apresentadas como operações comerciais concluídas.
