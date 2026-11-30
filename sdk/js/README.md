# audithon-sdk

Official JavaScript/TypeScript client for the [Audithon](https://audithon.dev) audit and
Quality Gate API. Zero dependencies, Node 18+ (native `fetch`).

## Install

```bash
npm install audithon-sdk
```

While the package is not yet published to npm, install it from this folder:

```bash
npm install /path/to/Audithon/sdk/js
```

## Usage

```js
import { AudithonClient } from 'audithon-sdk';

const audithon = new AudithonClient({
  apiKey: process.env.AUDITHON_API_KEY,
});

// Encola una auditoría y espera el resultado (hasta 90 s por defecto).
const audit = await audithon.createAudit({
  url: 'https://your-app.example.com',
  scopePaths: ['/login', '/checkout'],
});

console.log(audit.scoreBreakdown.global, audit.findings.length);

const gate = await audithon.evaluateGate({
  auditId: audit.auditId,
  minScoreThreshold: 75,
});
if (!gate.passed) {
  console.error(gate.blockingReasons);
  process.exit(1);
}
```

Audits can be polled separately when `waitSeconds: 0`:

```js
const queued = await audithon.createAudit({ url, waitSeconds: 0 });
const completed = await audithon.waitForAudit(queued.auditId, { timeoutSeconds: 180 });
```

Reports (Pro) are plain text and the generated Playwright spec is a structured object:

```js
const markdown = await audithon.getReportMarkdown(audit.auditId);
const spec = await audithon.getPlaywrightTests(audit.auditId);
console.log(spec.fileName); // audithon-<id>.spec.ts
console.log(spec.specContent);
```

## Errors

Non-2xx responses throw `AudithonError` with `status`, `code` and the parsed `body`:

```js
import { AudithonError } from 'audithon-sdk';

try {
  await audithon.createAudit({ url });
} catch (error) {
  if (error instanceof AudithonError && error.code === 'RATE_LIMITED') {
    // error.status === 429, error.body.retryAfterSeconds
  }
}
```

## Notes

- API key creation: **Account Settings → CI/CD → API Keys** (Free plan includes keys).
- `createAudit` declares `authorizationConfirmed: true`: only audit apps you own or are
  explicitly authorized to audit.
- Stored checks (`checkIds`) need a signed-in session; with an API key use inline `checks`.
- The SDK is read-only: it never deploys or mutates your app.

MIT licensed.
