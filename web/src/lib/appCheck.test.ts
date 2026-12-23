import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETRY_MS, WAIT_MS, withTimeLimit } from './appCheck.js';

const never = () => new Promise<string>(() => undefined);

describe('withTimeLimit', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('passes on an answer or a failure, and asks afresh next time', async () => {
    const fetchToken = vi.fn().mockResolvedValueOnce('a').mockRejectedValueOnce(new Error('no')).mockResolvedValueOnce('b');
    const get = withTimeLimit(fetchToken, vi.fn());
    await expect(get()).resolves.toBe('a');
    await expect(get()).rejects.toThrow('no');
    await expect(get()).resolves.toBe('b');
  });

  it('gives up on a stalled attempt, and does not make later callers wait again', async () => {
    const fetchToken = vi.fn(never);
    const get = withTimeLimit(fetchToken, vi.fn());
    const first = expect(get()).rejects.toThrow('too long');
    await vi.advanceTimersByTimeAsync(WAIT_MS);
    await first;
    const second = expect(get()).rejects.toThrow('too long');
    await vi.advanceTimersByTimeAsync(0);
    await second;
    expect(fetchToken).toHaveBeenCalledTimes(1);
  });

  it('starts over once a stalled attempt is old enough', async () => {
    const fetchToken = vi.fn(never);
    const restart = vi.fn(() => void fetchToken.mockResolvedValue('late'));
    const get = withTimeLimit(fetchToken, restart);
    get().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    await expect(get()).resolves.toBe('late');
    expect(restart).toHaveBeenCalledTimes(1);
  });
});
