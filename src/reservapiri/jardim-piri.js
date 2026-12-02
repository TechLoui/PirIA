const officialSite = 'https://casa-jardim-piri.lovable.app';

/** Photos/labels from the property's official site; checked 02/12/2026, 1800 × 1200 WebP. */
const photos = [
  ['lazer-varanda-piscina-BI5uswHp.webp', 'Área de lazer com piscina, hidromassagem e varanda de redes'],
  ['piscina-deck-B89kWhbS.webp', 'Piscina com deck'],
  ['hidro-piscina-BDir_DcF.webp', 'Piscina e hidromassagem'],
  ['hidro-telhado-CehKf3ed.webp', 'Hidro e piscina ao sol'],
  ['deck-redes-Bp1rY-MM.webp', 'Deck com redes'],
  ['piscina-oval-PcLVJiX3.webp', 'Vista da piscina'],
  ['hidro-BrMR6t4_.webp', 'Hidromassagem'],
  ['varanda-piscina-HB_IkPDD.webp', 'Varanda para a piscina'],
  ['fachada-zlYZS2SD.webp', 'Fachada da casa'],
  ['varanda-redes-PLoumnoN.webp', 'Varanda com redes'],
  ['gourmet-vista-A6ToHB-d.webp', 'Área gourmet com vista'],
  ['hidro-jardim-SPUr9Xzm.webp', 'Hidromassagem cercada por plantas'],
  ['rede-gourmet-BEPOGpfM.webp', 'Rede na área gourmet'],
  // Room labels follow the rendered official site, rather than inferred filenames.
  ['quarto2-3X7bOit0.webp', 'Suíte da Casa Jardim Piri'],
  ['suite-BPgUdtJM.webp', 'Quarto 2 da Casa Jardim Piri'],
  ['quarto3-6H2nmsaD.webp', 'Quarto 3 da Casa Jardim Piri'],
  ['redes-deck-Dq2_tEK7.webp', 'Redes diante da piscina e do deck'],
  ['gourmet-rustico-DVTNiEoe.webp', 'Área gourmet rústica'],
  ['forno-lenha-DzUWfETl.webp', 'Forno e churrasqueira'],
  ['jantar-externo-vgfXKAbI.webp', 'Área de jantar com azulejos'],
  ['cozinha-gourmet-BXjt65pu.webp', 'Cozinha equipada'],
  ['cozinha-Lxt7IA8x.webp', 'Cozinha integrada'],
  ['sala-estar-DH9_ltHn.webp', 'Sala de estar'],
  ['sala-tv-8FjBWbRX.webp', 'Sala de TV'],
  ['jogos-KZwBTTIG.webp', 'Sala de jogos'],
  ['banheiro-DhAEr3aC.webp', 'Banheiro']
].map(([file, caption]) => ({ url: `${officialSite}/assets/${file}`, caption: `Casa Jardim Piri · ${caption}` }));

export const jardimPiriBriefVersion = '2026-12-02.2';

