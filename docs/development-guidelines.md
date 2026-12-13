# Development Guidelines

## Where does my change belong?

Use this decision tree before opening a file:

```
Does the change affect what end-users install (the npm package)?
  YES → lib/src/**
  NO  → Does it affect the interactive viewer or documentation site?
          YES → site/**
          NO  → Is it a demo scenario for manual / exploratory testing?
                  YES → demo/src/**   (demo app only)
```

### `lib/**` — the library

Use this area when you are:
- Adding or modifying graph extraction logic.
- Implementing a new output adapter.
- Changing the `GraphOutput` type or JSON Schema.
- Modifying module configuration options (`NestGraphInspectorModuleOptions`).
- Fixing bugs in `NestGraphInspectorSetup`, an adapter, or a port.
- Adding or extending Direct Run / runtime trace behaviour.

Do **not** import frontend packages (`vue`, `nuxt`, browser globals) here.  
Do **not** use Express or Fastify; the HTTP layer uses plain `node:http`.

### `demo/src/**` — demo application

Use this area only to:
- Add, modify, or remove modules/providers that demonstrate library capabilities.
- Reproduce bugs using realistic NestJS scenarios.
- Change what the documentation site demonstrates — the site runs this
  application in the visitor's browser.
- Change how the demo is packaged for the site
  (`demo/scripts/build-nodepod-payload.ts`). The application itself stays an
  ordinary NestJS project: anything the browser runtime needs differently
  belongs in that build, not in `demo/src`.

Changes here must **not** affect the library public API.  The demo app's
`AppModule` imports `NestGraphInspectorModule.forRoot()` as any consumer would.

### `site/**` — documentation + interactive viewer

Use this area when you are:
- Adding or updating documentation pages (`site/content/**`).
- Fixing or improving viewer UI, stores, composables, or components.
- Adjusting how the viewer reads, validates, or renders a `GraphOutput`.
- Changing how the site boots the in-browser demo or talks to it
  (`site/app/stores/nodepod-demo.ts`,
  `site/app/composables/use-nodepod-demo-graph.ts`,
  `site/app/utils/nodepod-demo-endpoint.ts`).

You may import TypeScript types from the library via the `@library` path alias,
but **never import library runtime code** (services, decorators, DI containers).

---

## Backward compatibility

### Library (public npm package)

- All exports listed in `lib/src/index.ts` are
  considered public API.  Do not remove or rename them without a major version
  bump.
- `NestGraphInspectorModuleOptions` fields must remain optional-compatible.
  Adding a required field is a breaking change.
- `GraphOutput` schema changes that drop or rename fields are breaking.
  Additive optional fields do not require a version bump, but the JSON Schema
  `const: '3'` must be updated when the shape changes meaningfully.
- Output adapters implement `OutputAdapter<Config>`; the interface signature
  must stay stable.

### Site

- The site's minimum supported graph version is pinned to
  `MINIMUM_SUPPORTED_GRAPH_OUTPUT_VERSION = 3` in
  `site/app/stores/graph-inspector.ts`.  Update this constant when older
  payloads should be rejected.
- The site's compatibility check is the user-facing guard; keep it aligned with
  library releases.

---

## Public API and export rules

The library entry point is:

```
lib/src/index.ts
```

Rules:
1. Every symbol intended for consumers must be re-exported from `index.ts`.
2. Internal helpers (e.g. `HttpServeAdapter`, port implementations, internal
   type aliases) should **not** be added to `index.ts` unless explicitly needed
   by consumers.
3. The `@library` alias in the site imports types directly from source (not via
   the npm entry point); this is acceptable for types only and must not become
   a pattern for importing runtime code.

---

## Testing and validation commands

### Library unit tests

```bash
cd library
pnpm test            # runs Jest (*.spec.ts files in src/ and libs/)
pnpm test:watch      # watch mode
pnpm test:cov        # coverage report
```

Test files live alongside the source they test (`*.spec.ts` co-located in
`lib/src/adapters/` and at `lib/src/`).

### Library CLI export e2e

```bash
pnpm --filter nest-graph-inspector run test:e2e:cli   # the export CLI compiled and run with node against fixture projects
```

`lib/src/cli/root-module-detection.e2e.spec.ts` matches Jest's `*.spec.ts`
pattern, so the library's `test` — and `verify` — run it too. CI also runs it
alone, in its CLI export e2e job on every Node release from 20 to 26.

### Demo e2e tests

