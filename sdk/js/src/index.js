/**
 * Audithon JS/TS SDK — cliente oficial para la API v1.
 *
 * Diseñado para ejecutarse en Node 18+ (fetch nativo), cero dependencias.
 * Autenticación: API key (`aud_...`) creada en Account Settings → CI/CD → API Keys.
 *
 * Solo audita sitios propios o para los que tengas autorización expresa.
 */

const DEFAULT_BASE_URL = 'https://audithon.dev';
const DEFAULT_TIMEOUT_MS = 150_000;

export class AudithonError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number, code?: string | null, body?: unknown }} [details]
   */
  constructor(message, details = {}) {
    super(message);
    this.name = 'AudithonError';
    this.status = details.status ?? 0;
    this.code = details.code ?? null;
    this.body = details.body ?? null;
  }
}

/**
 * @typedef {Object} AudithonClientOptions
 * @property {string} apiKey API key `aud_...`.
 * @property {string} [baseUrl] Host de Audithon (sin `/api/v1`). Default https://audithon.dev.
 * @property {number} [timeoutMs] Timeout por request (default 150s).
 * @property {typeof fetch} [fetchImpl] Inyección de fetch (tests/runtimes alternativos).
 */

export class AudithonClient {
  /** @param {AudithonClientOptions} options */
  constructor(options) {
    if (!options || typeof options !== 'object') {
      throw new AudithonError('AudithonClient options are required.');
    }
    if (!options.apiKey) {
      throw new AudithonError('apiKey is required. Create one in Account Settings → CI/CD → API Keys.');
    }
    this.apiKey = options.apiKey;
    this.baseUrl = String(options.baseUrl ?? DEFAULT_BASE_URL)
      .replace(/\/+$/, '')
      .replace(/\/api\/v1$/, '');
    this.timeoutMs = Number(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    if (typeof this.fetchImpl !== 'function') {
      throw new AudithonError('fetch is not available in this runtime (Node 18+ is required).');
    }
  }

  /**
   * @param {string} path
   * @param {{ method?: string, body?: unknown, query?: Record<string, string | number | boolean | undefined>, responseType?: 'json' | 'text' }} [options]
   */
  async request(path, options = {}) {
    const url = new URL(`${this.baseUrl}/api/v1${path.startsWith('/') ? path : `/${path}`}`);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(url.toString(), {
        method: options.method ?? 'GET',
        headers: {
          'x-api-key': this.apiKey,
          Accept: options.responseType === 'text' ? 'text/plain' : 'application/json',
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
        signal: controller.signal,
      });

      const raw = await response.text();
      let body = null;
      if (options.responseType === 'text') {
        body = raw;
      } else if (raw) {
        try {
          body = JSON.parse(raw);
        } catch {
          body = raw;
        }
      }

      if (!response.ok) {
        // Aunque se haya pedido texto, los errores de la API suelen ser JSON.
        let errorBody = body;
        if (typeof raw === 'string' && raw.trim().startsWith('{')) {
          try {
            errorBody = JSON.parse(raw);
          } catch {
            errorBody = body;
          }
        }
        throw new AudithonError(
          (errorBody && typeof errorBody === 'object' && (errorBody.message || errorBody.error)) ||
            `Audithon request failed with HTTP ${response.status}.`,
          {
            status: response.status,
            code:
              errorBody && typeof errorBody === 'object'
                ? (errorBody.code ?? errorBody.error ?? null)
                : null,
            body: errorBody,
          }
        );
      }
      return body;
    } catch (error) {
      if (error instanceof AudithonError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new AudithonError(`Audithon request timed out after ${this.timeoutMs}ms.`, {
          code: 'TIMEOUT',
        });
      }
      throw new AudithonError(
        error instanceof Error ? error.message : 'Unknown Audithon request error.'
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Encola una auditoría y espera el resultado (por defecto hasta 90 s).
   * @param {Record<string, unknown> & { url: string }} input
   */
  async createAudit(input) {
    if (!input || typeof input.url !== 'string' || input.url.length === 0) {
      throw new AudithonError('createAudit requires a url.');
    }
    const { waitSeconds = 90, ...rest } = input;
    const body = {
      // El llamador declara que el target es propio o que está autorizado.
      authorizationConfirmed: true,
      ...rest,
    };
    return this.request('/audits', {
      method: 'POST',
      body,
      query: { wait: waitSeconds },
    });
  }

  /** @param {string} auditId */
  async getAudit(auditId) {
    return this.request(`/audits/${encodeURIComponent(auditId)}`);
  }

  /**
   * Espera hasta que la auditoría termine (`completed` o `failed`).
   * @param {string} auditId
   * @param {{ timeoutSeconds?: number, pollIntervalSeconds?: number }} [options]
   */
  async waitForAudit(auditId, options = {}) {
    const timeoutSeconds = options.timeoutSeconds ?? 180;
    const pollIntervalSeconds = options.pollIntervalSeconds ?? 3;
    const deadline = Date.now() + timeoutSeconds * 1000;
    let last = null;
    while (Date.now() < deadline) {
      last = await this.getAudit(auditId);
      if (last && (last.status === 'completed' || last.status === 'failed')) return last;
      await new Promise((resolve) => setTimeout(resolve, pollIntervalSeconds * 1000));
    }
    throw new AudithonError(
      `Audit ${auditId} did not finish within ${timeoutSeconds}s (last status: ${last?.status ?? 'unknown'}).`,
      { code: 'AUDIT_TIMEOUT', body: last }
    );
  }

  /**
   * Evalúa la Quality Gate de una auditoría completada.
   * @param {{ auditId: string, minScoreThreshold?: number, failOnSecretLeak?: boolean, failOnDenialOfWallet?: boolean, failOnSeverePerformanceRegression?: boolean }} input
   */
  async evaluateGate(input) {
    if (!input?.auditId) throw new AudithonError('evaluateGate requires an auditId.');
    return this.request('/gates/evaluate', {
      method: 'POST',
      body: {
        auditId: input.auditId,
        minScoreThreshold: input.minScoreThreshold ?? 75,
        failOnSecretLeak: input.failOnSecretLeak ?? true,
        failOnDenialOfWallet: input.failOnDenialOfWallet ?? true,
        failOnSeverePerformanceRegression: input.failOnSeverePerformanceRegression ?? true,
      },
    });
  }

  /** Informe Markdown (requiere plan Pro). @param {string} auditId */
  async getReportMarkdown(auditId) {
    return this.request(`/audits/${encodeURIComponent(auditId)}/report.md`, {
      responseType: 'text',
    });
  }

  /** Spec de Playwright generada para la auditoría. @param {string} auditId */
  async getPlaywrightTests(auditId) {
    return this.request(`/audits/${encodeURIComponent(auditId)}/tests`);
  }
}
