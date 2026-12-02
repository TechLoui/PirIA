import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'cheerio';

const publicDir = fileURLToPath(new URL('../public/reservapiri/', import.meta.url));

for (const [htmlFile, scriptFile] of [['index.html', 'app.js'], ['checkout.html', 'checkout.js']]) {
  test(`${htmlFile}: os controles vinculados pelo JavaScript existem e não têm IDs repetidos`, () => {
    const $ = load(fs.readFileSync(path.join(publicDir, htmlFile), 'utf8'));
    const ids = $('[id]').map((_i, el) => $(el).attr('id')).get();
    assert.equal(new Set(ids).size, ids.length, 'IDs repetidos podem vincular uma ação ao controle errado');
    const script = fs.readFileSync(path.join(publicDir, scriptFile), 'utf8');
    const selectors = [...script.matchAll(/\$\(['"]#([a-zA-Z][\w-]*)['"]\)/g)].map(match => match[1]);
    for (const id of new Set(selectors)) assert.ok(ids.includes(id), `Controle #${id} não encontrado em ${htmlFile}`);
    for (const el of $('label[for]').toArray()) assert.ok(ids.includes($(el).attr('for')), `O rótulo ${$(el).text()} aponta para um controle ausente`);
  });

  test(`${htmlFile}: os arquivos locais referenciados podem ser publicados`, () => {
    const $ = load(fs.readFileSync(path.join(publicDir, htmlFile), 'utf8'));
    for (const el of $('script[src], link[rel="stylesheet"][href], link[rel="icon"][href], img[src]').toArray()) {
      const url = $(el).attr('src') || $(el).attr('href');
      if (!url.startsWith('/agente/') && !url.startsWith('/reservapiri/')) continue;
      const relative = url.replace(/^\/(agente|reservapiri)\//, '').split(/[?#]/)[0];
      assert.ok(fs.existsSync(path.join(publicDir, relative)), `Arquivo público ausente: ${url}`);
    }
    assert.match($('title').text(), /Agente Zanotto/i);
  });
}

test('todas as áreas de navegação do painel têm um destino acessível', () => {
  const $ = load(fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8'));
  for (const el of $('.main-nav [data-page]').toArray()) {
    const page = $(el).attr('data-page');
    assert.equal($(`#page-${page}`).length, 1, `A área ${page} não possui uma tela`);
    assert.ok($(el).text().trim(), `A área ${page} precisa de um nome acessível`);
  }
});