```bash
pnpm --filter nest-graph-inspector-demo run test:e2e          # Jest, test/jest-e2e.json: security, REST, export, and the demo run as a process
pnpm --filter nest-graph-inspector-demo run test:e2e:browser  # Playwright: the viewer in Chromium against the demo run as a process
```

The browser suite needs the library, the demo payload and the generated site
built first — see `CONTRIBUTING.md`. Both start the demo on its fixed ports.
`verify` runs neither; CI runs them in its Demo e2e and Viewer e2e (browser)
jobs.

### Library linting and formatting

```bash
cd library
pnpm lint            # ESLint with auto-fix
pnpm format          # Prettier
```

### Site linting and type checking

```bash
cd site
pnpm lint            # ESLint
pnpm typecheck       # nuxt typecheck (vue-tsc)
```

### Site utility tests (assert-based, no framework)

Plain Node.js test scripts exist in `site/app/utils/`:

```bash
pnpm --filter nest-graph-inspector-site run test
```

They are TypeScript, so they run through Node's type stripping — which is what
the `test` script passes. Running one file on its own needs the same flag:

```bash
cd site
node --experimental-strip-types --test app/utils/nodepod-demo-endpoint.test.ts
```

These use `node:assert` and print `ok` on success, and fail the run by throwing.

### Library dev server (for manual graph inspection)

```bash
cd library
pnpm dev    # starts the demo app; viewer URL is printed to console
            # sets ____DEV_VIEWER_BASE_URL=http://localhost:3000
```

### Site dev server

```bash
cd site
pnpm dev    # Nuxt dev server (connects to library dev for live graph)
```

### Running the demo inside the site

The site's own demo is the demo application running in the browser, so it has to
be packaged before the site can serve it:

```bash
pnpm run dev    # from the root: builds the library, then the demo payload,
                # then runs the demo app and the site together

pnpm --filter nest-graph-inspector-demo run build:nodepod
                # refreshes the payload on its own after a demo change
```

`build:nodepod` runs `nest build` before
`demo/scripts/build-nodepod-payload.ts`, because the bundle has to be made from
the TypeScript output — that is what carries the decorator metadata Nest
resolves constructor dependencies from.  The payload is written to
`site/public/nodepod-demo/` and is gitignored, so it must be built before
`nuxt generate` in any fresh checkout; the CI and deploy workflows have a
dedicated step for it.

---

## Adding a new graph capability

Follow these steps to keep implementation, demo, and frontend concerns
separated.

### 1. Define the data contract first

Add or extend types in:

```
lib/src/types/
```

Update the JSON Schema in `graph-output.schema.ts` if the `GraphOutput` shape
changes.  If the change is breaking, increment `GRAPH_OUTPUT_SCHEMA_VERSION`.

Re-export new types from `index.ts`.

### 2. Implement extraction in the library

Add or modify graph building in `GraphOutputBuilder` (`graph-output.builder.ts`).
Both the running inspector (`NestGraphInspectorSetup`, which extends it) and
the CLI export build their graph there, so a change lands in both; output
dispatch stays in `NestGraphInspectorSetup`.

Write a `*.spec.ts` unit test alongside the implementation.  Use
`@nestjs/testing` + Jest mocks to keep tests isolated.

If the capability adds a new output channel, implement `OutputAdapter<Config>`,
register it as a provider in `NestGraphInspectorModule`, and add it to the
adapter dispatch in `NestGraphInspectorSetup`.

### 3. Update the demo application

Add a representative module, provider, or scenario to `demo/src/` that
exercises the new capability.

Run `pnpm dev` in `demo/` and confirm the new data appears in
`/output.json`.

### 4. Refresh the demo payload the site runs

```bash
pnpm --filter nest-graph-inspector-demo run build:nodepod
```

The site boots this payload in the visitor's browser, so a demo change is not
visible on the site until the payload is rebuilt.  Nothing needs to be copied
into `site/public/` by hand — the script writes there, and the directory is
gitignored.

### 5. Update the viewer (site)

If the new capability has a UI dimension:
- Import only TypeScript types (not runtime code) via `@library`.
- Add or update utility functions in `site/app/utils/`.
- Write an assert-based test (no framework) for any non-trivial logic.
- Update or add Vue components / composables in `site/app/`.

Do not fetch data from the library directly; read it from the already-loaded
`GraphOutput` in the Pinia store.

### 6. Update documentation

Add or update MDC pages in `site/content/`.  
Update `docs/graph-contract.md` if the contract changed.

---

## Open questions

- There is no monorepo-level `pnpm-workspace.yaml`; workspace membership is
  inferred by convention. Confirm whether `lib/`, `demo/`, and `site/` are
  officially in the same pnpm workspace.
