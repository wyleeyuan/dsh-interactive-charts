/**
 * 测试辅助:在 `vm` 沙箱里加载构建产物 `dist/client/client.js` 并驱动其中的组件。
 *
 * 沙箱模拟插件运行所需的最小浏览器环境。bundle 内联了 echarts / zrender,
 * 其模块作用域会做环境探测(读取 `navigator.userAgent`),所以 `navigator` 必须存在;
 * 真实浏览器里它天然存在,而沙箱里的 `window` 是裸对象,缺 `navigator` 会让探测抛 ReferenceError。
 *
 * 组件以"无渲染器"方式直接求值:调用组件函数得到元素树 `{ type, props }`,
 * hook 由 `createFakeReact()` 提供可控实现,effect 需由测试显式 flush。
 */

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import vm from 'node:vm';

const rootDir = resolve(import.meta.dirname, '..', '..');
export const SLOT_NAME = 'conversation.chat.markdown.fence';

/**
 * 构造一个最小但"自洽"的 `document`,可指定 `<body>` 是否带深色标记。
 *
 * 沙箱里一旦出现 `document`,内联的 zrender 会无条件读取 `document.documentElement.style`
 * 和 `.lang`(它只用 `typeof document` 做判断,没有可选链),所以这些字段必须一并提供——
 * 真实浏览器里它们本来就存在,这是补全环境而非偏离。
 */
export function createFakeDocument({ dark = false } = {}) {
  return {
    documentElement: { style: {}, lang: 'en' },
    body: {
      hasAttribute: (name) => dark && name === 'data-ds-dark-theme',
    },
  };
}

/**
 * 假 React。同一实例贯穿多次渲染,以便 `useState` / `useRef` 保持状态。
 * `render()` 会在每次调用组件前重置 hook 游标。
 */
export function createFakeReact() {
  const defaultStore = { values: [], refs: [] };
  const componentStores = new Map();
  let activeStore = defaultStore;
  let lastStore = defaultStore;
  let pending = [];
  let valueCursor = 0;
  let refCursor = 0;

  function getStore(component) {
    let store = componentStores.get(component);
    if (!store) {
      store = { values: [], refs: [] };
      componentStores.set(component, store);
    }
    return store;
  }

  const react = {
    Fragment: Symbol('Fragment'),
    useState(initial) {
      const store = activeStore;
      const index = valueCursor++;
      if (!(index in store.values)) {
        store.values[index] = typeof initial === 'function' ? initial() : initial;
      }
      return [
        store.values[index],
        (next) => {
          store.values[index] = typeof next === 'function' ? next(store.values[index]) : next;
        },
      ];
    },
    useMemo: (factory) => factory(),
    useCallback: (callback) => callback,
    useRef(initial) {
      const store = activeStore;
      const index = refCursor++;
      if (!(index in store.refs)) store.refs[index] = { current: initial };
      return store.refs[index];
    },
    useEffect(effect) {
      pending.push(effect);
    },
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
    /** 本轮渲染收集到的 effect(尚未执行)。 */
    pendingEffects: () => pending.slice(),
    /** 按注册顺序执行本轮收集的 effect,返回 cleanup 列表。 */
    flushEffects() {
      const effects = pending;
      pending = [];
      const cleanups = [];
      for (const effect of effects) {
        const cleanup = effect();
        if (typeof cleanup === 'function') cleanups.push(cleanup);
      }
      return cleanups;
    },
    /** 调用组件函数并返回元素树(按组件隔离 hook 状态并重置游标)。 */
    render(component, props) {
      const prevStore = activeStore;
      activeStore = getStore(component);
      lastStore = activeStore;
      valueCursor = 0;
      refCursor = 0;
      pending = [];
      try {
        return component(props);
      } finally {
        activeStore = prevStore;
      }
    },
    /** 最近一次 render 的组件中第 `index` 个 useRef 返回的对象。 */
    refAt(index) {
      return lastStore.refs[index];
    },
    /** 最近一次 render 的组件当前 state 值快照。 */
    stateValues() {
      return lastStore.values.slice();
    },
  };
  return react;
}

/** 加载 client bundle 并返回其导出,同时暴露假 React 以便驱动组件。 */
export async function loadClientBundle(options = {}) {
  const bundleCode = await readFile(resolve(rootDir, 'dist', 'client', 'client.js'), 'utf8');
  const react = createFakeReact();
  const element = (type, props) => ({ type, props });
  const jsxRuntime = { Fragment: react.Fragment, jsx: element, jsxs: element };
  const loaded = [];

  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(entry) {
          loaded.push(entry);
        },
      },
    },
    navigator: { userAgent: 'node-test', platform: 'test', language: 'en' },
    console,
    Symbol,
    ...options.globals,
  };
  sandbox.globalThis = sandbox;

  vm.runInNewContext(bundleCode, sandbox);
  assert.equal(loaded.length, 1, 'client bundle should call window.__ModuleLoader__.load once');
  const entry = loaded[0];
  assert.equal(entry.id, 'dsh-interactive-charts');

  const requestedModules = [];
  const exportsObj = entry.factory((specifier) => {
    requestedModules.push(specifier);
    if (specifier === 'react') return react;
    if (specifier === 'react/jsx-runtime') return jsxRuntime;
    throw new Error(`Unexpected external require: ${specifier}`);
  });

  /** 用假 ctx 执行 `apply`,返回槽位注册项。 */
  function applyWithFakeSlots() {
    const registrations = [];
    exportsObj.apply({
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
    });
    return registrations;
  }

  return { exportsObj, requestedModules, react, applyWithFakeSlots, sandbox };
}

function childrenOf(node) {
  const children = node.props?.children;
  if (children === undefined || children === null) return [];
  return Array.isArray(children) ? children : [children];
}

/** 先序遍历元素树(支持 JSX `.map()` 产生的嵌套数组),对每个元素调用 `visit`;`visit` 返回 true 时提前终止。 */
export function walk(tree, visit) {
  if (tree === null || typeof tree !== 'object') return false;
  if (Array.isArray(tree)) {
    for (const item of tree) {
      if (walk(item, visit)) return true;
    }
    return false;
  }
  if (visit(tree)) return true;
  for (const child of childrenOf(tree)) {
    if (child !== null && typeof child === 'object') {
      if (walk(child, visit)) return true;
    }
  }
  return false;
}

/** 深度优先查找第一个满足条件的元素。 */
export function findElement(tree, predicate) {
  let found = null;
  walk(tree, (node) => {
    if (predicate(node)) {
      found = node;
      return true;
    }
    return false;
  });
  return found;
}

/** 查找第一个 `type` 严格等于 `componentType` 的元素。 */
export const findByType = (tree, componentType) => findElement(tree, (node) => node.type === componentType);

/** 查找第一个 `data-dsh-interactive-charts` 等于 `marker` 的宿主元素。 */
export const findByMarker = (tree, marker) =>
  findElement(tree, (node) => node.props?.['data-dsh-interactive-charts'] === marker);

/** 收集所有 `data-dsh-interactive-charts` 标记值(先序)。 */
export function collectMarkers(tree) {
  const markers = [];
  walk(tree, (node) => {
    const value = node.props?.['data-dsh-interactive-charts'];
    if (value !== undefined) markers.push(value);
  });
  return markers;
}
