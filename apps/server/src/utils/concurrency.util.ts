/**
 * Creates a bounded concurrency pool: `run(fn)` executes `fn` immediately if fewer than
 * `concurrency` tasks are in flight, otherwise it queues until a slot frees up. Used to
 * process AI batches in parallel without overwhelming provider rate limits.
 */
export function createConcurrencyPool(concurrency: number) {
  let activeCount = 0;
  const queue: Array<() => void> = [];

  const releaseSlot = () => {
    activeCount--;
    const runNext = queue.shift();
    runNext?.();
  };

  return async function run<T>(fn: () => Promise<T>): Promise<T> {
    if (activeCount >= concurrency) {
      await new Promise<void>((resolve) => queue.push(resolve));
    }
    activeCount++;
    try {
      return await fn();
    } finally {
      releaseSlot();
    }
  };
}
