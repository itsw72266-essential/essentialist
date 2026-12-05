This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

This app uses [pnpm](https://pnpm.io). Enable Corepack once (Node 20+):

```bash
corepack enable
```

Install dependencies and run the development server:

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.js`. The page auto-updates as you edit the file.

### Other commands

```bash
pnpm build
pnpm start
pnpm lint
pnpm backfill:fr
```

## Deploy to Cloudflare Workers

This project uses vinext, Cloudflare's recommended Next.js-on-Workers path.
The regular Next.js scripts remain available; use the vinext scripts to check
the Cloudflare runtime:

```bash
pnpm dev:vinext
pnpm build:vinext
pnpm start:vinext
```

After signing in to Cloudflare, deploy the Worker:

```bash
pnpm exec cf auth login
pnpm deploy:vinext
```

The Cloudflare `cf` CLI currently requires Node.js 22.23+, 24.22+, or 26.12+.
The deployment provisions the `VINEXT_KV_CACHE` namespace for persistent
Next.js data caching.

The first deployment creates a `workers.dev` URL. Configure the app's runtime
variables in the Cloudflare dashboard under **Workers & Pages >
essentialist-makeup-store > Settings > Variables and Secrets**. Store sensitive
values as secrets, not in source control; `.env.local` is only for local
development. Provide `NEXT_PUBLIC_*` values in the deployment build environment
as they are embedded into the client bundle.

For a secret, you can also run `pnpm exec wrangler secret put SECRET_NAME` and
enter its value when prompted.

After confirming the deployed site works, add a custom domain from the Worker’s
**Settings > Domains & Routes**. If Cloudflare asks to manage the domain’s DNS,
follow the nameserver instructions in Cloudflare and update them at the domain
registrar; you do not need to transfer the domain registration from Vercel.

The compatibility check reports incomplete support for Next.js Cache Components,
which this app uses. Treat the first deployment as a staging test and verify
page caching, product images, authentication, and checkout before directing
production traffic to it. Configure reachable production service URLs and
credentials in Cloudflare for any external API or database services. The check
does not validate the app's third-party SDKs or their network compatibility with
Workers.

The current vinext 1.4.7 release also has a known client-reference hydration
issue in production builds. Do not direct production traffic to this Worker
until the upstream fix is released and the deployed client has been verified.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Vercel detects `pnpm-lock.yaml` and installs with pnpm automatically.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
