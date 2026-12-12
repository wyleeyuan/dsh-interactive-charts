import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFakeDocument,
  findByMarker,
  findElement,
  loadClientBundle,
  SLOT_NAME,
  walk,
} from './helpers/client-bundle.mjs';

const SAMPLE_SPEC = {
  type: 'bar',
  title: 'Q1 Revenue / 2026',
  subtitle: 'Regional Breakdown',
  unit: 'M$',
  xAxis: ['North', 'South', 'East'],
  series: [
    { name: 'Cloud', data: [12, 18, 25] },
    { name: 'Edge', data: [7, 9, 14] },
  ],
};

function findChartView(tree) {
  return findElement(tree, (node) => typeof node.type === 'function' && node.props?.spec && 'typeOverride' in node.props);
}

function findDataTable(tree) {
  return findElement(tree, (node) => typeof node.type === 'function' && node.props?.spec && !('typeOverride' in node.props));
}

function findFullscreenModal(tree) {
  return findElement(tree, (node) => typeof node.type === 'function' && typeof node.props?.onClose === 'function' && 'open' in node.props);
}

function collectText(tree) {
  const texts = [];
  walk(tree, (node) => {
    const children = node.props?.children;
    if (typeof children === 'string' || typeof children === 'number') {
      texts.push(String(children));
    } else if (Array.isArray(children)) {
      for (const item of children) {
        if (typeof item === 'string' || typeof item === 'number') texts.push(String(item));
      }
    }
  });
  return texts;
}

async function setup(options = {}) {
  const bundle = await loadClientBundle(options);
  const ChartFenceCard = bundle.applyWithFakeSlots()[0].component;
  return { ...bundle, ChartFenceCard };
}

test('toolbar switches chart types locally and returns to chart view from table/source', async () => {
  const { ChartFenceCard, react } = await setup();
  const props = {
    lang: 'chart',
    code: JSON.stringify(SAMPLE_SPEC),
    streaming: false,
    children: 'RAW_SOURCE',
  };

  let tree = react.render(ChartFenceCard, props);
  assert.equal(findChartView(tree).props.typeOverride, 'bar');
  assert.equal(findByMarker(tree, 'type-bar').props['aria-pressed'], true);
  assert.equal(findByMarker(tree, 'type-line').props['aria-pressed'], false);

  // Switch to line chart
  findByMarker(tree, 'type-line').props.onClick();
  tree = react.render(ChartFenceCard, props);
  assert.equal(findChartView(tree).props.typeOverride, 'line');
  assert.equal(findByMarker(tree, 'type-line').props['aria-pressed'], true);

  // Switch to pie chart
  findByMarker(tree, 'type-pie').props.onClick();
  tree = react.render(ChartFenceCard, props);
  assert.equal(findChartView(tree).props.typeOverride, 'pie');

  // Enter table mode, then click area button -> returns to chart mode with area type
  findByMarker(tree, 'toggle-table').props.onClick();
  tree = react.render(ChartFenceCard, props);
  assert.equal(findChartView(tree), null);

  findByMarker(tree, 'type-area').props.onClick();
  tree = react.render(ChartFenceCard, props);
  assert.equal(findChartView(tree).props.typeOverride, 'area');
  assert.equal(findByMarker(tree, 'type-area').props['aria-pressed'], true);
});

