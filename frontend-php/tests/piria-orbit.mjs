import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const root = new URL("../public/", import.meta.url);
const get = path => readFileSync(new URL(path, root), "utf8");
const hero = get("piria/assets/orbit/hero.html");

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
