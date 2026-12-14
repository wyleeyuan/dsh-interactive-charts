import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';

const rootDir = resolve(import.meta.dirname, '..');

const schema = await import(resolve(rootDir, 'dist/schema/index.js'));
const { parseChartSpec, sanitizeChartSpec, ChartSpecParseError, CHART_TYPES, CHART_SPEC_LIMITS } = schema;

/** 每次调用返回全新对象,避免测试间共享可变引用。 */
function makeMinimalSpec() {
  return { type: 'bar', series: [{ name: 'A', data: [1, 2, 3] }] };
}

function assertOk(result) {
  assert.equal(result.ok, true, `expected ok result, got ${JSON.stringify(result)}`);
  return result.spec;
}

function assertErr(result, stage) {
  assert.equal(result.ok, false, `expected error result, got ${JSON.stringify(result)}`);
  assert.ok(result.error instanceof ChartSpecParseError);
  assert.equal(result.error.name, 'ChartSpecParseError');
  if (stage !== undefined) assert.equal(result.error.stage, stage);
}

test('protocol metadata exports chart types and limits', () => {
  assert.deepEqual([...CHART_TYPES], ['bar', 'line', 'area', 'pie']);
  assert.equal(CHART_SPEC_LIMITS.maxSeries, 24);
  assert.equal(CHART_SPEC_LIMITS.maxDataPoints, 2400);
  assert.equal(CHART_SPEC_LIMITS.maxStringLength, 200);
});

test('parseChartSpec accepts minimal and full valid specs', () => {
  const minimal = assertOk(parseChartSpec(JSON.stringify(makeMinimalSpec())));
  assert.deepEqual(minimal, makeMinimalSpec());

  const full = assertOk(
    parseChartSpec(
      JSON.stringify({
        type: 'line',
        title: 'Revenue',
        subtitle: 'FY2026',
        xAxis: ['Q1', 'Q2'],
        unit: 'M USD',
        stacked: true,
        series: [
          { name: 'Hardware', data: [1.5, 2] },
          { name: 'Software', data: [3, 4.5] },
        ],
      })
    )
  );
  assert.equal(full.type, 'line');
  assert.equal(full.title, 'Revenue');
  assert.equal(full.subtitle, 'FY2026');
  assert.deepEqual(full.xAxis, ['Q1', 'Q2']);
  assert.equal(full.unit, 'M USD');
  assert.equal(full.stacked, true);
  assert.equal(full.series.length, 2);
});

test('parseChartSpec rejects malformed JSON with json stage', () => {
  assertErr(parseChartSpec('{not valid json'), 'json');
  assertErr(parseChartSpec('{"type":"bar"'), 'json');
  assertErr(parseChartSpec(''), 'json');
});

test('parseChartSpec rejects non-object JSON payloads with shape stage', () => {
  for (const raw of ['"string"', '[1,2,3]', 'null', '42', 'true']) {
    assertErr(parseChartSpec(raw), 'shape');
  }
});

test('parseChartSpec rejects invalid type enum or missing/empty series', () => {
  assertErr(parseChartSpec(JSON.stringify({ type: 'scatter', series: makeMinimalSpec().series })), 'shape');
  assertErr(parseChartSpec(JSON.stringify({ series: makeMinimalSpec().series })), 'shape');
  assertErr(parseChartSpec(JSON.stringify({ type: 'bar' })), 'shape');
  assertErr(parseChartSpec(JSON.stringify({ type: 'bar', series: [] })), 'shape');
  assertErr(parseChartSpec(JSON.stringify({ type: 'bar', series: 'not-array' })), 'shape');
});

test('sanitizeChartSpec drops unknown top-level fields silently', () => {
  const spec = assertOk(
    parseChartSpec(
      JSON.stringify({
        ...makeMinimalSpec(),
        color: ['#f00'],
        tooltip: { trigger: 'axis' },
        grid: {},
        animation: false,
      })
    )
  );
  assert.deepEqual(spec, makeMinimalSpec());
});

test('sanitizeChartSpec drops unknown nested fields inside series items', () => {
  const spec = assertOk(
    parseChartSpec(
      JSON.stringify({
        type: 'pie',
        series: [{ name: 'A', data: [1, 2], itemStyle: { color: 'red' }, stack: 'total' }],
      })
    )
  );
  assert.deepEqual(spec, { type: 'pie', series: [{ name: 'A', data: [1, 2] }] });
});

test('sanitizeChartSpec treats mistyped optional fields as missing', () => {
  const spec = assertOk(
    parseChartSpec(
      JSON.stringify({
        type: 'area',
        title: 123,
        subtitle: null,
        unit: ['kg'],
        stacked: 'yes',
        xAxis: 'Jan,Feb',
        series: makeMinimalSpec().series,
      })
    )
  );
  assert.deepEqual(spec, { type: 'area', series: makeMinimalSpec().series });
});

