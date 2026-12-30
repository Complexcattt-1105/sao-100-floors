// 第 85 層的載入畫面：每個數字都要是真的做完的數量，字和進度條一致，等著色器與貼圖時會一直更新。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { STEPS, createLoading, sendTextures, warmShaders } from '../docs/demos/floor-085/loading.js';

function screen() {
  const b = { textContent: '' }, small = { textContent: '' }, bar = { removeAttribute(k) { delete this[k]; } }, el = { gone: false, remove() { this.gone = true; }, querySelector: (q) => ({ b, small, progress: bar })[q] };
  let waits = 0; const loading = createLoading(el, { wait: async () => { waits++; } });
  return { el, b, small, bar, loading, waits: () => waits };
}

test('下載：做完一個才加一，條與字同一個數字，不倒退也不超過', () => {
  const { b, small, bar, loading } = screen(); loading.begin('files', 3);
  assert.equal(b.textContent, '下載模型　0/3'); assert.equal(small.textContent, `第 1 步，共 ${Object.keys(STEPS).length} 步`); assert.deepEqual([bar.max, bar.value], [3, 0]);
  loading.one(); loading.one(); assert.deepEqual([b.textContent, bar.value], ['下載模型　2/3', 2]);
  loading.at(1); assert.equal(bar.value, 2); for (let i = 0; i < 5; i++) loading.one(); assert.equal(bar.value, 3);
});

test('搭建：說出正在做的那一項，前一項到這時才算完成；每一項都讓畫面更新一次', async () => {
  const { b, small, loading, waits } = screen(); await loading.begin('build', 2); const from = waits();
  await loading.next('地形'); assert.equal(b.textContent, '搭建場景　0/2'); assert.match(small.textContent, /第 2 步.*：地形$/);
  await loading.next('街道'); assert.equal(b.textContent, '搭建場景　1/2'); assert.equal(waits() - from, 2);
});

test('數量還不知道時條不寫死；結束後整個拿掉', () => {
  const { el, b, bar, loading } = screen(); loading.begin('draw', 0); assert.equal(b.textContent, '準備畫面'); assert.ok(!('value' in bar));
  loading.count(4, 9); assert.deepEqual([b.textContent, bar.max, bar.value], ['準備畫面　4/9', 9, 4]); loading.end(); assert.ok(el.gone);
});

test('著色器：同一種材質只編一次，用法不同要各編一次；全部好了才往下，太久就不等', async () => {
  const mat = { uuid: 'a' }, two = [{ uuid: 'b' }, { uuid: 'c' }], list = [{ material: mat }, { material: mat }, { material: mat, isSkinnedMesh: true }, { material: two }];
  let made = 0, t = 0; const progs = Array.from({ length: 4 }, (_, i) => ({ isReady: () => t > i * 100 })), said = [];
  const ok = await warmShaders({ list, compile: () => made++, programs: () => progs, at: (n, all) => said.push([n, all]), sleep: async (ms) => { t += ms; }, now: () => t });
  assert.ok(ok); assert.equal(made, 4); assert.deepEqual(said[0], [0, 4]); assert.deepEqual(said.at(-1), [4, 4]); assert.ok(said.every(([n], i) => !i || n >= said[i - 1][0]));
  t = 0; assert.equal(await warmShaders({ list: [], compile() {}, programs: () => [{ isReady: () => false }], at() {}, sleep: async (ms) => { t += ms; }, now: () => t, limit: 1000 }), false); assert.ok(t <= 1050);
});

test('貼圖：每張只送一次，沒有圖的略過；送久了會讓畫面更新', async () => {
  const image = {}, a = { isTexture: true, image }, b = { isTexture: true, image }, c = { isTexture: true, image }, empty = { isTexture: true, image: null }, drawn = { isTexture: true, image, isRenderTargetTexture: true };
  const list = [{ material: { map: a, normalMap: b } }, { material: [{ map: a, x: empty, y: drawn, uniforms: { t: { value: c }, n: { value: 3 } } }] }], sent = [], said = []; let t = 0, waits = 0;
  assert.equal(await sendTextures({ list, send: (x) => { sent.push(x); t += 50; }, at: (n, all) => said.push([n, all]), wait: async () => { waits++; }, now: () => t }), 3);
  assert.deepEqual(sent, [a, b, c]); assert.equal(waits, 3); assert.deepEqual(said.at(-1), [3, 3]);
});

test('頁面自己畫進度條已完成的部分：瀏覽器內建的樣式在這個高度不畫', () => {
  const html = readFileSync(new URL('../docs/demos/floor-085/index.html', import.meta.url), 'utf8');
  assert.match(html, /#loading progress\{appearance:none/); for (const part of ['-webkit-progress-value', '-moz-progress-bar']) assert.ok(html.includes(`#loading progress::${part}{background:#ffd24a}`), part);
});
