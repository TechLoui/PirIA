import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../src/reservapiri/store.js';

function directory(t) {
  const parent = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(parent, 'reservapiri-store-test-'));
  t.after(() => {
    const resolved = path.resolve(dir);
    assert.equal(path.dirname(resolved), parent);
    assert.ok(path.basename(resolved).startsWith('reservapiri-store-test-'));
    fs.rmSync(resolved, { recursive: true, force: true });
  });
  return dir;
}

test('reservas, configuração e token permanecem após reiniciar o armazenamento', t => {
  const dir = directory(t), first = createStore(dir);
  const token = first.adminToken;
  first.data.bookings.push({ id: 'RP-LOCAL', payment: { status: 'pending' } });
  first.data.settings.enabled = false; first.save(); first.close();
  const second = createStore(dir);
  assert.equal(second.adminToken, token);
  assert.equal(second.data.bookings[0].id, 'RP-LOCAL');
  assert.equal(second.data.settings.enabled, false); second.close();
});

test('uma segunda instância não pode sobrescrever o armazenamento ativo', t => {
  const dir = directory(t), store = createStore(dir);
  assert.throws(() => createStore(dir), /já está em uso/);
  assert.ok(fs.existsSync(path.join(dir, 'process.lock'))); store.close();
});

test('reinício com PID reutilizado recupera um lock abandonado', t => {
  const dir = directory(t);
  fs.writeFileSync(path.join(dir, 'process.lock'), String(process.pid));
  const store = createStore(dir);
  assert.equal(store.data.version, 1); store.close();
});

test('arquivo corrompido é preservado e nunca substituído por estado vazio', t => {
  const dir = directory(t), filename = path.join(dir, 'state.json');
  fs.writeFileSync(filename, '{broken-json');
  assert.throws(() => createStore(dir), /restaure um backup/);
  assert.equal(fs.readFileSync(filename, 'utf8'), '{broken-json');
  assert.equal(fs.existsSync(path.join(dir, 'process.lock')), false);
});
