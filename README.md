# Audithon SDKs

Official JavaScript/TypeScript and Python clients for the [Audithon](https://audithon.dev)
audit and Quality Gate API.

This public repository contains **only the client SDKs** and their publishing workflows. The
Audithon backend and the main application repository remain private.

## Packages

| Language | Package | Source |
| --- | --- | --- |
| JavaScript / TypeScript | [`audithon-sdk`](https://www.npmjs.com/package/audithon-sdk) (npm) | [`sdk/js`](./sdk/js) |
| Python | [`audithon`](https://pypi.org/project/audithon/) (PyPI) | [`sdk/python`](./sdk/python) |

## Install

```bash
npm install audithon-sdk
pip install audithon
```

Both clients are zero-dependency and authenticate with an Audithon API key created in
**Account Settings → CI/CD → API Keys**:

```js
import { AudithonClient } from 'audithon-sdk';

const client = new AudithonClient({ apiKey: process.env.AUDITHON_API_KEY });
const audit = await client.createAudit({
  url: 'https://your-app.example.com',
  scopePaths: ['/login', '/checkout'],
});
```

```python
import os
from audithon import AudithonClient

client = AudithonClient(api_key=os.environ["AUDITHON_API_KEY"])
audit = client.create_audit("https://your-app.example.com")
```

See each SDK README for the full method list (`createAudit`, `getAudit`, `waitForAudit`,
`evaluateGate`, `getReportMarkdown`, `getPlaywrightTests`) and error types.

## Publishing

- PyPI uses **Trusted Publishing** (OIDC) through
  [`.github/workflows/publish-pypi.yml`](./.github/workflows/publish-pypi.yml); no API token is
  required. The PyPI trusted publisher points to this public repository and workflow.
- npm uses [`.github/workflows/publish-npm.yml`](./.github/workflows/publish-npm.yml) with an
  `NPM_TOKEN` repository secret and npm provenance.

Versions are released with a `v*` tag or via **Actions → Run workflow**.

## License

MIT. See [`LICENSE`](./LICENSE).
