// Deliberately plain JS/JSDoc, not next.config.ts: `next start` in the production Docker image
// runs against a `--prod` pnpm deploy that excludes devDependencies (including `typescript`).
// A `.ts` config file would force Next.js to fall back to auto-installing TypeScript at
// container startup — which fails offline / without publish access to `@groweasy/shared` on
// the public registry. A `.mjs` config needs no compiler at runtime. (This is Next.js's own
// documented recommendation for exactly this scenario.)

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@groweasy/shared'],
  // Linting is handled by the monorepo-root ESLint flat config (`pnpm lint`), which already
  // includes `next/core-web-vitals` scoped to this app — running Next's own build-time lint
  // pass here would just re-run a duplicate, less-configurable copy of the same checks.
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
