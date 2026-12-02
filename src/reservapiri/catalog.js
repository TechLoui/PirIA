/**
 * ReservaPiri — catálogo temporário da Casa Elizabeth.
 * Fonte pública consultada em 01/12/2026. A diária abaixo é FICTÍCIA.
 * Não representa inventário disponível nem identificadores de quartos no PMS.
 */
const officialPhotos = [
  "https://artaxnet-assets.s3.amazonaws.com/uploads/properties/2026-09/01-193746-c7f1ea68.jpeg",
  "https://artaxnet-assets.s3.amazonaws.com/uploads/properties/2026-09/01-193749-3d94dfb6.jpeg",
  "https://artaxnet-assets.s3.amazonaws.com/uploads/properties/2026-09/01-193750-3df5822d.jpeg",
  "https://artaxnet-assets.s3.amazonaws.com/uploads/properties/2026-09/01-193751-72041c90.jpeg",
  "https://artaxnet-assets.s3.amazonaws.com/uploads/properties/2026-09/01-193752-56787ac1.jpeg",
  "https://artaxnet-assets.s3.amazonaws.com/uploads/properties/2026-09/01-193754-61ba47fd.jpeg"
];

// Snapshot from the public JSON-LD of the user-provided Airbnb listing.
// Airbnb is a photo source only; dated rates come from the Elizabeth Artax engine.
export const AIRBNB_PHOTOS = [
  "https://a0.muscache.com/im/pictures/hosting/Hosting-1765367590957213895/original/931363fe-4df3-4773-b779-4da0c2553bcb.jpeg",
  "https://a0.muscache.com/im/pictures/hosting/Hosting-1765367590957213895/original/cbf09484-a397-4cad-b0f6-d177e2d6ff39.jpeg",
  "https://a0.muscache.com/im/pictures/hosting/Hosting-1765367590957213895/original/8a47f7da-46b5-4aa6-9988-626e6e42f1e4.jpeg",
  "https://a0.muscache.com/im/pictures/hosting/Hosting-1765367590957213895/original/635111f4-691a-4f51-8705-b788a56b75ed.jpeg",
  "https://a0.muscache.com/im/pictures/hosting/Hosting-1765367590957213895/original/4ab96f63-a502-4630-a547-3d410ab5a168.jpeg",
  "https://a0.muscache.com/im/pictures/hosting/Hosting-1765367590957213895/original/a97d3602-cef3-4873-84c3-1f05e6b0bf17.jpeg",
  "https://a0.muscache.com/im/pictures/hosting/Hosting-1765367590957213895/original/1aaff605-d350-41a1-b158-87c175aea0ec.jpeg",
  "https://a0.muscache.com/im/pictures/hosting/Hosting-1765367590957213895/original/acaf45ad-9dd7-45c2-9aa6-a531522da464.jpeg"
];

export const propertyBrief = `A Casa Elizabeth é uma casa de temporada inteira e exclusiva em Pirenópolis, com 3 suítes e limite de 9 hóspedes. Não ofereça suítes separadas.
O motor público Artax da Casa Elizabeth pode exibir o plano tarifário com o rótulo "Casa da Matriz". Esse é um nome de tarifa observado no motor da própria Casa Elizabeth; não anuncie uma segunda propriedade nem use esse rótulo para mudar o local da hospedagem.
A Recepção Central do Grupo Zanotto Hotelaria fica na Pousada Casa Zanotto: Rua do Carmo, 16, Centro Histórico, Pirenópolis/GO. A Casa Elizabeth não tem recepção própria. O hóspede faz cadastro e retira as chaves presencialmente nessa central, devolvendo-as no mesmo local ao sair. Fica a cerca de 4 minutos de carro da casa.
Entrada a partir das 14h e saída até 12h. Antecipação ou extensão dependem de autorização e podem ter custo. Atendimento diário na central das 7h à 1h. WhatsApp de suporte: (64) 98439-8408.
O café da manhã não está incluído na hospedagem da Casa Elizabeth. Pode ser contratado na Pousada Casa Zanotto, das 7h30 às 10h30. Valor divulgado para hóspedes do grupo: R$ 39,90 por adulto; crianças até 2 anos não pagam e de 3 a 5 anos pagam R$ 30,00. Para outras idades ou mudanças de valor, consultar a equipe; não somar café automaticamente à hospedagem.
Não são permitidos pets, festas ou eventos. Silêncio entre 22h e 9h. Visitantes dependem de autorização. Não fumar nos ambientes fechados. Garagem exclusiva para 2 carros. O aquecimento da piscina é solar e depende do clima.
Fotos: anúncio Airbnb fornecido pelo responsável. Tarifas e disponibilidade: exclusivamente a API privada Artax da própria Casa Elizabeth; nunca usar preços Airbnb, cotação pública ou credenciais de outra propriedade. O pagamento usa nosso checkout Itaú Pix/e.Rede. URLs das fontes servem apenas como proveniência; não enviar o motor como link para reservar ou pagar. Sem API própria ou total validado, pedir apoio humano sem inventar valores.`;

