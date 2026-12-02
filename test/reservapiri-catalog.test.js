import test from "node:test";
import assert from "node:assert/strict";
import { AIRBNB_PHOTOS, propertyBrief, catalog, quoteStay, todayInSaoPaulo } from "../src/reservapiri/catalog.js";

const now = new Date("2026-12-01T12:00:00Z");
const valid = { roomId: "casa-inteira", arrival: "2026-12-10", departure: "2026-12-12", adults: 2, kids: 0 };
const quote = (overrides = {}) => quoteStay({ ...valid, ...overrides }, { now });

test("catálogo usa somente a casa inteira, fotos da propriedade e preço rotulado demo", () => {
  assert.equal(catalog.rooms.length, 1);
  assert.equal(catalog.rooms[0].capacity, 9);
  assert.equal(catalog.property.demo, true);
  assert.match(catalog.property.notice, /fictícia/);
  assert.match(catalog.rooms[0].photoUrl, /^https:\/\/a0\.muscache\.com\/im\/pictures\/hosting\/Hosting-1765367590957213895\//);
  assert.deepEqual(catalog.rooms[0].photos, AIRBNB_PHOTOS);
  assert.equal(catalog.rooms[0].fallbackPhotos.length, 6);
});

test("brief diferencia Casa Elizabeth e Casa Matriz e inclui regras de atendimento", () => {
  assert.equal(catalog.propertyBrief, propertyBrief);
  for (const text of ["Rua do Carmo, 16", "14h", "12h", "7h30", "10h30", "39,90", "98439-8408", "não está incluído"]) assert.ok(propertyBrief.includes(text));
  assert.match(propertyBrief, /nunca usar preços Airbnb/);
});

test("cotação ignora preço do cliente e calcula total exato em centavos", () => {
  const result = quote({ totalCents: 1, nightlyCents: 1 });
  assert.equal(result.nights, 2);
  assert.equal(result.totalCents, 180000);
  assert.equal(result.nightlyCents, 90000);
});

test("calendário usa o dia de São Paulo nas viradas UTC", () => {
  assert.equal(todayInSaoPaulo(new Date("2026-12-02T01:00:00Z")), "2026-12-01");
  assert.doesNotThrow(() => quoteStay({ ...valid, arrival: "2026-12-01", departure: "2026-12-02" }, { now: new Date("2026-12-02T01:00:00Z") }));
});

test("rejeita datas inexistentes e formatos ambíguos", () => {
  for (const arrival of ["2027-02-29", "2027-02-30", "2026-13-01", "10/12/2026", "2026-12-10T00:00:00Z", ""]) {
    assert.throws(() => quote({ arrival }), { name: "ValidationError", status: 422 });
  }
});

test("limita janela, ordem e duração de estadia", () => {
  assert.throws(() => quote({ arrival: "2026-11-30" }), /anterior/);
  assert.throws(() => quote({ departure: valid.arrival }), /posterior/);
  assert.throws(() => quote({ departure: "2027-01-10" }), /30 diárias/);
  assert.throws(() => quote({ arrival: "2027-12-01", departure: "2027-12-02" }), /365 dias/);
  assert.equal(quote({ arrival: "2026-12-01", departure: "2026-12-31" }).nights, 30);
});

test("contabiliza crianças na capacidade e exige ocupação inteira positiva", () => {
  assert.doesNotThrow(() => quote({ adults: 4, kids: 5 }));
  for (const occupancy of [{ adults: 9, kids: 1 }, { adults: 0 }, { adults: -1 }, { adults: 1.5 }, { adults: "2" }, { kids: -1 }, { kids: 0.5 }, { kids: null }]) {
    assert.throws(() => quote(occupancy), { name: "ValidationError" });
  }
  assert.throws(() => quote({ roomId: "suite-inventada" }), /inteira/);
});
