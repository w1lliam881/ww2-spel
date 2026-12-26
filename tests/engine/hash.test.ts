import { canonicalJson, stateHash, utf8Bytes } from '../../src/engine/core/hash';

it('canonicalJson sorts object keys and keeps array order', () => {
  expect(canonicalJson({ b: [2, 1], a: { d: null, c: 'x"' }, B: true })).toBe('{"B":true,"a":{"c":"x\\"","d":null},"b":[2,1]}');
});

it('stateHash is independent of key order', () => {
  expect(stateHash({ a: 1, b: 2 })).toBe(stateHash({ b: 2, a: 1 }));
});

it('stateHash depends on array order', () => {
  expect(stateHash([1, 2])).not.toBe(stateHash([2, 1]));
});

it('stateHash is 16 lowercase hex characters', () => {
  for (let i = 0; i < 100; i++) expect(stateHash(i)).toMatch(/^[0-9a-f]{16}$/);
});

it('hashes UTF-8 bytes (FNV-1a 64 reference vectors)', () => {
  // canonicalJson(1) is the single byte 0x31; canonicalJson('å') is 22 c3 a5 22.
  expect(stateHash(1)).toBe('af63ac4c86019afc');
  expect(stateHash('å')).toBe('161d2881d96406d5');
});

it.each<[string, unknown]>([
  ['NaN', Number.NaN],
  ['Infinity', Number.POSITIVE_INFINITY],
  ['a function', () => 1],
  ['undefined', undefined],
  ['an undefined property', { a: undefined }],
  ['an undefined element', [undefined]],
  ['an array hole', new Array(1)],
  ['a nested NaN', { a: [{ b: Number.NaN }] }],
  ['a bigint', 1n],
  ['a symbol', Symbol('s')],
  ['a Map', new Map([['a', 1]])],
  ['a Set', new Set([1])],
])('rejects %s', (_name, value) => {
  expect(() => canonicalJson(value)).toThrow();
  expect(() => stateHash(value)).toThrow();
});

// Pinned: a change here invalidates every recorded state hash.
it('has a pinned value', () => {
  expect(stateHash({ x: [1, 'a', null] })).toBe('cc3be6168c260de4');
});

it('encodes non-ASCII text as UTF-8 exactly like TextEncoder', () => {
  for (const text of ['Łódź', '🎖️ 1936 😀', 'å\u0000\u07ff\u0800\uffff', '\u{10000}\u{10ffff}', 'a\ud800b', '\udc00', 'x\ud83d']) {
    expect(Array.from(utf8Bytes(text)), JSON.stringify(text)).toEqual(Array.from(new TextEncoder().encode(text)));
  }
});

it('hashes non-ASCII text from its UTF-8 bytes', () => {
  // Reference: FNV-1a 64 over TextEncoder bytes, computed here independently of the engine encoder.
  const text = canonicalJson({ name: 'Łódź 😀' });
  let h = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) h = BigInt.asUintN(64, (h ^ BigInt(byte)) * 0x100000001b3n);
  expect(stateHash({ name: 'Łódź 😀' })).toBe(h.toString(16).padStart(16, '0'));
});
