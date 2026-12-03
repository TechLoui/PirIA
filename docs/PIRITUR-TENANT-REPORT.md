# Relatório operacional do cliente

`src/nagabot/tenant-report.js` exporta `async buildTenantReport(report)`, que recebe o retrato agregado do dashboard e devolve um `Buffer` de PDF real, com duas páginas A4. O serviço não faz consultas externas, não envia mensagens e não executa operações financeiras. A autorização do usuário e o isolamento do cliente devem ocorrer na rota antes de chamar a fábrica.

```js
import { buildTenantReport } from './tenant-report.js';

const buffer = await buildTenantReport(report);
res.set('Content-Type', 'application/pdf');
res.set('Cache-Control', 'private, no-store');
res.set('Content-Disposition', 'attachment; filename="piritur-relatorio.pdf"');
res.send(buffer);
```

## Contrato

- `tenant`: `id` e `name` (1 a 160 caracteres).
- `period`: `from` e `to` em `YYYY-MM-DD`; até 366 dias inclusive. O relatório utiliza o horário de Brasília.
- `metrics`: inteiros não negativos `leads`, `conversations`, `openRequests`, `confirmedExternalRequests`, `properties` e `manualInventory`.
- `leadStages`: inteiros não negativos `new`, `contacted`, `qualified`, `won` e `lost`.
- `series`: até 366 datas únicas do período com `date`, `leads`, `conversations`, `requests` e `aiRequests`. As somas devem ser inteiros seguros. A fábrica ordena as datas; séries extensas são agrupadas em até 14 faixas, identificadas no gráfico.
- `readiness`: situação agregada de `ai`, `whatsapp`, `booking` e `checkout`. Somente os estados conhecidos são usados. URLs, erros e razões livres não são impressos.
- `generatedAt`: instante ISO da geração.

Dados ausentes ou inválidos geram erro com `code: TENANT_REPORT_INVALID_DATA` e `status: 422`. A fábrica não modifica o objeto recebido e desconsidera dados pessoais, transcrições, credenciais e campos fora do contrato. Valores a partir de um milhão são abreviados nos indicadores.

## Conteúdo e limites

A primeira página apresenta a marca PiriTur, nome e período, seis indicadores e barras de contatos/solicitações. A segunda mostra a situação dos contatos, os canais e a origem dos números. As quantidades de acomodações refletem o cadastro atual; os demais indicadores utilizam o período escolhido. Confirmação externa registra o trabalho da equipe e não comprova pagamento ou reserva emitida no PMS. O documento explica a natureza manual do inventário e os limites do checkout.

Não há contatos individuais ou conteúdo de conversas no arquivo. O relatório usa apenas os dados agregados do estabelecimento autorizado; ele não fornece disponibilidade real por data.

## Assets e fontes

O PDFKit 0.21 e o Sharp geram o PDF em memória. A logo existente de PiriTur e os seis ícones existentes são lidos de `public/nagabot/assets/`; não há download em tempo de execução. Fontes Liberation Sans regular/negrito são incorporadas a partir de `public/nagabot/assets/report-fonts/`, junto da licença SIL OFL em `LICENSE_LIBERATION`. Esses arquivos precisam acompanhar a publicação do backend. Somente assets estáticos são mantidos em cache; relatórios de clientes não são armazenados em cache pela fábrica.

## Validação

```console
node --test test/piritur-tenant-report.test.js
node --check src/nagabot/tenant-report.js
```

Os sete testes cobrem PDF real com duas páginas, período vazio, campos privados ignorados sem alterar a saída, ordenação e isolamento entre empresas, nome longo e período anual com números extremos, entradas inválidas e preservação do objeto original. Não há chamadas a provedores.

O exemplar com dados fictícios foi renderizado com Poppler e ambas as páginas foram inspecionadas. A extração com pypdf confirmou duas páginas, rodapés presentes e acentuação correta, sem caracteres de substituição. Também foram renderizados e conferidos nome de 160 caracteres, números extremos e 366 dias. O arquivo demonstrativo local é `output/pdf/piritur-relatorio-cliente-exemplo.pdf`; ele não contém informações de clientes.
