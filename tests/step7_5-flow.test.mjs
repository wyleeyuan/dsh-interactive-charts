import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { loadClientBundle, walk } from './helpers/client-bundle.mjs';

const rootDir = resolve(import.meta.dirname, '..');
const schema = await import(resolve(rootDir, 'dist/schema/index.js'));
const host = await import(resolve(rootDir, 'dist/host/index.js'));

const SAMPLE_FLOW = {
  title: 'Transformer 注意力计算流程',
  subtitle: 'Scaled Dot-Product Attention',
  direction: 'LR',
  nodes: [
    {
      id: 'qkv',
      label: '线性投影 Q/K/V',
      summary: '生成查询与键值向量',
      detail: '将输入词向量分别乘以权重矩阵，得到 Query、Key 和 Value 三个表示。',
      kind: 'start',
    },
    {
      id: 'score',
      label: '点积与缩放',
      summary: 'Q · K^T / √d_k',
      detail: '计算相关性分数并除以维度平方根，防止 Softmax 梯度饱和。',
      kind: 'process',
    },
    {
      id: 'softmax',
      label: 'Softmax 归一化',
      summary: '转为注意力权重',
      detail: '将分数归一化为和为 1 的概率分布，突出当前最相关的上下文。',
      kind: 'highlight',
    },
    {
      id: 'out',
      label: '加权求和输出',
      summary: 'Weights × V',
      detail: '用注意力权重对 Value 加权汇总，得到融合上下文的新表示。',
      kind: 'end',
    },
  ],
  edges: [
    { from: 'qkv', to: 'score', label: 'Q, K' },
    { from: 'score', to: 'softmax', label: 'Scores' },
    { from: 'softmax', to: 'out', label: 'Weights' },
  ],
  steps: [
    {
      title: '生成 Q/K/V',
      description: '第一步先把输入表示投影到三个子空间。',
      nodes: ['qkv'],
    },
    {
      title: '计算相似度并归一化',
      description: '用缩放点积衡量相关度，再通过 Softmax 变成权重。',
      nodes: ['score', 'softmax'],
    },
    {
      title: '汇聚上下文信息',
      description: '最后按权重加权求和 Value 得到输出。',
      nodes: ['softmax', 'out'],
    },
  ],
};

function findByAttr(tree, attr, value) {
  let found = null;
  walk(tree, (node) => {
    if (!found && node?.props?.[attr] === value) {
      found = node;
    }
  });
  return found;
}

