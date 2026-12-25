const assert = require('assert');
const f = require('../docs/jsonfix.js');

let n = 0;
function ok(name, fn) { fn(); n++; console.log('ok ' + n + ' - ' + name); }

const SAMPLE = "Here is the JSON you asked for:\n\n```json\n{\n  'name': 'Cedar Studio',\n  'plan': 'pro',\n  'seats': 3,\n  'active': True,\n  'notes': None,   // no notes yet\n  'tags': ['a', 'b',],\n}\n```\n\nLet me know if you need anything else!";

ok('sample repairs without error', () => assert.strictEqual(f.repair(SAMPLE).ok, true));
ok('sample gives the right object', () => {
  const v = f.repair(SAMPLE).value;
  assert.deepStrictEqual(v, { name: 'Cedar Studio', plan: 'pro', seats: 3, active: true, notes: null, tags: ['a', 'b'] });
});
ok('sample reports the code fence', () => assert.ok(f.repair(SAMPLE).repairs.find(r => r.kind === 'fence')));
ok('sample reports the prose around it', () => assert.ok(f.repair(SAMPLE).repairs.find(r => r.kind === 'prose')));
ok('sample counts the single-quoted strings', () => {
  const r = f.repair(SAMPLE).repairs.find(x => x.kind === 'single-quotes');
  assert.strictEqual(r.count, 10);
});
ok('sample reports the python literals', () => {
  const r = f.repair(SAMPLE).repairs.find(x => x.kind === 'python-literals');
  assert.strictEqual(r.count, 2);
});
ok('sample reports the comment', () => assert.strictEqual(f.repair(SAMPLE).repairs.find(x => x.kind === 'comments').count, 1));
ok('sample reports the trailing comma', () => assert.strictEqual(f.repair(SAMPLE).repairs.find(x => x.kind === 'trailing-commas').count, 2));

ok('clean JSON is left alone', () => {
  const r = f.repair('{"a": 1, "b": [1, 2]}');
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.repairs, []);
  assert.strictEqual(r.changed, false);
});

ok('bare keys get quoted', () => {
  const r = f.repair('{name: "Cedar Studio", seats: 3}');
  assert.deepStrictEqual(r.value, { name: 'Cedar Studio', seats: 3 });
  assert.strictEqual(r.repairs.find(x => x.kind === 'bare-keys').count, 2);
});

ok('curly quotes are straightened', () => {
  const r = f.repair('{\u201cname\u201d: \u201cCedar\u201d}');
  assert.deepStrictEqual(r.value, { name: 'Cedar' });
});

ok('a quote inside a string survives', () => {
  const r = f.repair('{"quote": "he said \\"hi\\""}');
  assert.deepStrictEqual(r.value, { quote: 'he said "hi"' });
});

ok('an apostrophe inside single quotes is kept', () => {
  const r = f.repair("{'note': 'it\\'s fine'}");
  assert.deepStrictEqual(r.value, { note: "it's fine" });
});

ok('block comments are removed', () => {
  const r = f.repair('{/* why */ "a": 1}');
  assert.deepStrictEqual(r.value, { a: 1 });
});

ok('NaN becomes null', () => {
  const r = f.repair('{"score": NaN}');
  assert.deepStrictEqual(r.value, { score: null });
});

ok('broken JSON that cannot be repaired reports an error', () => {
  const r = f.repair('{"a": 1, "b": }');
  assert.strictEqual(r.ok, false);
  assert.ok(r.error);
});

ok('empty input reports an error and does not crash', () => {
  const r = f.repair('');
  assert.strictEqual(r.ok, false);
});

ok('the repaired output is valid JSON text', () => {
  const r = f.repair(SAMPLE);
  assert.doesNotThrow(() => JSON.parse(r.repaired));
});

ok('a JSON array is handled', () => {
  const r = f.repair("[{'id': 1}, {'id': 2},]");
  assert.deepStrictEqual(r.value, [{ id: 1 }, { id: 2 }]);
});

ok('a fence with no language tag is removed', () => {
  const r = f.repair('```\n{"a": 1}\n```');
  assert.deepStrictEqual(r.value, { a: 1 });
  assert.ok(r.repairs.find(x => x.kind === 'fence'));
});

console.log('\n' + n + ' checks passed');
