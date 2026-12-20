import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const root = new URL("../public/", import.meta.url);
const get = path => readFileSync(new URL(path, root), "utf8");
const hero = get("piria/assets/orbit/hero.html");

test("a órbita contém 13 fotos diferentes e os cartões têm perguntas para cada destino", () => {
  const panels = [...hero.matchAll(/data-angle="([^"]+)" data-arc="([^"]+)" class="oh-panel"><img src="([^"]+)"/g)];
  assert.equal(panels.length, 13);
  assert.equal(new Set(panels.map(p => p[3])).size, 13);
  const cards = [...hero.matchAll(/data-ask="([^"]+)"[^>]*><span class="oh-frame">(.*?)<\/span>/g)];
  assert.equal(cards.length, 2);
  const prompts = new Set();
  for (const [, first, html] of cards) {
    const images = [...html.matchAll(/<img [^>]*data-question="([^"]+)" data-label="([^"]+)" data-description="([^"]+)"/g)];
    assert.equal(images.length, 5);
    assert.equal(images[0][1], first);
    assert.equal((html.match(/class="is-current"/g) || []).length, 1);
    for (const [, prompt, label, accessible] of images) {
      assert.ok(accessible.includes(label));
      prompts.add(prompt);
    }
  }
  assert.equal(prompts.size, 10);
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
  assert.equal((hero.match(/data-ask="[^"]+"/g) || []).length, 2);
  assert.equal((hero.match(/<h1 /g) || []).length, 1);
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