/** Facts from this property's official site and its own public Artax policies, checked 02/12/2026. */
export const jardimPiriProperty = {
  id: 'casa-jardim-piri', slug: 'casa-jardim-piri', name: 'Casa Jardim Piri', enabled: true, capacity: 9,
  description: 'Casa inteira em Pirenópolis para até 9 hóspedes: 3 quartos, sendo 1 suíte, cada um com cama de casal, cama de solteiro, ar-condicionado e TV Smart. Piscina e hidro com aquecimento solar, cozinha e área gourmet completas.',
  city: 'Pirenópolis · Goiás', address: 'Rua Campos Verdes, qd 07, lt 9, Jardim Brasília, Pirenópolis/GO, CEP 72986-485',
  websiteUrl: officialSite, instagramUrl: '',
  priceSource: 'artax', nightlyCents: null, pendingInformation: false,
  photos,
  brief: [
    'IDENTIDADE E ACOMODAÇÕES. A Casa Jardim Piri é uma casa de temporada inteira e privativa do Grupo Zanotto Hotelaria em Pirenópolis, para até 9 hóspedes. São 3 quartos: a suíte tem 1 cama de casal, 1 cama de solteiro, banheiro privativo, ar-condicionado e TV Smart; o quarto 2 e o quarto 3 têm, cada um, 1 cama de casal, 1 cama de solteiro, ar-condicionado e TV Smart. São 3 camas de casal e 3 de solteiro no total. O número total de banheiros não está confirmado. Reservar a casa inteira, sem vender quartos separados. A Casa Elizabeth é outra propriedade e tem 3 suítes; não misturar fotos, regras, tarifas nem credenciais.',
    'LOCALIZAÇÃO E CHEGADA. Rua Campos Verdes, quadra 07, nº/lote 9, Park Jardim Brasília (também indicado como Jardim Brasília), Pirenópolis/GO, CEP 72986-485. O site informa cerca de 4 minutos de carro do Centro Histórico e 6 minutos da Rua do Lazer; são referências aproximadas, não tempos para caminhar. A casa fica em bairro residencial. Não há recepção no imóvel. Retirada e devolução das chaves presenciais na Recepção Central da Pousada Casa Zanotto, Rua do Carmo, 16, Centro Histórico. Atendimento diário das 7h à 1h da madrugada, presencialmente ou pelo WhatsApp (64) 98439-8408; e-mail reservas@grupozanottohotelaria.com.br. Entrada a partir das 14h e saída até 12h. Antecipação ou saída tardia dependem de disponibilidade e podem ter custo; chegada fora do horário da central precisa de orientação da equipe.',
    'ESTRUTURA E LAZER. Piscina e hidromassagem privativas dos hóspedes registrados, com aquecimento solar; não prometer temperatura exata nem aquecimento independente do sol. Deck de madeira, espreguiçadeiras, jardim, varandas, redes e pufs. Cozinha completa e equipada, churrasqueira, forno de pizza e fogão a lenha na área gourmet. Há sala de estar, sala de TV, sala de jogos e Wi-Fi. Não prometer velocidade da internet ou lista específica de jogos/utensílios sem conferir. O site informa câmeras de segurança externas. Estacionamento gratuito interno para 1 camionete ou 2 carros, exclusivo de hóspedes; a política não atribui à administração responsabilidade por danos, furtos ou objetos nos veículos.',
    'CAFÉ E EXTRAS. Café da manhã não incluso na diária. Opcional na Pousada Casa Zanotto, das 7h30 às 10h30: R$ 39,90 por adulto para hóspedes do grupo; até 2 anos grátis; de 3 a 5 anos R$ 30,00. A faixa de 6 a 17 anos não está explicitada: confirmar com a central, sem inventar faixa ou incluir café no checkout da hospedagem. O site oferece solicitação de decoração romântica/de aniversário e massagem; preços, agenda e disponibilidade precisam ser confirmados pela equipe. Não adicionar esses serviços automaticamente.',
    'PETS, OCUPAÇÃO E VISITAS. Aceita até 2 pets de pequeno porte, supervisionados: não deixá-los sozinhos na casa nem permitir em camas, toalhas e enxoval. Danos são responsabilidade do hóspede. Não foram publicados taxa ou limite em quilos; conferir porte, condições e eventual custo com a equipe antes de fechar. Respeitar o número de hóspedes registrado. A política diz que crianças de até 2 anos sem ocupar cama não entram no limite, mas devem ser informadas: se a composição ultrapassar o limite aceito na cotação, encaminhar à equipe, sem contornar a validação. Visitantes precisam de autorização prévia da administração por WhatsApp e devem sair antes das 22h; não autorizar automaticamente.',
    'CONVIVÊNCIA E SEGURANÇA. Silêncio das 22h às 9h e respeito à vizinhança durante toda a estadia. Festas, eventos, celebrações com pessoas além dos hóspedes registrados e som alto são proibidos; descumprimento pode encerrar a estadia sem reembolso. Piscina e hidro não podem ser usadas no horário de silêncio, a partir das 22h; crianças sempre com adulto. É proibido fumar dentro da casa/quartos, inclusive cigarros eletrônicos; somente áreas externas abertas. Infração pode gerar taxa de higienização, sem valor informado. Danos a instalações, móveis, enxoval e equipamentos podem gerar cobrança de reparo ou reposição.',
    'CANCELAMENTO E ALTERAÇÕES. Na cotação/checkout, apresentar as condições específicas retornadas pela API Artax para a tarifa escolhida, sem substituí-las pela política geral. Referência pública para reservas diretas: com 14 dias ou mais de antecedência, reembolso integral; de 13 a 7 dias, cobrança de 1 diária; com menos de 7 dias ou não comparecimento, 100%. Saúde comprovada por atestado: voucher para uso em até 180 dias da entrada original. Reembolso em até 2 dias úteis após solicitação. Alteração deve ser pedida ao menos 3 dias antes da entrada, uma vez por reserva, sujeita a disponibilidade; nova estadia em até 6 meses do pedido e eventual diferença tarifária. Reservas de Airbnb, Booking, Decolar, Expedia e outros canais seguem as condições contratadas no canal. Cancelamentos, remarcações, atestados e exceções vão para a central; não garantir aprovação nem efetuar alterações sozinho.',
    'ATENDIMENTO E LIMITES. Responder brevemente, com gentileza e naturalidade, apenas ao assunto perguntado; não despejar o briefing. Selecionar fotos oficiais correspondentes à dúvida. Preço, disponibilidade, estadia mínima, condições tarifárias e confirmação vêm das ferramentas próprias da Jardim Piri. Não fixar diárias, reutilizar valores da Elizabeth ou oferecer desconto Pix por menção em depoimento do site. Confirmar pagamento/reserva somente conforme o estado real das ferramentas. Encaminhar à equipe pets, visitas, chegada fora do horário, antecipação/prorrogação, extras, descontos, cancelamentos, alterações e exceção de ocupação. Não estão confirmados total de banheiros, acessibilidade, berço/cama extra, roupa de cama/banho e trocas, limpeza, inventário de eletrodomésticos/utensílios, profundidade/temperatura da piscina ou velocidade do Wi-Fi; consultar a equipe quando necessário.'
  ].join('\n\n'),
  policies: {
    checkIn: 'A partir das 14h. Chaves na Recepção Central da Pousada Casa Zanotto, Rua do Carmo, 16, Centro Histórico. Antecipação depende de disponibilidade e pode ter custo.',
    checkOut: 'Até 12h. Devolução das chaves na Recepção Central. Saída tardia depende de disponibilidade e pode ter custo.',
    reception: 'Sem recepção no imóvel. Central na Pousada Casa Zanotto, diariamente das 7h à 1h; WhatsApp (64) 98439-8408; reservas@grupozanottohotelaria.com.br.',
    breakfast: 'Não incluso. Opcional na Pousada Casa Zanotto, 7h30–10h30: R$ 39,90/adulto; até 2 anos grátis; 3–5 anos R$ 30,00. Consultar faixa de 6–17 anos, disponibilidade e alterações de valor.',
    pets: 'Até 2 animais de pequeno porte, supervisionados. Não deixar sozinhos nem permitir em camas, toalhas e enxoval. Hóspede responde por danos. Consultar condições e eventual custo antes de fechar.',
    parking: 'Gratuito e interno: 1 camionete ou 2 carros, exclusivo dos hóspedes. Administração não se responsabiliza por danos, furtos ou objetos nos veículos.',
    occupancy: 'Até 9 hóspedes, respeitando a composição registrada. Crianças até 2 anos sem ocupar cama devem ser informadas; exceção ao limite da cotação exige conferência humana.',
    visitors: 'Somente com autorização prévia da administração por WhatsApp; visitantes autorizados devem respeitar as regras e sair antes das 22h.',
    smoking: 'Proibido fumar em quartos e áreas internas, inclusive eletrônicos. Somente áreas externas abertas; infração pode gerar taxa de higienização, sem valor público informado.',
    cancellation: 'Usar condições da tarifa retornadas pela API na cotação/checkout. Referência geral direta: 14 dias ou mais antes da entrada, reembolso integral; 13–7 dias, 1 diária; menos de 7 dias ou não comparecimento, 100%. Saúde com atestado: voucher em até 180 dias da entrada original; reembolso em até 2 dias úteis após solicitação. Canais externos seguem condições contratadas. Solicitar à central.',
    dateChanges: 'Solicitar à central ao menos 3 dias antes da entrada. Uma alteração por reserva, sujeita a disponibilidade e diferença tarifária; nova estadia em até 6 meses do pedido. Conferir condições da tarifa/canal.',
    notes: [
      'Silêncio das 22h às 9h; respeitar a vizinhança durante toda a estadia.',
      'Festas, eventos, celebrações com pessoas além dos hóspedes registrados e som alto são proibidos; a política prevê encerramento da estadia sem reembolso.',
      'Piscina e hidro exclusivas dos hóspedes registrados, com aquecimento solar. Não usar no horário de silêncio; crianças sempre com adulto.',
      'Danos a instalações, móveis, enxoval ou equipamentos podem gerar cobrança de reparo ou reposição.',
      'Decoração e massagem sob consulta à equipe; não há preço ou agenda confirmados no briefing.',
      'Não prometer temperatura da piscina, velocidade do Wi-Fi, berço, cama extra ou acessibilidade sem confirmação.'
    ]
  },
  sources: [
    { title: 'Casa Jardim Piri — acomodações, estrutura, galeria e localização oficiais', url: officialSite },
    { title: 'Casa Jardim Piri — motor oficial, descrição e políticas da própria casa', url: 'https://casa-jardim-piri.artaxnet.com' },
    { title: 'Grupo Zanotto Hotelaria — vínculo com a Casa Jardim Piri', url: 'https://grupozanottohotelaria.com.br/o-grupo/' }
  ],
  verifiedAt: '2026-12-02'
};
