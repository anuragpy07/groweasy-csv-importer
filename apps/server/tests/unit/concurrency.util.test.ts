import { describe, expect, it } from 'vitest';
import { createConcurrencyPool } from '../../src/utils/concurrency.util.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('createConcurrencyPool', () => {
  it('never runs more than `concurrency` tasks at once', async () => {
    const limit = createConcurrencyPool(2);
    let active = 0;
    let maxActive = 0;

    const task = async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return 'done';
    };

    await Promise.all(Array.from({ length: 6 }, () => limit(task)));

    expect(maxActive).toBeLessThanOrEqual(2);
  });

  it('runs queued tasks only after a slot frees up', async () => {
    const limit = createConcurrencyPool(1);
    const order: string[] = [];
    const first = deferred<void>();

    const p1 = limit(async () => {
      order.push('start-1');
      await first.promise;
      order.push('end-1');
    });
    const p2 = limit(async () => {
      order.push('start-2');
    });

    // Task 2 must not have started yet — task 1 is still holding the only slot.
    await Promise.resolve();
    expect(order).toEqual(['start-1']);

    first.resolve();
    await Promise.all([p1, p2]);

    expect(order).toEqual(['start-1', 'end-1', 'start-2']);
  });

  it('propagates the return value and rejection of each task independently', async () => {
    const limit = createConcurrencyPool(3);

    await expect(limit(() => Promise.resolve(42))).resolves.toBe(42);
    await expect(limit(() => Promise.reject(new Error('nope')))).rejects.toThrow('nope');
  });
});