test('sanitizeChartSpec filters non-finite and non-number data points', () => {
  const spec = assertOk(
    parseChartSpec(
      JSON.stringify({
        type: 'bar',
        series: [{ name: 'A', data: [1, '2', null, NaN, Infinity, -Infinity, 3, true] }],
      })
    )
  );
  assert.deepEqual(spec.series[0].data, [1, 3]);
});

test('sanitizeChartSpec rejects series item without valid name or data', () => {
  // data all filtered out -> series illegal
  assertErr(
    parseChartSpec(JSON.stringify({ type: 'bar', series: [{ name: 'A', data: ['x', null] }] })),
    'shape'
  );
  // missing name -> series illegal
  assertErr(parseChartSpec(JSON.stringify({ type: 'bar', series: [{ data: [1] }] })), 'shape');
  // missing data -> series illegal
  assertErr(parseChartSpec(JSON.stringify({ type: 'bar', series: [{ name: 'A' }] })), 'shape');
  // non-object series entries skipped, but one valid series survives
  const spec = assertOk(
    parseChartSpec(JSON.stringify({ type: 'bar', series: ['junk', { name: 'A', data: [1] }, null] }))
  );
  assert.deepEqual(spec.series, [{ name: 'A', data: [1] }]);
});

test('sanitizeChartSpec filters non-string xAxis entries and drops non-array xAxis', () => {
  const mixed = assertOk(
    parseChartSpec(
      JSON.stringify({ type: 'line', xAxis: ['Jan', 42, null, 'Feb'], series: makeMinimalSpec().series })
    )
  );
  assert.deepEqual(mixed.xAxis, ['Jan', 'Feb']);

  const allInvalid = assertOk(
    parseChartSpec(JSON.stringify({ type: 'line', xAxis: [1, 2], series: makeMinimalSpec().series }))
  );
  assert.equal('xAxis' in allInvalid, false);
});

test('sanitizeChartSpec truncates over-limit series count, data points and strings', () => {
  const overLimitSeries = Array.from({ length: 30 }, (_, i) => ({ name: `S${i}`, data: [1] }));
  const spec = assertOk(
    parseChartSpec(JSON.stringify({ type: 'bar', series: overLimitSeries }))
  );
  assert.equal(spec.series.length, CHART_SPEC_LIMITS.maxSeries);

  const bigData = Array.from({ length: 3000 }, (_, i) => i);
  const dataSpec = assertOk(
    parseChartSpec(JSON.stringify({ type: 'line', series: [{ name: 'A', data: bigData }] }))
  );
  assert.equal(dataSpec.series[0].data.length, CHART_SPEC_LIMITS.maxDataPoints);
  assert.deepEqual(dataSpec.series[0].data.slice(0, 3), [0, 1, 2]);

  const longTitle = 'x'.repeat(500);
  const titleSpec = assertOk(
    parseChartSpec(JSON.stringify({ type: 'bar', title: longTitle, series: makeMinimalSpec().series }))
  );
  assert.equal(titleSpec.title.length, CHART_SPEC_LIMITS.maxStringLength);
});

// 上限必须按「清洗后仍合法的系列」计数,而不是先截断再清洗。
// Step 10 发布检查时发现:原来的写法先截到 24 个再清洗,前 24 个里的非法系列会占掉名额,
// 后面的合法系列被挡在外面;前 24 个全非法时整张图被拒绝,而模型其实给了可画的数据。
test('the series limit counts only valid series, so invalid ones do not push valid ones out', () => {
  const invalid = () => ({ data: [1] }); // 缺 name,清洗后非法
  const valid = (i) => ({ name: `S${i}`, data: [i] });

  // 上限之内:非法的被剔除,合法的全部保留(修复前后一致,作为对照)。
  const withinLimit = assertOk(
    parseChartSpec(JSON.stringify({ type: 'bar', series: [invalid(), valid(1), invalid(), valid(2)] }))
  );
  assert.deepEqual(withinLimit.series.map((s) => s.name), ['S1', 'S2']);

  // 超过上限但合法的不足上限:非法系列不占名额,10 个合法的都应保留。
  const notFull = assertOk(
    parseChartSpec(
      JSON.stringify({ type: 'bar', series: [...Array(20).fill(invalid()), ...Array.from({ length: 10 }, (_, i) => valid(i))] })
    )
  );
  assert.equal(notFull.series.length, 10, 'invalid series must not consume the quota');

  // 极端情况:前 24 个全非法。修复前这里是 stage=shape 的拒绝,可画的 5 个系列被切掉。
  const recovered = assertOk(
    parseChartSpec(
      JSON.stringify({ type: 'bar', series: [...Array(30).fill(invalid()), ...Array.from({ length: 5 }, (_, i) => valid(i))] })
    )
  );
  assert.deepEqual(recovered.series.map((s) => s.name), ['S0', 'S1', 'S2', 'S3', 'S4']);

  // 合法的确实超过上限时仍然截断,且保留的是前 24 个合法的。
  const full = assertOk(
    parseChartSpec(
      JSON.stringify({ type: 'bar', series: [invalid(), ...Array.from({ length: 30 }, (_, i) => valid(i))] })
    )
  );
  assert.equal(full.series.length, CHART_SPEC_LIMITS.maxSeries);
  assert.deepEqual(full.series.slice(-1).map((s) => s.name), [`S${CHART_SPEC_LIMITS.maxSeries - 1}`]);

  // 全部非法时依然整体拒绝,这条没有变。
  assert.equal(parseChartSpec(JSON.stringify({ type: 'bar', series: [invalid(), invalid()] })).ok, false);
});

