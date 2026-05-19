/**
 * Node's built-in test runner verifies the zero-dependency dumb.ts package API.
 * Tests cover id-addressed writes, subscriptions, snapshots, async dedupe,
 * resource error state, and rollback behavior.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ask,
  clear,
  del,
  get,
  has,
  ids,
  need,
  resource,
  restore,
  set,
  snapshot,
  sub,
  watch
} from './dumb.js';

test('set get need has del clear ids snapshot restore', function basic(): void {
  clear();
  assert.equal(has('a'), false);
  assert.equal(get<number>('a'), undefined);
  assert.throws(function missing(): void {
    need<number>('a');
  }, /missing dumb\.ts id/);

  assert.equal(set('a', 1), 1);
  assert.equal(set<number>('a', function inc(previous): number {
    return (previous ?? 0) + 1;
  }), 2);
  assert.equal(need<number>('a'), 2);
  assert.deepEqual(ids(), ['a']);
  assert.deepEqual(snapshot(), { a: 2 });

  restore({ 'x:1': 10, 'x:2': 20, y: 30 });
  assert.deepEqual(ids('x:'), ['x:1', 'x:2']);
  assert.equal(del('x:1'), true);
  assert.equal(del('x:1'), false);
  assert.deepEqual(snapshot(), { 'x:2': 20, y: 30 });

  clear('x:');
  assert.deepEqual(snapshot(), { y: 30 });
  clear();
  assert.deepEqual(snapshot(), {});
});

test('sub and watch notify only exact ids', function subscriptions(): void {
  clear();
  var events: string[] = [];
  var unsubA = sub<number>('a', function listener(value, previous, id): void {
    events.push(id + ':' + String(previous) + '->' + String(value));
  });
  var unsubB = watch<number>('b', function render(value, id): void {
    events.push(id + ':render:' + String(value));
  });

  set('b', 10);
  watch<number>('b', function render(value, id): void {
    events.push(id + ':immediate:' + String(value));
  })();
  set('a', 1);
  set('a', 1);
  set('b', 11);
  unsubA();
  unsubB();
  set('a', 2);
  set('b', 12);

  assert.deepEqual(events, [
    'b:render:10',
    'b:immediate:10',
    'a:undefined->1',
    'b:render:11'
  ]);
});

test('resource creates idle resource', function idleResource(): void {
  assert.deepEqual(resource('ok'), {
    data: 'ok',
    loading: false,
    error: null
  });
});

test('ask dedupes inflight work and writes success resource', async function askSuccess(): Promise<void> {
  clear();
  var calls = 0;
  var p1 = ask('job', async function worker(): Promise<number> {
    calls += 1;
    await delay(1);
    return 42;
  });
  var p2 = ask('job', async function worker(): Promise<number> {
    calls += 1;
    return 99;
  });

  assert.equal(p1, p2);
  assert.deepEqual(get('job'), {
    data: null,
    loading: true,
    error: null
  });
  assert.equal(await p1, 42);
  assert.equal(calls, 1);
  assert.deepEqual(get('job'), {
    data: 42,
    loading: false,
    error: null
  });
});

test('ask supports optimistic data and rollback on failure', async function askFailure(): Promise<void> {
  clear();
  set('job', {
    data: 7,
    loading: false,
    error: null
  });

  await assert.rejects(async function run(): Promise<void> {
    await ask('job', async function worker(): Promise<number> {
      await delay(1);
      throw new Error('boom');
    }, 8);
  }, /boom/);

  var job = get<{ data: number | null; loading: boolean; error: Error | null }>('job');
  assert.equal(job?.data, 7);
  assert.equal(job?.loading, false);
  assert.equal(job?.error?.message, 'boom');
  assert.equal(get<Error[]>('sys:errors')?.[0]?.message, 'boom');
});

function delay(ms: number): Promise<void> {
  return new Promise(function sleep(resolve): void {
    setTimeout(resolve, ms);
  });
}
