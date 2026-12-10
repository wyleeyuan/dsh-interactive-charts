import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

const rootDir = resolve(import.meta.dirname, '..');

function loadClientBundleWithFakeReact(bundleCode) {
  const loaded = [];
  const fakeReact = {
    useState(initial) {
      const value = typeof initial === 'function' ? initial() : initial;
      return [value, () => {}];
    },
    useMemo(factory) {
      return factory();
    },
  };
  const fakeJsxRuntime = {
    jsx(type, props) {
      return { type, props };
    },
    jsxs(type, props) {
      return { type, props };
    },
  };

  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(entry) {
          loaded.push(entry);
        },
      },
    },
  };

  vm.runInNewContext(bundleCode, sandbox);
  assert.equal(loaded.length, 1, 'client bundle should call window.__ModuleLoader__.load once');
  const entry = loaded[0];
  assert.equal(entry.id, 'dsh-interactive-charts');

  const requestedModules = [];
  const exportsObj = entry.factory((specifier) => {
    requestedModules.push(specifier);
    if (specifier === 'react') return fakeReact;
    if (specifier === 'react/jsx-runtime') return fakeJsxRuntime;
    throw new Error(`Unexpected external require: ${specifier}`);
  });

  return { exportsObj, requestedModules };
}

test('built client bundle externalizes react and registers chart fence slots', async () => {
  const bundleCode = await readFile(resolve(rootDir, 'dist/client/client.js'), 'utf8');
  const { exportsObj, requestedModules } = loadClientBundleWithFakeReact(bundleCode);

  assert.ok(requestedModules.includes('react'), 'should require host react');
  assert.ok(requestedModules.includes('react/jsx-runtime'), 'should require host react/jsx-runtime');
  assert.deepEqual(Array.from(exportsObj.inject), ['slots']);
  assert.equal(typeof exportsObj.apply, 'function');

  const registrations = [];
  const fakeCtx = {
    slots: {
      inject(slotName, factory) {
        assert.equal(slotName, 'conversation.chat.markdown.fence');
        factory();
      },
      register(descriptor, component) {
        registrations.push({ descriptor, component });
        return () => {};
      },
    },
  };

  exportsObj.apply(fakeCtx);
  assert.equal(registrations.length, 2);
  assert.deepEqual(
    registrations.map((r) => r.descriptor.key),
    ['chart', 'interactive-chart']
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
    code: JSON.stringify({
      type: 'bar',
      title: 'Q1 Revenue',
      xAxis: ['Jan', 'Feb'],
      series: [{ name: 'Revenue', data: [10, 20] }],
    }),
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