function collectText(tree) {
  const chunks = [];
  const visit = (node) => {
    if (typeof node === 'string' || typeof node === 'number') {
      chunks.push(String(node));
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (node && typeof node === 'object' && node.props && 'children' in node.props) {
      visit(node.props.children);
    }
  };
  visit(tree);
  return chunks.join('');
}

test('parseFlowSpec validates, whitelists fields, filters invalid edges and handles cycles', () => {
  const raw = JSON.stringify({
    title: '重试机制',
    color: '#ff0000',
    nodes: [
      { id: 'send', label: '发送请求', kind: 'start', style: 'bad' },
      { id: 'send', label: '重复 ID 应被忽略' },
      { id: 'check', label: '响应成功?', kind: 'decision' },
      { id: 'ok', label: '完成', kind: 'end' },
    ],
    edges: [
      { from: 'send', to: 'check' },
      { from: 'check', to: 'ok', label: '是' },
      { from: 'check', to: 'send', label: '重试' },
      { from: 'check', to: 'missing', label: '无效目标' },
      { from: 'send', to: 'send', label: '自环' },
    ],
  });

  const parsed = schema.parseFlowSpec(raw);
  assert.equal(parsed.ok, true);
  assert.equal('color' in parsed.spec, false);
  assert.equal(parsed.spec.nodes.length, 3);
  assert.equal('style' in parsed.spec.nodes[0], false);
  assert.equal(parsed.spec.edges.length, 3);
  assert.equal(parsed.spec.direction, 'LR');

  const walkthrough = schema.buildFlowWalkthrough(parsed.spec);
  assert.equal(walkthrough.length, 3);
  assert.match(walkthrough[0].title, /发送请求/);

  const layout = schema.layoutFlowSpec(parsed.spec, 'LR');
  assert.equal(layout.nodes.length, 3);
  assert.equal(layout.edges.length, 3);
  assert.equal(layout.edges.filter((e) => e.isBackEdge).length, 1);
  assert.ok(layout.width > 400);
  assert.ok(layout.height > 120);
});

test('parseFlowSpec rejects invalid JSON or fewer than 2 valid nodes', () => {
  assert.equal(schema.parseFlowSpec('{bad json').ok, false);
  assert.equal(schema.parseFlowSpec(JSON.stringify({ nodes: [{ id: 'only', label: '一个' }] })).ok, false);
});

test('layoutFlowSpec supports both LR and TB directions and renderFlowToSvgString generates valid SVG', () => {
  const parsed = schema.parseFlowSpec(JSON.stringify(SAMPLE_FLOW));
  assert.equal(parsed.ok, true);

  const lr = schema.layoutFlowSpec(parsed.spec, 'LR');
  const tb = schema.layoutFlowSpec(parsed.spec, 'TB');
  assert.ok(lr.width > lr.height);
  assert.ok(tb.height > tb.width);

  const svgLight = schema.renderFlowToSvgString(parsed.spec, { theme: 'light', includeTitle: true });
  const svgDark = schema.renderFlowToSvgString(parsed.spec, { theme: 'dark', includeTitle: true });
  assert.ok(svgLight.startsWith('<svg '));
  assert.ok(svgLight.includes('Transformer 注意力计算流程'));
  assert.ok(svgLight.includes('线性投影 Q/K/V'));
  assert.ok(svgDark.includes('#111827'));
});

test('FlowFenceCard supports streaming, node click detail, walkthrough stepping, direction switch, source & fullscreen', async () => {
  const { applyWithFakeSlots, react } = await loadClientBundle();
  const registrations = applyWithFakeSlots();
  const flowReg = registrations.find((r) => r.descriptor.key === 'flow');
  assert.ok(flowReg, 'should register flow fence');
  const FlowFenceCard = flowReg.component;
  const code = JSON.stringify(SAMPLE_FLOW);

  const findFlowView = (tree) => {
    let found = null;
    walk(tree, (node) => {
      if (!found && typeof node?.type === 'function' && node.props?.spec && 'onSelectNode' in node.props) {
        found = node;
      }
    });
    return found;
  };

  const findModal = (tree) => {
    let found = null;
    walk(tree, (node) => {
      if (!found && typeof node?.type === 'function' && typeof node.props?.onClose === 'function' && 'open' in node.props) {
        found = node;
      }
    });
    return found;
  };

  // 1. Streaming skeleton
  const streamingTree = react.render(FlowFenceCard, {
    lang: 'flow',
    code: '{"nodes":[',
    streaming: true,
    children: 'FALLBACK',
  });
  assert.equal(streamingTree.props['data-dsh-interactive-flow'], 'streaming');

  // 2. Invalid JSON falls back losslessly
  const fallbackTree = react.render(FlowFenceCard, {
    lang: 'flow',
    code: '{invalid',
    streaming: false,
    children: 'FALLBACK',
  });
  assert.equal(fallbackTree, 'FALLBACK');

  // 3. Ready state renders interactive FlowView & hint bar
  const props = { lang: 'flow', code, streaming: false, children: 'RAW_SOURCE' };
  let tree = react.render(FlowFenceCard, props);
  assert.equal(tree.props['data-dsh-interactive-flow'], 'ready');
  assert.ok(findByAttr(tree, 'data-dsh-interactive-flow', 'hint-bar'));

  // 4. Render FlowView and click a node to inspect its conceptual explanation
  const flowViewEl = findFlowView(tree);
  assert.ok(flowViewEl, 'should mount FlowView');
  const flowViewTree = react.render(flowViewEl.type, flowViewEl.props);
  const scoreNode = findByAttr(flowViewTree, 'data-dsh-interactive-flow', 'node-score');
  assert.ok(scoreNode);
  scoreNode.props.onClick();

  tree = react.render(FlowFenceCard, props);
  const detailBar = findByAttr(tree, 'data-dsh-interactive-flow', 'node-detail');
  assert.ok(detailBar);
  assert.match(collectText(detailBar), /防止 Softmax 梯度饱和/);

  // 5. Enter step-by-step walkthrough and advance step
  const toggleWalkthrough = findByAttr(tree, 'data-dsh-interactive-flow', 'toggle-walkthrough');
  toggleWalkthrough.props.onClick();
  tree = react.render(FlowFenceCard, props);
  let walkthroughBar = findByAttr(tree, 'data-dsh-interactive-flow', 'walkthrough-bar');
  assert.ok(walkthroughBar);
  assert.match(collectText(walkthroughBar), /步骤 1 \/ 3/);

  const nextBtn = findByAttr(tree, 'data-dsh-interactive-flow', 'step-next');
  nextBtn.props.onClick();
  tree = react.render(FlowFenceCard, props);
  walkthroughBar = findByAttr(tree, 'data-dsh-interactive-flow', 'walkthrough-bar');
  assert.match(collectText(walkthroughBar), /步骤 2 \/ 3/);
  assert.match(collectText(walkthroughBar), /计算相似度并归一化/);

  // 6. Switch layout direction LR -> TB locally
  const tbBtn = findByAttr(tree, 'data-dsh-interactive-flow', 'dir-TB');
  tbBtn.props.onClick();
  tree = react.render(FlowFenceCard, props);
  assert.equal(findByAttr(tree, 'data-dsh-interactive-flow', 'dir-TB').props['aria-pressed'], true);
  assert.equal(findFlowView(tree).props.direction, 'TB');

  // 7. Toggle source view & fullscreen modal
  const sourceBtn = findByAttr(tree, 'data-dsh-interactive-flow', 'toggle-source');
  sourceBtn.props.onClick();
  tree = react.render(FlowFenceCard, props);
  assert.match(collectText(tree), /RAW_SOURCE/);

  const openFsBtn = findByAttr(tree, 'data-dsh-interactive-charts', 'open-fullscreen');
  openFsBtn.props.onClick();
  tree = react.render(FlowFenceCard, props);
  const modalEl = findModal(tree);
  assert.equal(modalEl.props.open, true);
  const modalTree = react.render(modalEl.type, modalEl.props);
  assert.equal(modalTree.props['data-dsh-interactive-charts'], 'fullscreen-modal');
});

test('host system prompt includes a valid flow example that passes parseFlowSpec', () => {
  const sections = [];
  host.apply({
    systemPrompt: {
      section(section) {
        sections.push(section);
        return () => {};
      },
    },
  });
  assert.equal(sections.length, 1);
  const { text } = sections[0];
  assert.equal(text.includes('{{'), false);

  const flowExamples = [...text.matchAll(/```flow\n([\s\S]*?)\n```/g)];
  assert.equal(flowExamples.length, 1, 'prompt should include exactly one flow example');
  const parsed = schema.parseFlowSpec(flowExamples[0][1]);
  assert.equal(parsed.ok, true, 'flow example must pass parseFlowSpec');
  assert.ok(parsed.spec.nodes.length >= 4);
  assert.ok((parsed.spec.steps?.length ?? 0) >= 2);
});