test('toolbar toggles data table view and source view cleanly', async () => {
  const { ChartFenceCard, react } = await setup();
  const props = {
    lang: 'chart',
    code: JSON.stringify(SAMPLE_SPEC),
    streaming: false,
    children: 'RAW_CODE_BLOCK',
  };

  let tree = react.render(ChartFenceCard, props);

  // Toggle to data table
  findByMarker(tree, 'toggle-table').props.onClick();
  tree = react.render(ChartFenceCard, props);
  assert.equal(findByMarker(tree, 'toggle-table').props['aria-pressed'], true);
  const tableEl = findDataTable(tree);
  assert.ok(tableEl, 'should mount ChartDataTable in table mode');

  const tableTree = react.render(tableEl.type, tableEl.props);
  assert.equal(tableTree.props['data-dsh-interactive-charts'], 'data-table');
  const texts = collectText(tableTree);
  assert.ok(texts.includes('Cloud (M$)'), `expected series header with unit in ${JSON.stringify(texts)}`);
  assert.ok(texts.includes('Edge (M$)'));
  assert.ok(texts.includes('North'));
  assert.ok(texts.includes('25'));

  // Toggle to source view
  findByMarker(tree, 'toggle-source').props.onClick();
  tree = react.render(ChartFenceCard, props);
  assert.equal(findByMarker(tree, 'toggle-source').props['aria-pressed'], true);
  assert.ok(collectText(tree).includes('RAW_CODE_BLOCK'));

  // Toggle source off -> back to chart view
  findByMarker(tree, 'toggle-source').props.onClick();
  tree = react.render(ChartFenceCard, props);
  assert.ok(findChartView(tree), 'toggling source off should restore ChartView');
});

test('fullscreen modal opens, closes on backdrop click or Escape key, and cleans up listener', async () => {
  const listeners = new Map();
  const { ChartFenceCard, react, sandbox } = await setup();
  sandbox.window.addEventListener = (type, fn) => {
    listeners.set(type, fn);
  };
  sandbox.window.removeEventListener = (type, fn) => {
    if (listeners.get(type) === fn) listeners.delete(type);
  };

  const props = {
    lang: 'chart',
    code: JSON.stringify(SAMPLE_SPEC),
    streaming: false,
    children: null,
  };

  let tree = react.render(ChartFenceCard, props);
  let modalEl = findFullscreenModal(tree);
  assert.equal(modalEl.props.open, false);
  assert.equal(react.render(modalEl.type, modalEl.props), null);

  // Open fullscreen
  findByMarker(tree, 'open-fullscreen').props.onClick();
  tree = react.render(ChartFenceCard, props);
  modalEl = findFullscreenModal(tree);
  assert.equal(modalEl.props.open, true);

  const modalTree = react.render(modalEl.type, modalEl.props);
  assert.equal(modalTree.props['data-dsh-interactive-charts'], 'fullscreen-modal');
  assert.equal(modalTree.props.role, 'dialog');
  assert.equal(modalTree.props['aria-modal'], 'true');

  // Flush modal effect -> Escape key closes modal
  const cleanups = react.flushEffects();
  assert.ok(listeners.has('keydown'), 'modal should register window keydown listener');
  listeners.get('keydown')({ key: 'Escape' });

  tree = react.render(ChartFenceCard, props);
  assert.equal(findFullscreenModal(tree).props.open, false);

  // Cleanup removes listener
  for (const cleanup of cleanups) cleanup();
  assert.equal(listeners.has('keydown'), false);

  // Re-open and verify backdrop click closes it while inner click does not
  findByMarker(tree, 'open-fullscreen').props.onClick();
  tree = react.render(ChartFenceCard, props);
  const reopenedModal = react.render(
    findFullscreenModal(tree).type,
    findFullscreenModal(tree).props
  );
  reopenedModal.props.onClick({ target: 'inner', currentTarget: 'backdrop' });
  tree = react.render(ChartFenceCard, props);
  assert.equal(findFullscreenModal(tree).props.open, true);

  reopenedModal.props.onClick({ target: 'backdrop', currentTarget: 'backdrop' });
  tree = react.render(ChartFenceCard, props);
  assert.equal(findFullscreenModal(tree).props.open, false);
});

