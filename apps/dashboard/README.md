# Cakeshop Dashboard (`@bakery/dashboard`)

Dashboard operasional Cakeshop Management Platform berbasis TanStack Start, React, dan Tailwind CSS, dengan target deployment Cloudflare Workers (via Nitro).

## Development

```sh
bun install
bun --filter @bakery/dashboard dev
```

## Build & Deploy (Cloudflare Workers)

```sh
bun --filter @bakery/dashboard build
bun --filter @bakery/dashboard deploy
```

## Built with

- TanStack Start & TanStack Router
- TypeScript
- React 19
- Tailwind CSS v4
- Nitro (Cloudflare Workers)
