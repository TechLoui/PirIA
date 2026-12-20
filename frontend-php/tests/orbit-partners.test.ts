import assert from "node:assert/strict";
import test from "node:test";
import { eligiblePartners, partnerDeck } from "../components/ui/orbit-partners.ts";

const now = Date.parse("2026-12-20T12:00:00Z");
const photo = { url: "https://piritur.com.br/foto.webp", provider: "official_website", displayAllowed: true, reviewStatus: "approved" };
const entry = { id: "1", name: "Parceiro", isPartner: true, commercialVisibleUntil: new Date(now + 1000).toISOString(), photos: [photo] };

test("não exibe empresa comum, parceria vencida, duplicada ou sem imagem autorizada", () => {
  const input = [
    { ...entry, isPartner: false }, { ...entry, commercialVisibleUntil: "" },
    { ...entry, commercialVisibleUntil: new Date(now).toISOString() },
    ...[{ displayAllowed: false }, { reviewStatus: "pending" }, { provider: "unknown" },
      { url: "javascript:void(0)" }, { url: "http://example.org" }].map(fields => ({ ...entry, photos: [{ ...photo, ...fields }] })),
    { ...entry, photos: [] }
  ];
  assert.deepEqual(eligiblePartners(input, now), []);
  assert.equal(eligiblePartners([entry, entry], now).length, 1);
  assert.equal(eligiblePartners([entry], now + 1000).length, 0);
});

test("a abertura prioriza quatro fotografias sem repetir e inclui marcas na rotação", () => {
  const logo = { ...entry, id: "logo", photos: [], logo: { url: "https://piritur.com.br/logo.webp" } };
  const pool = eligiblePartners([logo, ...Array.from({length: 9}, (_, n) => ({ ...entry, id: String(n) }))], now);
  const deck = partnerDeck(pool, 4);
  assert.equal(deck.length, 10);
  assert.equal(new Set(deck.map(p => p.id)).size, 10);
  assert.ok(deck.slice(0,4).every(p => p.photo));
  assert.ok(deck.slice(4).some(p => p.logo));
  assert.equal(partnerDeck(pool.slice(0,2), 4).length, 2);
});