test('export buttons produce real offscreen SVG and 2x PNG downloads with sanitized filenames', async () => {
  const downloads = [];
  const createdBlobs = [];
  const revokedUrls = [];

  const fakeDoc = {
    ...createFakeDocument({ dark: true }),
    createElement(tag) {
      if (tag === 'canvas') {
        return {
          getContext: () => ({
            font: '',
            measureText: (text) => ({ width: String(text).length * 7 }),
          }),
        };
      }
      assert.equal(tag, 'a');
      const el = {
        tag,
        href: '',
        download: '',
        style: {},
        clicked: false,
        removed: false,
        click() {
          this.clicked = true;
          downloads.push({ href: this.href, download: this.download });
        },
        remove() {
          this.removed = true;
        },
      };
      return el;
    },
  };
  fakeDoc.body.appendChild = () => {};

  class FakeBlob {
    constructor(parts, opts) {
      this.parts = parts;
      this.type = opts?.type;
      createdBlobs.push(this);
    }
  }

  const fakeURL = {
    createObjectURL(blob) {
      return `blob:mock/${createdBlobs.indexOf(blob)}`;
    },
    revokeObjectURL(url) {
      revokedUrls.push(url);
    },
  };

  const { ChartFenceCard, react } = await setup({
    globals: {
      document: fakeDoc,
      setTimeout,
      clearTimeout,
      Blob: FakeBlob,
      URL: fakeURL,
    },
  });

  const props = {
    lang: 'chart',
    code: JSON.stringify(SAMPLE_SPEC),
    streaming: false,
    children: null,
  };

  const tree = react.render(ChartFenceCard, props);

  // 1. Export SVG (uses real echarts SVGRenderer in SSR mode)
  findByMarker(tree, 'export-svg').props.onClick();
  assert.equal(createdBlobs.length, 1);
  assert.equal(createdBlobs[0].type, 'image/svg+xml;charset=utf-8');
  const svgContent = String(createdBlobs[0].parts[0]);
  assert.ok(svgContent.startsWith('<svg'), 'exported SVG should start with <svg');
  assert.ok(svgContent.includes('Q1 Revenue / 2026'), 'exported SVG should include chart title');
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].download, 'Q1_Revenue_2026.svg');
  assert.deepEqual(revokedUrls, ['blob:mock/0']);

  // 2. Export PNG (uses chart instance passed via ChartView onChartReady)
  let capturedPngOpts = null;
  const fakeChartInstance = {
    getDataURL(opts) {
      capturedPngOpts = opts;
      return 'data:image/png;base64,FAKE_PNG_DATA';
    },
  };
  findChartView(tree).props.onChartReady(fakeChartInstance);
  findByMarker(tree, 'export-png').props.onClick();

  assert.equal(downloads.length, 2);
  assert.equal(downloads[1].download, 'Q1_Revenue_2026.png');
  assert.equal(downloads[1].href, 'data:image/png;base64,FAKE_PNG_DATA');
  assert.deepEqual(JSON.parse(JSON.stringify(capturedPngOpts)), {
    type: 'png',
    pixelRatio: 2,
    backgroundColor: '#111827',
  });
});

test('host theme service overrides DOM fallback and subscribes to theme/change events', async () => {
  // DOM says light, but host ctx.theme says dark
  const bundle = await loadClientBundle({
    globals: { document: createFakeDocument({ dark: false }) },
  });

  let currentScheme = 'dark';
  const themeListeners = [];
  const registrations = [];

  bundle.exportsObj.apply({
    slots: {
      inject(slotName, factory) {
        assert.equal(slotName, SLOT_NAME);
        factory();
      },
      register(descriptor, component) {
        registrations.push({ descriptor, component });
        return () => {};
      },
    },
    theme: {
      getTheme: () => ({ active: { colorScheme: currentScheme } }),
    },
    on(event, listener) {
      if (event === 'theme/change') {
        themeListeners.push(listener);
      }
      return () => {};
    },
  });

  const ChartFenceCard = registrations[0].component;
  const props = {
    lang: 'chart',
    code: JSON.stringify(SAMPLE_SPEC),
    streaming: false,
    children: null,
  };

  let tree = bundle.react.render(ChartFenceCard, props);
  assert.equal(findChartView(tree).props.theme, 'dark');

  // Switch host theme to light and notify
  currentScheme = 'light';
  for (const listener of themeListeners) listener();
  tree = bundle.react.render(ChartFenceCard, props);
  assert.equal(findChartView(tree).props.theme, 'light');
});
