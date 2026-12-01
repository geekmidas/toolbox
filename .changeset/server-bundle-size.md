---
'@geekmidas/cli': patch
'@geekmidas/emailkit': minor
---

A production server bundle carries only what it runs

`gkm build --production` bundled each server, worker and processor into one
file, and that file carried about a fifth more than the process ever ran.
Constructs load their optional peers with `import()` — `@geekmidas/emailkit`
for an `Email` — and in a single file esbuild wraps what a dynamic import
reaches in lazy initialisers, which keeps modules it would otherwise drop.
emailkit's one `render` from React Email's barrel brought every component with
it, Prism and Tailwind included. react-dom's development server build came too,
since nothing told esbuild the bundle was for production.

- **Split bundles.** Each bundle is its entry plus a directory of chunks beside
  it, named after the bundle: `server.mjs` and `server.chunks/`,
  `worker-jobs.mjs` and `worker-jobs.chunks/`. What a construct loads when it
  runs is a chunk of its own, tree-shaken like everything else. The generated
  Dockerfiles copy the chunks with the entry; a stale build's chunks are
  cleared first.
- **A bundle is production, built and run.** `process.env.NODE_ENV` is
  defined as `"production"`, so esbuild drops the development branches. A
  define only replaces the expression where it is written, so the bundle also
  sets `NODE_ENV=production` before anything else runs: `process.env[key]`,
  a destructured `NODE_ENV` and envkit's `get('NODE_ENV')` agree with it.
  Every deploy already sets it; a bundle started with another value warns
  (`ProductionBundle`) and runs as production. `NODE_ENV` is how the code
  runs, not where — a deployed `dev` stage is still a production build, and
  its stage is `STAGE`.
- **emailkit renders with `@react-email/render`** and peers on it instead of
  `@react-email/components`, which it never used beyond `render`. Templates
  still import components from wherever they like. Install the new peer beside
  the components: `pnpm add @react-email/render`. `gkm init` adds it.

kitchen-sink's API server goes from 6.9 MB to 5.5 MB.
