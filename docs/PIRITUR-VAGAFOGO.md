# Vagafogo: experiências e checkout

A conta existente do Santuário Vagafogo foi aproveitada, sem criar usuário duplicado nem trocar sua senha. O acesso foi validado pelo provedor de identidade. As credenciais ficam somente na entrega privada do usuário, fora do repositório.

## Fluxo público

- O modal de estabelecimento ganhou galeria com miniaturas, resumo, categorias, endereço, canais e fontes recolhíveis.
- Na Vagafogo, o catálogo oficial apresenta brunch, trilha e combo com os preços por categoria de participante. A consulta exige data, quantidades e idades nas categorias obrigatórias.
- A agenda oficial valida a composição completa, inclusive participantes não pagantes. Totais são calculados em centavos com os preços atuais de cada categoria, sem confiar em valores enviados pelo navegador ou pelo modelo.
- O checkout oficial recebe experiência, data, horário e participantes pelas opções de preenchimento já suportadas. O checkout confere novamente as condições e recolhe os dados do visitante antes do pagamento.
- A PirIA geral possui a ferramenta somente leitura `consultar_experiencia`, limitada às empresas e ofertas realmente conectadas. A resposta possui uma cotação estruturada e uma ação para o checkout. O WhatsApp da PirIA utiliza o mesmo resultado quando esse canal estiver habilitado.

## Painel

Checkout e Integrações exibem o conector oficial, catálogo consultado e o link de reserva. O administrador geral pode ativar e desativar a conexão. O acesso exige autenticação e vínculo com a própria empresa. O perfil publicado contém o endereço oficial de reserva e orientações de atendimento atualizadas.

O conector exige parceiro ativo, empresa ativa, perfil publicado, versão correspondente ao catálogo canônico e domínio oficial. Suspensão ou revogação impede novas consultas.

## Limites explícitos

Esta conexão não cria cobranças nem reservas dentro do banco do PiriTur, não sincroniza transações ou comprovantes de pagamento no painel e não configura comissionamento. Pagamentos, confirmação e gestão das vendas permanecem no sistema da Vagafogo. Nenhuma reserva ou cobrança foi criada nos testes. O bot exclusivo da empresa e o WhatsApp dependem da configuração própria de cada canal; a ferramenta nova está na PirIA geral.

## Validação

Testes de integração cobrem preço por categoria, combo com campo genérico zero, bebês de idade zero, lotação, ausência de vagas, idades obrigatórias, domínio fixo, revogação, isolamento entre empresas, autenticação e a chamada da ferramenta pela PirIA. Testes PHP cobrem a projeção pública, o objeto vazio de idades e a reconstrução do link oficial. A consulta real ao catálogo e à agenda foi validada sem criar pagamentos.

Publicar os arquivos PHP e assets de forma incremental: preservar a configuração privada e o catálogo local já existente. Não substituir `directory.json` por uma versão antiga durante esta entrega.
