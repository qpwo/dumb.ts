/**
 * dumb.ts is a tiny id-addressed memory store for explicit render functions.
 * It has no runtime dependencies and works with plain DOM, jQuery, React adapters,
 * or anything else that can subscribe to string ids and repaint small DOM islands.
 * https://raw.githubusercontent.com/qpwo/dumb.ts/refs/heads/main/src/dumb.ts
 */

export type Unsub = () => void;
export type Listener<T = any> = (value: T, previous: T | undefined, id: string) => void;
export type Patch<T = any> = T | ((previous: T | undefined) => T);
export type Resource<T = any> = {
  data: T | null;
  loading: boolean;
  error: Error | null;
};

var heap = new Map<string, any>();
var subs = new Map<string, Set<Listener>>();
var inflight = new Map<string, Promise<any>>();

export function get<T = any>(id: string): T | undefined {
  return heap.get(id) as T | undefined;
}

export function need<T = any>(id: string): T {
  if (!heap.has(id)) throw new Error('missing dumb.ts id: ' + JSON.stringify(id));
  return heap.get(id) as T;
}

export function has(id: string): boolean {
  return heap.has(id);
}

export function set<T = any>(id: string, patch: Patch<T>): T {
  var previous = heap.get(id) as T | undefined;
  var value = typeof patch === 'function' ? (patch as (previous: T | undefined) => T)(previous) : patch;
  if (Object.is(previous, value)) return value;
  heap.set(id, value);
  emit(id, value, previous);
  return value;
}

export function update<T = any>(id: string, patch: Patch<T>): T {
  return set(id, patch);
}

export function del(id: string): boolean {
  if (!heap.has(id)) return false;
  var previous = heap.get(id);
  heap.delete(id);
  emit(id, undefined, previous);
  return true;
}

export function clear(prefix?: string): void {
  if (prefix === undefined) {
    for (var id of Array.from(heap.keys())) del(id);
    return;
  }
  for (var id of Array.from(heap.keys())) {
    if (id.startsWith(prefix)) del(id);
  }
}

export function sub<T = any>(id: string, listener: Listener<T>, immediate = false): Unsub {
  if (!subs.has(id)) subs.set(id, new Set());
  subs.get(id)!.add(listener as Listener);
  if (immediate && heap.has(id)) listener(heap.get(id) as T, undefined, id);
  return function unsub(): void {
    subs.get(id)?.delete(listener as Listener);
    if (subs.get(id)?.size === 0) subs.delete(id);
  };
}

export function watch<T = any>(id: string, render: (value: T, id: string) => void): Unsub {
  return sub<T>(id, function listener(value: T): void {
    render(value, id);
  }, true);
}

export function ask<T = any>(id: string, worker: () => Promise<T>, optimistic?: T): Promise<T> {
  if (inflight.has(id)) return inflight.get(id) as Promise<T>;
  var fallback = get<Resource<T>>(id)?.data ?? null;
  set<Resource<T>>(id, {
    data: optimistic ?? fallback,
    loading: true,
    error: null
  });
  var promise = worker().then(function ok(value: T): T {
    set<Resource<T>>(id, {
      data: value,
      loading: false,
      error: null
    });
    return value;
  }).catch(function fail(error: unknown): never {
    var err = toError(error);
    set<Resource<T>>(id, {
      data: fallback,
      loading: false,
      error: err
    });
    set<Error[]>('sys:errors', function append(previous): Error[] {
      return [...(previous ?? []), err];
    });
    throw err;
  }).finally(function done(): void {
    inflight.delete(id);
  });
  inflight.set(id, promise);
  return promise;
}

export function resource<T = any>(data: T | null = null): Resource<T> {
  return {
    data,
    loading: false,
    error: null
  };
}

export function ids(prefix = ''): string[] {
  return Array.from(heap.keys()).filter(function hasPrefix(id): boolean {
    return id.startsWith(prefix);
  });
}

export function snapshot(): Record<string, any> {
  return Object.fromEntries(heap);
}

export function restore(values: Record<string, any>): void {
  clear();
  for (var [id, value] of Object.entries(values)) set(id, value);
}

function emit<T>(id: string, value: T, previous: T | undefined): void {
  for (var listener of Array.from(subs.get(id) ?? [])) listener(value, previous, id);
}

function toError(error: any): Error {
  return error instanceof Error ? error : new Error(String(error));
}
