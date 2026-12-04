# Draftably render service

One Cloudflare Worker: GET image URLs, short links, a keyed REST API, an MCP server with OAuth, and
the account page. [docs/SERVICE.md](../../docs/SERVICE.md) has the endpoints, limits, credit rules,
local setup and deploy steps.

## Diagrams

The `.draft` files in [docs/](docs) show how the service works. Open them with
`pnpm draftably open packages/service/docs`.

- [1-architecture](docs/1-architecture.draft): the routes, the shared render path, and the
  Cloudflare and outside services they use. Its states show the free, keyed and purchase paths.
- [2-render-flow](docs/2-render-flow.draft): the cache, rate limit and credit checks for one render.
- [3-draw-pipeline](docs/3-draw-pipeline.draft): how `draw()` turns Draftably or Mermaid into SVG
  or PNG.
- [4-data-model](docs/4-data-model.draft): the D1 tables.
- [5-buy-credits](docs/5-buy-credits.draft): sign-in, Stripe Checkout and the webhook.
- [6-domains](docs/6-domains.draft): how `draftably.dev` serves the site and, through the site
  Worker, the API.

## Work on it

```sh
pnpm service:dev        # wrangler dev on http://localhost:8787
pnpm prove:service      # every .draft and Mermaid input in the repo, PNG pixels, credits, API
```

Before the first run, apply the local D1 migrations ([Run it locally](../../docs/SERVICE.md#run-it-locally)).

## Watch it in production

Workers Logs, Traces and Issues are on. [docs/observability.md](docs/observability.md) lists the
log fields, the spans, and the dashboard query for each production question.
