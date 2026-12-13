import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { loadClientBundle } from './helpers/client-bundle.mjs';

const rootDir = resolve(import.meta.dirname, '..');

const VALID_SPEC = JSON.stringify({
  type: 'bar',
  title: 'Q1 Revenue',
  xAxis: ['Jan', 'Feb'],
  series: [{ name: 'Revenue', data: [10, 20] }],
});

test('built client bundle externalizes react and registers chart fence slots', async () => {
  const { exportsObj, requestedModules, applyWithFakeSlots } = await loadClientBundle();

  assert.ok(requestedModules.includes('react'), 'should require host react');
  assert.ok(requestedModules.includes('react/jsx-runtime'), 'should require host react/jsx-runtime');
  assert.deepEqual(Array.from(exportsObj.inject), ['slots', 'theme']);
  assert.equal(typeof exportsObj.apply, 'function');

  const registrations = applyWithFakeSlots();
  assert.equal(registrations.length, 4);
  assert.deepEqual(
    registrations.map((r) => r.descriptor.key),
    ['chart', 'interactive-chart', 'flow', 'interactive-flow']
  );

  const ChartFenceCard = registrations[0].component;

  // 1. Streaming state renders streaming placeholder
  const streamingEl = ChartFenceCard({
    lang: 'chart',
    code: '{"type":"bar"',
    streaming: true,
    children: 'FALLBACK',
  });
  assert.equal(streamingEl.props['data-dsh-interactive-charts'], 'streaming');

  // 2. Valid JSON renders ready PoC card
  const readyEl = ChartFenceCard({
    lang: 'chart',
    code: VALID_SPEC,
    streaming: false,
    children: 'FALLBACK',
  });
  assert.equal(readyEl.props['data-dsh-interactive-charts'], 'ready');

  // 3. Invalid JSON falls back cleanly to children
  const fallbackEl = ChartFenceCard({
    lang: 'chart',
    code: '{not valid json',
    streaming: false,
    children: 'FALLBACK',
  });
  assert.equal(fallbackEl, 'FALLBACK');
});

test('built host entry exports valid Cordis apply hook', async () => {
  const hostMod = await import(resolve(rootDir, 'dist/host/index.js'));
  assert.equal(hostMod.name, 'dsh-interactive-charts');
  assert.equal(typeof hostMod.apply, 'function');
  assert.doesNotThrow(() => hostMod.apply());
});
