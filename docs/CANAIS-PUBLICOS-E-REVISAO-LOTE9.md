# Sites, Instagram e contatos públicos — 10/12/2026

O usuário autorizou completar os canais públicos das empresas e esclareceu que cadastro no guia não cria integração com a PirIA. O contato e a integração comercial serão revistos empresa por empresa posteriormente.

## Resultado aplicado

Foram atualizadas **166 fichas**, sem criar ou excluir empresas:

| Campo | Campos preenchidos ou atualizados | Fichas publicadas com o campo após a atualização |
|---|---:|---:|
| Instagram | 134 | 296 |
| Site/canal web | 24 | 248 |
| Telefone | 40 | 1.109 |
| WhatsApp | 57 | 248 |

O total permanece em 1.570 registros no banco e 1.553 publicados no guia. Dois endereços de diretório foram substituídos pelo canal web específico informado na fonte; as referências anteriores continuam nas fontes. Os demais sites acrescentados estavam vazios. Os perfis administrados e vínculos existentes permaneceram intactos.

## Critérios da pesquisa

A varredura consultou 266 páginas a partir dos sites e fontes já cadastrados, com pesquisas complementares em páginas próprias, perfis públicos dos responsáveis e guias locais. Foram utilizados, entre outros, Portal Piri, Piri Serviços, Experimente Piri, Visite Pirenópolis, a listagem municipal de hospedagens e páginas dos operadores Villa das Cabanas, Piri Cabanas, AYVÚ e Choupanas da Lagoa.

Foram aproveitados perfis de Instagram, links e contatos expressamente publicados para o negócio ou seu operador. Publicações isoladas, reels, anúncios de outras empresas, perfis do portal e assinaturas de agência não foram usados como o Instagram do estabelecimento. Nos complexos com várias unidades, o canal público do operador pode atender cada unidade identificada, sem criar vínculo no sistema ou copiar dados privados do cliente.

Telefones e WhatsApp são campos independentes: um estabelecimento pode divulgar um telefone fixo e outro número para WhatsApp. Não foi presumido WhatsApp a partir de um número de telefone. Números móveis incompletos foram descartados; não foram completados por adivinhação. Preços, selos de parceria de terceiros, benefícios, disponibilidade e permissões de uso de fotos não foram importados.

Perfis divergentes entre fontes foram deixados para conferência. Links não localizados permanecem vazios; isso não significa que o estabelecimento não tenha Instagram ou site. A fila está em `data/pirenopolis/lote9-channel-review.json`, com identificadores públicos, presença dos canais e a próxima ação de revisão individual. Ela não é publicada como uma nova funcionalidade do site.

## Proteção e atualização

`planPublicChannels` aceita somente `website`, `instagram`, `phone`, `whatsapp` e fontes datadas. Preserva nome, categoria, descrição, fotos, situação de publicação, verificação e todos os campos comerciais. Contatos já preenchidos são preservados; a troca de um site de diretório exige autorização explícita no lote.

`scripts/enrich-piria-public-channels.mjs` oferece prévia e aplicação com `--apply`. Cada transação reconfirma a permissão administrativa e a impressão digital da ficha. Escreve apenas os canais aprovados, fontes e metadados de atualização, com auditoria e checkpoints. Uma alteração concorrente impede a escrita. O pós-processamento comparou todas as fichas e verificou a preservação dos campos fora desse escopo. Backups e relatórios operacionais ficam em `output/`, fora da entrega pública.

Não foram escritos dados de integração, reservas, conexão com fornecedores, credenciais, benefícios ou parceria. Nenhuma mensagem foi enviada aos estabelecimentos e não houve chamada a modelos pagos.

O build da base versionada aplica o mesmo preenchimento conservador depois da política de publicação. A exportação PHP usa apenas a projeção pública do banco. O guia mostra os links disponíveis nos cards e nas fichas; a esteira de parceiros da home mantém a seleção existente.
