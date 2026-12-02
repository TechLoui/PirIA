import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/reservapiri/login-background.js', import.meta.url), 'utf8');
const exported = { exports: {} };
vm.runInNewContext(source, { module: exported });
const start = exported.exports;

class Events {
  listeners = new Map();
  addEventListener(name, handler) { if (!this.listeners.has(name)) this.listeners.set(name, new Set()); this.listeners.get(name).add(handler); }
  removeEventListener(name, handler) { this.listeners.get(name)?.delete(handler); }
  emit(name, event = {}) { for (const handler of [...(this.listeners.get(name) || [])]) handler(event); }
  get listenerCount() { return [...this.listeners.values()].reduce((sum, handlers) => sum + handlers.size, 0); }
}

function fixture({ reduced = false, mobile = false, noWebgl = false } = {}) {
  const stats = { draws: 0, deletedPrograms: 0, deletedBuffers: 0 };
  const gl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, HIGH_FLOAT: 3, COMPILE_STATUS: 4, LINK_STATUS: 5,
    ARRAY_BUFFER: 6, STATIC_DRAW: 7, FLOAT: 8, TRIANGLES: 9, NO_ERROR: 0,
    createShader: () => ({}), shaderSource() {}, compileShader() {}, getShaderParameter: () => true, deleteShader() {},
    getShaderPrecisionFormat: () => ({ precision: 23 }), createProgram: () => ({}), attachShader() {}, linkProgram() {}, getProgramParameter: () => true,
    createBuffer: () => ({}), bindBuffer() {}, bufferData() {}, useProgram() {}, getAttribLocation: () => 0, enableVertexAttribArray() {}, vertexAttribPointer() {},
    getUniformLocation: (_program, name) => name, uniform3fv() {}, uniform1f() {}, uniform2f() {}, viewport() {},
    drawArrays() { stats.draws++; }, getError: () => 0, isContextLost: () => false,
    deleteBuffer() { stats.deletedBuffers++; }, deleteProgram() { stats.deletedPrograms++; },
  };
  class Element extends Events {
    constructor() {
      super(); this.dataset = {}; this.style = {}; this.children = []; this.width = 300; this.height = 150;
      const classes = new Set(); this.classList = { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) };
    }
    setAttribute(name, value) { this[name] = value; }
    appendChild(child) { this.children.push(child); child.parentNode = this; }
    removeChild(child) { this.children.splice(this.children.indexOf(child), 1); child.parentNode = null; }
    getBoundingClientRect() { const width = mobile ? 390 : 1440, height = mobile ? 844 : 900; return { width, height, top: 0, left: 0, right: width, bottom: height }; }
    getContext() { return noWebgl ? null : gl; }
  }
  const surface = new Element(), login = { hidden: false };
  const document = new Events(); document.hidden = false;
  document.getElementById = id => id === 'login-screen' ? login : null;
  document.querySelectorAll = () => [surface]; document.createElement = () => new Element();
  const window = new Events(), media = new Events(), observers = {};
  media.matches = reduced;
  Object.assign(window, { innerWidth: mobile ? 390 : 1440, innerHeight: mobile ? 844 : 900, devicePixelRatio: 3, matchMedia: () => media, getComputedStyle: () => ({ display: 'block', visibility: 'visible' }) });
  const frames = new Map(); let frameId = 0;
  window.requestAnimationFrame = fn => { frames.set(++frameId, fn); return frameId; };
  window.cancelAnimationFrame = id => frames.delete(id);
  for (const [type, key] of [['ResizeObserver', 'resize'], ['IntersectionObserver', 'intersection'], ['MutationObserver', 'mutation']]) {
    window[type] = class { constructor(callback) { this.callback = callback; observers[key] = this; } observe() {} disconnect() { this.disconnected = true; } };
  }
  const controller = start(document, window);
  return { stats, surface, login, document, window, media, observers, controller,
    get pendingFrames() { return frames.size; },
    frame(now = 0) { const batch = [...frames.values()]; frames.clear(); batch.forEach(fn => fn(now)); },
  };
}

test('login continua com o fundo CSS quando o navegador não oferece WebGL', () => {
  const f = fixture({ noWebgl: true }); f.frame();
  assert.equal(f.surface.dataset.glassState, 'fallback');
  assert.equal(f.surface.classList.contains('glass-fold-ready'), false);
  assert.equal(f.pendingFrames, 0);
  f.controller.dispose();
});

test('reduzir movimento produz um quadro estático com limite de pixels no celular', () => {
  const f = fixture({ reduced: true, mobile: true }); f.frame();
  assert.equal(f.stats.draws, 1);
  assert.equal(f.surface.dataset.glassMotion, 'still');
  assert.equal(f.pendingFrames, 0);
  const canvas = f.surface.children[0];
  assert.ok(canvas.width * canvas.height <= 100000);
  assert.equal(canvas['aria-hidden'], 'true');
  f.observers.resize.callback(); f.frame(50);
  assert.equal(f.pendingFrames, 0);
  f.controller.dispose();
});

test('autenticar pausa a animação; sair retoma e fechar libera os recursos', () => {
  const f = fixture(); f.frame();
  assert.equal(f.surface.dataset.glassMotion, 'animated');
  assert.equal(f.pendingFrames, 1);
  assert.ok(f.surface.children[0].width * f.surface.children[0].height <= 900000);
  f.login.hidden = true; f.observers.mutation.callback();
  assert.equal(f.pendingFrames, 0);
  assert.equal(f.surface.dataset.glassMotion, 'paused');
  f.login.hidden = false; f.observers.mutation.callback(); f.frame(50);
  assert.equal(f.pendingFrames, 1);
  f.document.hidden = true; f.document.emit('visibilitychange');
  assert.equal(f.pendingFrames, 0);
  f.controller.dispose();
  assert.equal(f.surface.children.length, 0);
  assert.equal(f.stats.deletedPrograms, 1);
  assert.equal(f.stats.deletedBuffers, 1);
  assert.equal(f.window.listenerCount, 0);
  assert.equal(f.document.listenerCount, 0);
  assert.ok(Object.values(f.observers).every(observer => observer.disconnected));
});
