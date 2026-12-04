# Render service

The hosted render service draws Draftably and Mermaid source as SVG or PNG, with nothing
installed. It is one Cloudflare Worker, `draftably-api`, in
[`packages/service`](../packages/service). It runs on the Workers Paid plan with no Container.
It offers:

- GET image URLs that hold the source;
- short links that store the source;
- a keyed REST API;
- an MCP server with API-key and OAuth sign-in;
- an account page for credits, API keys and connected apps.

The user guides are on the site:
[Hosted render URLs](https://draftably.dev/docs/hosted-render-urls),
[REST API](https://draftably.dev/docs/rest-api) and [MCP server](https://draftably.dev/docs/mcp).
Their source is in `site/docs/pages/`. This page holds what a maintainer needs.

The `.draft` files in [packages/service/docs](../packages/service/docs) draw the routes, the
render path, the data model, the purchase flow and the domains. Open them with
`pnpm draftably open packages/service/docs`.

## One host, two Workers

`draftably.dev` serves everything. The `draftably-site` Worker ([`site/worker.ts`](../site/worker.ts))
serves the built site and sends `www` to the apex. It forwards the service's paths to
`draftably-api` through a service binding, with the request unchanged. `draftably-api` has no route
of its own.

- Images, short links, REST and the Stripe webhook are under `/api`.
- `/mcp`, the OAuth paths (`/authorize`, `/oauth/*`, `/.well-known/oauth-*`) and the account pages
  (`/login`, `/logout`, `/auth/*`, `/account*`) stay at the root.
- A new path outside `/api` also needs a change to `API_PATH` in `site/worker.ts`, and a site
  deploy.
- Off loopback, an `http://` request gets a 301 to `https://`.

## Endpoints

| Route                                            | What it does                                                            | Key            |
| ------------------------------------------------ | ----------------------------------------------------------------------- | -------------- |
| `GET /api`                                       | The service's own guide, as text or HTML (by `Accept`).                 | none           |
| `GET /api/health`                                | `{ok, version}`.                                                        | none           |
| `GET /api/{svg,png}/{encoded}`                   | Draws the source in the URL. `/api/draftably/{svg,png}/…` is the same.  | optional       |
| `GET /api/{svg,png}?code=`                       | The same, with percent-encoded source.                                  | optional       |
| `GET /api/edit/{encoded}`, `/api/edit?code=`     | Redirects to the Playground with the source in the URL hash.            | none           |
| `GET /api/link/{encoded}`, `GET /api/link?code=` | Stores the source and returns short links.                              | optional       |
| `POST /api/link`                                 | The same, with the source as the body (or `{"code"}` with a JSON type). | optional       |
| `POST /api/v1/share`                             | The same, JSON in and out.                                              | optional       |
| `GET /api/d/{id}.{svg,png}`                      | Draws a short link.                                                     | optional       |
| `GET /api/d/{id}.draft`                          | The stored source as Draftably (Mermaid converted).                     | none           |
| `POST /api/v1/render`                            | `{code, format?, type?, scheme?, scale?}` to an image.                  | required       |
| `POST /api/v1/validate`                          | `{code, type?}` to `{valid, type, diagnostics}`. Free.                  | required       |
| `POST /api/v1/convert`                           | `{code, from: "mermaid"}` to `{draft, warnings}`. Free.                 | required       |
| `GET /api/v1/balance`                            | `{grant, bought, resetsAt}`.                                            | required       |
| `POST /api/stripe/webhook`                       | Adds a paid credit pack. Checks Stripe's signature.                     | signature      |
| `POST /mcp`                                      | MCP over Streamable HTTP, stateless, one server per request.            | key or OAuth   |
| `/authorize`, `/oauth/*`, `/.well-known/oauth-*` | OAuth for MCP apps.                                                     | -              |
| `/login`, `/logout`, `/auth/verify`, `/account*` | Email sign-in, credits, keys, connected apps, credit packs.             | session cookie |

`draftably.dev/d/{id}`, a short link's edit URL, is served by the site Worker. It reads
`/api/d/{id}.draft` and opens the Playground.

### Input and options

- `{encoded}` is `pako:` plus base64url of the zlib-deflated source (the mermaid.ink form). Plain
  base64url and Kroki's form also work. The CLI makes the URL: `draftably url <file> [--png]`.
  The codec is [`src/lib/render-url.ts`](../src/lib/render-url.ts), which the CLI and the Worker
  share.
- `type` is `draftably` or `mermaid`. Without it, the service detects the language. Mermaid input
  can be a flowchart, sequence, gantt or timeline, also as one fence in Markdown.
- Give the source once: in the path or in `?code=`. Both give the same cache entry and short link.
- `scheme` is `light` (default) or `dark`. `scale` is 1 to 4 (default 2) and changes only a PNG.
- The default `format` is `png` on `/api/v1/render` and in the `render_diagram` tool. The
  `image_url` tool defaults to `svg`.
- Every transport reads its input through `readRequest()` in
  [`request.ts`](../packages/service/src/request.ts). The same input gets the same image, cache
  entry, price and error code everywhere.

### MCP tools

| Tool               | Output                                                      | Credits      |
| ------------------ | ----------------------------------------------------------- | ------------ |
| `render_diagram`   | A PNG as an image, or SVG as text, plus a free image URL    | PNG 2, SVG 1 |
| `validate_diagram` | Errors and layout warnings with line numbers                | free         |
| `convert_mermaid`  | Draftably source and warnings                               | free         |
| `image_url`        | A long image URL; stores nothing                            | free         |
| `share_diagram`    | Short `png`, `svg` and `edit` links                         | free         |
| `language_guide`   | [`skills/draftably/SKILL.md`](../skills/draftably/SKILL.md) | free         |

## Limits

| Limit                      | Value                                         | Where it is set             |
| -------------------------- | --------------------------------------------- | --------------------------- |
| Source                     | 64 KB                                         | `MAX_SOURCE_BYTES`          |
| Encoded source in a URL    | 8 KB; use `POST /api/v1/render` above it      | `MAX_SEGMENT`               |
| POST body                  | 256 KB, then 413                              | `MAX_BODY`                  |
| PNG                        | 8 M pixels                                    | `MAX_PIXELS` (`draw.ts`)    |
| Routing and label work     | 16 M steps for one drawing or check           | `ROUTE_WORK` (`draw.ts`)    |
| Objects, edges, depth      | The runtime's defaults: 500, 1,200, 12        | `src/runtime/render.ts`     |
| CPU for one request        | 5,000 ms                                      | `wrangler.jsonc`            |
| Anonymous drawings         | 60 a minute per address (also `/api/edit`)    | `ANON_LIMIT`                |
| Calls with a key           | 600 a minute per key (per account for an app) | `KEY_LIMIT`                 |
| New short links            | 30 a minute per address                       | `LINK_LIMIT`                |
| Sign-in emails             | 10 a minute per address                       | `LOGIN_LIMIT`               |
| Sign-in links to one email | 5 unexpired links                             | `sendLoginLink` (`auth.ts`) |

- **Route work.** The limit counts work, not time, so the same source always draws the same. A
  drawing that runs out still returns, with `X-Draftably-Routing: rough` or `stopped`. The CLI has
  no such limit.
- **Pixels.** resvg-wasm uses about 8.5 bytes a pixel, and a Worker isolate has 128 MB.
- Only a cache miss counts against the anonymous limit. A key skips it and spends credits.
- Diagram links use the runtime's `safe` policy. A web `config link-base=` resolves relative links.
  Hosted images can't read local files, so `src=` code files and relative links with a local base
  are not drawn.

## Errors

REST answers `{"error": {code, message, line?}}`. An image route draws the error as an SVG or PNG
with the error status, so an image tag shows why; it also sends `X-Draftably-Error` and
`X-Draftably-Error-Code`. An MCP tool returns a tool error with the code in
`_meta["draftably/error"]`. `GET /api/link` and `POST /api/link` answer `error: …` as text unless
`?format=json`.

| Code                | Status | Meaning                            |
| ------------------- | -----: | ---------------------------------- |
| `ERR_SOURCE`        |    400 | A bad source or option.            |
| `ERR_AUTH`          |    401 | No key, or a wrong or revoked one. |
| `ERR_LIMIT_BALANCE` |    402 | Out of credits.                    |
| `ERR_NOT_FOUND`     |    404 | No such short link or `/v1` route. |
| `ERR_SHARE`         |    409 | A short-link id collision.         |
| `ERR_TOO_LARGE`     |    413 | A body over 256 KB.                |
| `ERR_LIMIT_BURST`   |    429 | A rate limit.                      |

## Caching

GET image URLs, short links, `/api/v1/render` and `render_diagram` share one edge cache. The key
holds the source hash, format, type, scheme, PNG scale, runtime version and deploy ID, so a deploy
never serves an older deploy's image. A cache hit is free on every route. `X-Draftably-Cache` says
`hit` or `miss` on image and REST answers.

An anonymous image is `Cache-Control: public, max-age=86400` with `Vary: Authorization`. The URL
carries no version, so it is not marked immutable. A Mermaid gantt chart can change with the date:
its image expires at the next UTC midnight. Keyed answers and error images are `no-store`.

## Credits

- An SVG costs 1 credit and a PNG 2. Cache hits, validate, convert, the guide, balance and short
  links are free.
- Each account gets 1,000 free credits a month. They do not roll over and are spent first. Bought
  credits do not expire.
- The service checks the balance, draws, then spends with one guarded `UPDATE`. A failed render, or
  one cut off at the CPU limit, costs nothing. Parallel calls can't overdraw.
- Anonymous image URLs spend no credits.
- Paid credits are off until both `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are set with
  `pnpm exec wrangler secret put` in `packages/service`. The pack prices in `PACKS`
  ([`stripe.ts`](../packages/service/src/stripe.ts)) are placeholders: 25,000 credits for $5 and
  150,000 for $25.
- The webhook credits each paid Checkout session once. An unmatched purchase is logged with its
  session ID for a manual credit.

## Short links

The id is 12 base32 characters of the SHA-256 of the source type and source, so one source always
gets one link. Only a source that draws is stored; a bad one gets 400 with the line. No key is
needed, a link that exists is free of the new-link limit, and a keyed call records the account.
The answer lists `png`, `svg` and `edit` URLs, a
Markdown line (text only) and the source's warnings; `?format=json` gives JSON. `png` is absent
when the image would be over the pixel limit.

`GET /api/link` exists because some web agents can only GET. Percent-encode the whole `?code=`
value: a raw `#` ends the URL, `&` starts a new parameter and `+` reads as a space.

Anyone with a link can read the source. To delete one after an abuse report (cached images expire
within a day), run in `packages/service`:

```sh
pnpm exec wrangler d1 execute draftably-service --remote --command "DELETE FROM shares WHERE id = '<id>'"
```

## Sign-in, keys and apps

Sign-in is a one-use link sent by Cloudflare Email Service from `login@draftably.dev`. It lasts 15
minutes. The link opens a page that names the account, and only its button spends the token, because
mail scanners open links. A session lasts 30 days. There is no other identity provider.

An API key is `dft_<id>.<secret>`, made on `/account`. The database keeps only a SHA-256 of the
secret.

`@cloudflare/workers-oauth-provider` wraps the Worker ([`oauth.ts`](../packages/service/src/oauth.ts)).
It publishes the metadata, registers clients (`/oauth/register`, or a Client ID Metadata Document),
and runs `/oauth/token` (PKCE, refresh, revocation). It keeps clients, grants and hashed tokens in
the `OAUTH_KV` namespace. A grant lives 30 days from its last refresh. `/authorize` is the
service's own page: sign-in by email, then consent. A 401 from `/mcp` names the metadata URL, which
is how a client finds the flow. An API key on `/mcp` works as it does on REST. Disconnecting an app
on `/account` writes `app_revocations` in D1, which every app call checks.

### Connect over MCP

The server is `https://draftably.dev/mcp`. Chat apps use OAuth: sign in, then press Allow.

- **ChatGPT** (Developer mode): Settings → Apps & Connectors → Advanced settings, turn on Developer
  mode. Create a connector with the URL and OAuth.
- **claude.ai and Claude Desktop**: Settings → Connectors → Add custom connector.
- **Claude Code**, with a key:

  ```sh
  claude mcp add --transport http draftably https://draftably.dev/mcp \
    --header "Authorization: Bearer dft_..."
  ```

- **Codex**, with the key in `DRAFTABLY_API_KEY`:

  ```sh
  codex mcp add draftably --url https://draftably.dev/mcp --bearer-token-env-var DRAFTABLY_API_KEY
  ```

- **Cursor** (`~/.cursor/mcp.json`) and other JSON clients:

  ```json
  {
    "mcpServers": {
      "draftably": {
        "type": "http",
        "url": "https://draftably.dev/mcp",
        "headers": { "Authorization": "Bearer dft_..." }
      }
    }
  }
  ```

## Data

D1 database `draftably-service`; the schema is in
[`migrations/`](../packages/service/migrations).

| Table             | Holds                                                              |
| ----------------- | ------------------------------------------------------------------ |
| `accounts`        | Email, this month's grant, bought credits.                         |
| `keys`            | API key ids, secret hashes, labels, use and revoke times.          |
| `ledger`          | One row per spend or purchase.                                     |
| `sessions`        | Hashed browser sessions.                                           |
| `login_tokens`    | Hashed sign-in links.                                              |
| `shares`          | Short-link sources, their notes, the account and a hash of the IP. |
| `app_revocations` | Disconnected OAuth grants.                                         |
| `mcp_calls`       | Every MCP tool call: full arguments (the source) and the reply.    |

Nothing deletes old `mcp_calls` or `shares` rows.

## Run it locally

Install once with `pnpm install`. Apply the migrations to the local D1, then start the Worker on
`http://localhost:8787`:

```sh
pnpm --dir packages/service exec wrangler d1 migrations apply DB --local
```

```sh
pnpm service:dev
```

Try `http://localhost:8787/api/health`. Local `wrangler dev` sends no email: it writes each message
to a file and logs the path, so open the sign-in link from there. Local runs use no Cloudflare
resources.

## Checks

- `pnpm prove:service-boundary` (in CI and before each deploy): one input through every transport
  gives the same bytes or error, and the same price.
- `pnpm prove:service` (not in CI): every tracked `.draft` and Mermaid input against the runtime
  and the CLI, plus credits, OAuth, sign-in, Stripe and short links. `--base <url>` checks a
  deployed service.

Both start their own local Worker. [CHECKS.md](CHECKS.md#render-service) has details.

## Deploy

Merge to `main`. The `Deploy the API to Cloudflare` workflow
([`deploy-api.yml`](../.github/workflows/deploy-api.yml)) runs on a push that changes `packages/`,
`pnpm-lock.yaml` or the workflow file. It runs the boundary proof, applies new D1 migrations, then
runs `pnpm service:deploy`. Run it by hand to redeploy. It needs the repository secrets
`CLOUDFLARE_API_TOKEN` (Workers Scripts Edit and D1 Edit) and `CLOUDFLARE_ACCOUNT_ID`.

The Worker also bundles code from `src/` and the skill file. A push that changes only those does not
start the workflow: run it by hand, or wait for the next push that matches.

To deploy from a laptop, from a checkout of `main`:

```sh
pnpm --dir packages/service exec wrangler d1 migrations apply DB --remote
```

```sh
pnpm service:deploy
```

The API workflow does not deploy the site. The release workflow deploys it after it publishes to
npm. For a change under `site/`, you can also run `Deploy the site to Cloudflare` (or
`pnpm site:deploy`). Deploy `draftably-api` before the site on a new account: the site's service
binding needs it.

The bindings are in [`wrangler.jsonc`](../packages/service/wrangler.jsonc): D1 `DB`, KV `OAUTH_KV`,
Email Service `EMAIL` and the four rate limits. `draftably.dev` is a Cloudflare zone and an Email
Service sending domain. Email Service is in beta, and a new account starts with a small daily quota. Its `proof` environment is for the local proofs and is never deployed.

## Watch it in production

Workers Logs, Traces and Issues are on. A deploy without the `observability.issues` key turns Issues
off. [observability.md](../packages/service/docs/observability.md) lists the log fields, spans and
queries.

- `pnpm o11y` prints a brief with the next actions. It needs its own API token.
- `pnpm service:calls` prints stored MCP calls from the deployed D1.

## Why it is built this way

- **PNG in the Worker.** resvg-wasm and the CLI's fonts draw in one Worker, so a PNG matches
  `draftably inspect --png` with no Container cold start. The cost is the pixel limit.
- **Credits in D1.** One guarded statement spends atomically, and keys, balances and history are in
  one database. KV has no atomic decrement.
- **No Durable Objects.** The MCP server is stateless.