export const catalog = {
  property: {
    id: "casa-elizabeth",
    name: "Casa Elizabeth",
    city: "Pirenópolis · Goiás",
    description: "Casa de temporada exclusiva do Grupo Zanotto Hotelaria, com 3 suítes e capacidade para 9 hóspedes, a cerca de 2 minutos de carro do Centro Histórico.",
    address: "Rua Olivia de Pina, Qd 11, Lt 6, Vila Zizito, Pirenópolis/GO, CEP 72986-100",
    websiteUrl: "",
    phone: "5564984398408",
    photos: AIRBNB_PHOTOS,
    fallbackPhotos: officialPhotos,
    sources: [
      { title: "Casa Elizabeth — site oficial, fotos e políticas", url: "https://casa-elizabeth.artaxnet.com" },
      { title: "Grupo Zanotto Hotelaria — Casa Elizabeth", url: "https://grupozanottohotelaria.com.br/o-grupo/" },
      { title: "Airbnb — fotos do anúncio Casa Elizabeth", url: "https://www.airbnb.com.br/rooms/1765367590957213895" }
    ],
    verifiedAt: "2026-12-01",
    demo: true,
    notice: "Catálogo informativo. Tarifa fictícia de R$ 900,00 somente no modo de demonstração; cotação real exige a API privada Artax da própria propriedade. Pagamentos usam o checkout do agente, não o motor público."
  },
  rooms: [{
    id: "casa-inteira",
    name: "Casa Elizabeth inteira · 3 suítes",
    description: "Locação exclusiva da casa; as suítes não são vendidas separadamente.",
    capacity: 9,
    nightlyCents: 90000,
    priceSource: "Tarifa fictícia para demonstração; não é uma oferta comercial.",
    demo: true,
    photoUrl: AIRBNB_PHOTOS[0],
    photos: AIRBNB_PHOTOS,
    fallbackPhotos: officialPhotos,
    amenities: ["3 suítes", "Piscina com aquecimento solar", "Cozinha equipada", "Churrasqueira", "Ar-condicionado nos quartos", "Wi-Fi", "Garagem para 2 carros"]
  }],
  propertyBrief,
  policies: {
    checkIn: "14:00; retirada de chaves na Pousada Casa Zanotto, Rua do Carmo, 16.",
    checkOut: "12:00",
    breakfast: "Não incluso. Opcional na Casa Zanotto, 7h30–10h30: R$ 39,90/adulto; até 2 anos grátis; 3–5 anos R$ 30,00. Demais idades: consultar.",
    parking: "Garagem exclusiva para 2 carros.",
    pets: "Não permitidos.",
    cancellation: "Reservas diretas: até 14 dias, reembolso integral; de 13 a 7 dias, uma diária; menos de 7 dias ou ausência, 100%. Confirmar condições aplicáveis antes de contratar.",
    notes: [
      "Silêncio das 22h às 9h; festas proibidas.",
      "Aquecimento solar depende do clima.",
      "Visitantes precisam de autorização; fumar somente fora dos ambientes fechados.",
      "Recepção Central: 7h–1h; não há recepção na casa.",
      "Tarifa e disponibilidade desta demonstração são fictícias."
    ]
  }
};

const DAY = 86400000;
const invalid = (message) => {
  const error = new Error(message);
  error.name = "ValidationError";
  error.status = 422;
  error.code = "invalid_quote";
  return error;
};

const dateNumber = (value, label) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw invalid(`Informe ${label} no formato AAAA-MM-DD.`);
  }
  const time = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    throw invalid(`A data de ${label} não existe.`);
  }
  return time;
};

export const todayInSaoPaulo = (now = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(now);
  const value = (type) => parts.find((part) => part.type === type).value;
  return `${value("year")}-${value("month")}-${value("day")}`;
};

/** Calcula exclusivamente a cotação de DEMONSTRAÇÃO, sempre em centavos. */
export const quoteStay = ({ roomId, arrival, departure, adults, kids = 0 } = {}, { now = new Date() } = {}) => {
  const room = catalog.rooms.find((item) => item.id === roomId);
  if (!room) throw invalid("Escolha a Casa Elizabeth inteira para continuar.");
  const arrivalTime = dateNumber(arrival, "entrada");
  const departureTime = dateNumber(departure, "saída");
  const todayTime = dateNumber(todayInSaoPaulo(now), "hoje");
  if (arrivalTime < todayTime) throw invalid("A entrada não pode ser anterior a hoje.");
  if (departureTime <= arrivalTime) throw invalid("A saída deve ser posterior à entrada.");
  if (arrivalTime > todayTime + 365 * DAY || departureTime > todayTime + 365 * DAY) {
    throw invalid("Escolha datas em até 365 dias a partir de hoje.");
  }
  const nights = (departureTime - arrivalTime) / DAY;
  if (nights > 30) throw invalid("A demonstração permite no máximo 30 diárias.");
  if (!Number.isInteger(adults) || adults < 1 || !Number.isInteger(kids) || kids < 0) {
    throw invalid("Informe pelo menos um adulto e quantidades inteiras de hóspedes.");
  }
  if (adults + kids > room.capacity) throw invalid("A Casa Elizabeth acomoda no máximo 9 hóspedes, incluindo crianças.");
  return {
    roomId: room.id, roomName: room.name, arrival, departure, adults, kids, nights,
    nightlyCents: room.nightlyCents,
    totalCents: nights * room.nightlyCents,
    photoUrl: room.photoUrl
  };
};
