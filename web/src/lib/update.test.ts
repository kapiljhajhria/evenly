import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyUpdateAndReload, isStaleChunkError, lazy, StaleAppError } from './update.js';

describe('stale build detection', () => {
  it.each([
    'Failed to load module script: Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html". Strict MIME type checking is enforced for module scripts per HTML spec.',
    'TypeError: Failed to fetch dynamically imported module: https://evenly.app/assets/jspdf-abc123.js',
    'TypeError: Importing a module script failed.',
    'TypeError: error loading dynamically imported module: https://evenly.app/assets/canvg-abc.js',
  ])('recognises %s', (message) => {
    expect(isStaleChunkError(new Error(message))).toBe(true);
  });

  it('leaves other errors alone', () => {
    expect(isStaleChunkError(new Error('Missing or insufficient permissions.'))).toBe(false);
    expect(isStaleChunkError(new Error('HTTP 404'))).toBe(false);
  });

  it('turns a stale import into StaleAppError and passes others through', async () => {
    await expect(lazy(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: x')))).rejects.toBeInstanceOf(
      StaleAppError,
    );
    await expect(lazy(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    await expect(lazy(() => Promise.resolve(42))).resolves.toBe(42);
  });
});

describe('Update now', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A worker that only changes state: like a tab nothing controls, no `controllerchange`. */
  function setup(state: string, answers = true) {
    const reload = vi.fn();
    const listeners: (() => void)[] = [];
    const worker = {
      state,
      addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
      postMessage: vi.fn(() => answers && worker.become('activated')),
      become(next: string) {
        worker.state = next;
        listeners.forEach((listener) => listener());
      },
    };
    const registration = { waiting: state === 'installed' ? worker : null, installing: state === 'installing' ? worker : null, update: vi.fn(async () => undefined) };
    vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => registration } });
    vi.stubGlobal('window', { location: { reload } });
    return { reload, worker, registration };
  }

  it('reloads once the waiting worker is active', async () => {
    const { reload, worker } = setup('installed');
    await applyUpdateAndReload();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).toHaveBeenCalledOnce();
  });

  it('waits for one still downloading', async () => {
    const { reload, worker } = setup('installing');
    const done = applyUpdateAndReload();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(reload).not.toHaveBeenCalled();
    worker.become('installed');
    await done;
    expect(reload).toHaveBeenCalledOnce();
  });

  it('reloads when another tab already updated', async () => {
    const { reload, registration } = setup('none');
    await applyUpdateAndReload();
    expect(registration.update).toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('reloads even if the worker never answers', async () => {
    vi.useFakeTimers();
    const { reload } = setup('installed', false);
    const done = applyUpdateAndReload();
    await vi.advanceTimersByTimeAsync(10_000);
    await done;
    expect(reload).toHaveBeenCalledOnce();
  });
});
