/**
 * The one HTTP retry helper for the map fetch CLIs (Overpass and Natural Earth). Fetch and sleep are
 * injectable so tests never touch the network.
 */

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;
export type RetryOptions = {
  /** Retries after the first attempt (default 3). */
  retries?: number;
  /** Per-attempt timeout, enforced with an AbortSignal (default 360 s). */
  timeoutMs?: number;
  /** Backoff before retry n is backoffMs × 3^(n−1) (default 15 s). */
  backoffMs?: number;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
};

/** Thrown (by the helper or by a `read` callback) for failures that a retry cannot fix. */
export class NonRetryableError extends Error {}

/** 408 Request Timeout, 429 Too Many Requests and every 5xx are worth retrying. */
export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

const BODY_SNIPPET = 500;

/** Up to the first 500 characters of a body, for error messages. */
export async function bodySnippet(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, BODY_SNIPPET);
  } catch {
    return '(body unreadable)';
  }
}

/**
 * Fetches `url`, retrying network errors, timeouts, retryable statuses and failures of `read` (which
 * turns a successful response into a value). Errors carry the status, URL and the start of the body.
 */
export async function fetchWithRetry<T>(url: string, init: RequestInit, read: (res: Response) => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const retries = opts.retries ?? 3;
  const timeoutMs = opts.timeoutMs ?? 360_000;
  const backoffMs = opts.backoffMs ?? 15_000;
  const fetchImpl: FetchLike = opts.fetchImpl ?? ((u, i) => fetch(u, i));
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      const wait = backoffMs * 3 ** (attempt - 1);
      opts.log?.(`retry ${attempt}/${retries} of ${url} in ${wait / 1000} s after: ${lastError instanceof Error ? lastError.message : String(lastError)}`);
      await sleep(wait);
    }
    try {
      const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) {
        const msg = `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''} from ${url}: ${await bodySnippet(res)}`;
        if (!isRetryableStatus(res.status)) throw new NonRetryableError(msg);
        throw new Error(msg);
      }
      return await read(res);
    } catch (e) {
      if (e instanceof NonRetryableError) throw e;
      lastError = e;
    }
  }
  const msg = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`${msg} (gave up after ${retries + 1} attempts)`, { cause: lastError });
}

const PROXY_NODE_MIN: [number, number] = [22, 21];

/**
 * Checks that Node's fetch can reach the network: behind an HTTPS proxy it only uses the proxy with
 * NODE_USE_ENV_PROXY=1, which needs Node ≥ 22.21.
 */
export function checkFetchEnvironment(env: Record<string, string | undefined>, nodeVersion: string): { warnings: string[]; errors: string[] } {
  const warnings: string[] = [];
  const errors: string[] = [];
  const proxy = env['HTTPS_PROXY'] ?? env['https_proxy'];
  if (!proxy) return { warnings, errors };
  const [major = 0, minor = 0] = nodeVersion.replace(/^v/, '').split('.').map(Number);
  if (major < PROXY_NODE_MIN[0] || (major === PROXY_NODE_MIN[0] && minor < PROXY_NODE_MIN[1])) {
    errors.push(`an HTTPS proxy is set but Node ${nodeVersion} cannot use it from fetch(); Node >= ${PROXY_NODE_MIN.join('.')} with NODE_USE_ENV_PROXY=1 is required`);
  } else if (env['NODE_USE_ENV_PROXY'] !== '1') {
    warnings.push('an HTTPS proxy is set but NODE_USE_ENV_PROXY=1 is not, so fetch() will bypass it; re-run as NODE_USE_ENV_PROXY=1 npm run map:fetch');
  }
  return { warnings, errors };
}

/** Prints the environment check; exits 1 on errors. For the fetch CLIs. */
export function assertFetchEnvironment(tag: string): void {
  const { warnings, errors } = checkFetchEnvironment(process.env, process.versions.node);
  for (const w of warnings) console.warn(`${tag}: WARNING: ${w}`);
  if (errors.length > 0) {
    for (const e of errors) console.error(`${tag}: ${e}`);
    process.exit(1);
  }
}
