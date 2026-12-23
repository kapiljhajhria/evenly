import type { FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';

/** How long requests may wait for proof before going out without it. */
export const WAIT_MS = 5_000;
/** An attempt with no answer after this long is dropped and started over. */
export const RETRY_MS = 30_000;

/**
 * Puts a time limit on `fetchToken`, counted from when the attempt began: once
 * it is stuck, later callers fail at once instead of each waiting in turn. The
 * first call after RETRY_MS runs `restart` and tries again.
 */
export function withTimeLimit<T>(fetchToken: () => Promise<T>, restart: () => void): () => Promise<T> {
  let attempt: { startedMs: number; token: Promise<T> } | null = null;
  return () => {
    if (attempt && Date.now() - attempt.startedMs >= RETRY_MS) {
      attempt = null;
      restart();
    }
    if (!attempt) {
      const mine = { startedMs: Date.now(), token: fetchToken() };
      attempt = mine;
      const done = () => {
        if (attempt === mine) attempt = null;
      };
      mine.token.then(done, done);
    }
    const { startedMs, token } = attempt;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('App Check took too long.')),
        Math.max(0, startedMs + WAIT_MS - Date.now()),
      );
      token.then(resolve, reject).finally(() => clearTimeout(timer));
    });
  };
}

/** What the provider has at run time; its published types leave these out. */
interface ProviderInternals {
  getToken(): Promise<unknown>;
  initialize(app: FirebaseApp): void;
}

/**
 * Proves to Firebase that requests come from this app, not a script (App Check
 * with reCAPTCHA Enterprise). Must run before anything else uses `app`.
 *
 * Every request waits for the proof, and the SDK waits for Google's script with
 * no time limit and no second try: one stalled download, or an installed app
 * opened offline, and nothing would load until a restart. Hence withTimeLimit.
 */
export function startAppCheck(app: FirebaseApp, siteKey: string): void {
  const provider = new ReCaptchaEnterpriseProvider(siteKey);
  const internals = provider as unknown as ProviderInternals;
  internals.getToken = withTimeLimit(internals.getToken.bind(provider), () => {
    // Loaded after all: only an answer is missing, and rendering twice breaks it.
    if ((window as { grecaptcha?: { enterprise?: unknown } }).grecaptcha?.enterprise) return;
    // The abandoned script must not come alive next to its replacement.
    for (const script of document.querySelectorAll<HTMLScriptElement>('script[src*="/recaptcha/enterprise.js"]')) {
      script.onload = null;
      script.remove();
    }
    document.getElementById(`fire_app_check_${app.name}`)?.remove();
    internals.initialize(app);
  });
  initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
}