test('sanitizeChartSpec defends against prototype pollution keys', () => {
  // JSON.parse path: "__proto__" becomes a plain own property (no pollution possible),
  // but the sanitizer must still drop it from output.
  const spec = assertOk(
    parseChartSpec(
      JSON.stringify({
        type: 'bar',
        __proto__: { polluted: true },
        series: [{ name: 'A', data: [1], __proto__: { polluted: true } }],
      })
    )
  );
  assert.equal('polluted' in spec, false);
  assert.equal(Object.prototype.hasOwnProperty.call(spec, '__proto__'), false);
  assert.equal('polluted' in spec.series[0], false);
  assert.deepEqual(spec, { type: 'bar', series: [{ name: 'A', data: [1] }] });

  // Direct object path: literal __proto__ assignment DOES pollute on parse;
  // sanitizer must not copy it and must not merge its contents.
  const malicious = JSON.parse('{"type":"bar","series":[{"name":"A","data":[1]}],"__proto__":{"polluted":true}}');
  const sanitized = sanitizeChartSpec(malicious);
  assert.ok(sanitized !== null);
  assert.equal('polluted' in {}, false);
  assert.deepEqual(sanitized, { type: 'bar', series: [{ name: 'A', data: [1] }] });

  // constructor / prototype key names are dropped too
  const ctorSpec = assertOk(
    parseChartSpec(
      JSON.stringify({
        type: 'bar',
        constructor: { polluted: true },
        prototype: { polluted: true },
        series: makeMinimalSpec().series,
      })
    )
  );
  assert.deepEqual(ctorSpec, { type: 'bar', series: [{ name: 'A', data: [1, 2, 3] }] });
});

test('sanitizeChartSpec returns deep copies sharing no references with input', () => {
  const input = { type: 'bar', xAxis: ['a', 'b'], series: [{ name: 'A', data: [1, 2] }] };
  const spec = sanitizeChartSpec(input);
  assert.ok(spec !== null);

  input.series[0].data.push(999);
  input.series[0].name = 'mutated';
  input.xAxis.push('c');
  input.type = 'line';

  assert.deepEqual(spec, { type: 'bar', xAxis: ['a', 'b'], series: [{ name: 'A', data: [1, 2] }] });
  assert.notEqual(spec.series, input.series);
  assert.notEqual(spec.series[0], input.series[0]);
  assert.notEqual(spec.series[0].data, input.series[0].data);
});

test('parseChartSpec never throws for adversarial inputs', () => {
  const cases = [
    '',
    '   ',
    'undefined',
    '{"type":',
    JSON.stringify({ type: { nested: 'object' }, series: [{ name: 'A', data: [1] }] }),
    JSON.stringify({ type: 'bar', series: { 0: { name: 'A', data: [1] } } }),
    JSON.stringify({ type: 'bar', series: [{ name: { deep: 'object' }, data: [1] }] }),
    JSON.stringify({ type: 'bar', series: [{ name: 'A', data: { 0: 1 } }] }),
  ];
  for (const raw of cases) {
    let result;
    assert.doesNotThrow(() => {
      result = parseChartSpec(raw);
    });
    assert.ok(result.ok === true || result.ok === false);
  }
});

test('sanitizeChartSpec drops empty-string labels but keeps whitespace-only ones', () => {
  const spec = assertOk(
    parseChartSpec(
      JSON.stringify({ type: 'bar', title: '', xAxis: ['', ' ', 'Jan'], series: makeMinimalSpec().series })
    )
  );
  assert.equal('title' in spec, false);
  assert.deepEqual(spec.xAxis, [' ', 'Jan']);
});
