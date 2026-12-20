import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const root = new URL("../public/", import.meta.url);
const get = path => readFileSync(new URL(path, root), "utf8");
const hero = get("piria/assets/orbit/hero.html");

test("a órbita mantém 13 fotos de Piri e a abertura reserva quatro cartões ao catálogo", () => {
  const panels = [...hero.matchAll(/data-angle="([^"]+)" data-arc="([^"]+)" class="oh-panel"><img src="([^"]+)"/g)];
  assert.equal(panels.length, 13);
  assert.equal(new Set(panels.map(p => p[3])).size, 13);
  const cards = hero.split('aria-label="Parceiros do PiriTur">')[1].split('<div class="oh-scene">')[0];
  assert.equal((cards.match(/class="oh-postcard"/g) || []).length, 4);
  assert.equal((cards.match(/data-ask="" hidden=""/g) || []).length, 4);
  assert.doesNotMatch(cards, /<img|data-question=|data-ask="[^"]+"/);
});

test("o FAQ abre uma pergunta por vez e dá acesso ao chat e às diárias", () => {
  const index = get("piria/index.php");
  const faq = index.split('<section id="duvidas"')[1].split('</section>')[0];
  assert.match(faq, /<details name="piria-faq"/);
  assert.match(faq, /<summary>/);
  assert.match(faq, /data-ask=/);
  assert.match(faq, /data-open-piria/);
  assert.ok(index.includes("'Ver diárias em aberto', '/diarias/'"));
  assert.ok(existsSync(new URL("diarias/index.php", root)));
});

test("a abertura pré-renderizada mantém o chat, as perguntas e os destinos da PirIA", () => {
  const index = get("piria/index.php");
  assert.ok(index.includes("readfile(__DIR__ . '/assets/orbit/hero.html')"));
  assert.match(hero, /data-open-piria/);
  assert.equal((hero.match(/aria-controls="assistant-dialog"/g) || []).length, 5);
  assert.equal((hero.match(/<h1 /g) || []).length, 1);
  const title = hero.match(/<h1 id="g-title">(.*?)<\/h1>/)?.[1].replace(/<[^>]+>/g, "");
  assert.equal(title, "A IA de Piri");
  assert.ok(index.includes(`<title>PirIA · ${title} | PiriTur</title>`));
  assert.ok(index.includes(`property="og:title" content="PirIA · ${title}"`));
  assert.match(hero, /piria-frente\.webp/);
  for (const [, id] of hero.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(index.includes('id="' + id + '"'), id);
  }
});

test("imagens locais e fontes da abertura funcionam sob a política da página", () => {
  assert.doesNotMatch(hero, /style=|<script|<style|on(?:click|load)=|(?:href|src)="https?:/i);
  const css = get("piria/assets/orbit/hero.css");
  const paths = [...hero.matchAll(/(?:href|src)="\/([^"]+)"/g), ...css.matchAll(/url\(["']?\/([^"')]+)/g)];
  assert.ok(paths.length > 10);
  for (const [, path] of paths) assert.ok(existsSync(new URL(path, root)), path);
});
