# Public API Reference — `nest-graph-inspector`

**Package version inspected:** 0.3.0  
**Entry point:** `nest-graph-inspector` → `dist/libs/nest-graph-inspector/src/index.js`  
**Type entry point:** `dist/libs/nest-graph-inspector/src/index.d.ts`

---

## How the public surface is defined

The package's `exports` map points a single condition (`"."`) to `index.js`/`index.d.ts`.
Everything re-exported from `index.ts` is the intended public API.

`index.ts` re-exports these source files wholesale, alongside named exports of
the access-token and rate-limiter surface:

```ts
export * from './nest-graph-inspector.module';   // class + consts
export { DEFAULT_IGNORE_OPTIONS, DEFAULT_IGNORE_PATHS } from './nest-graph-inspector.module';
export * from './nest-graph-inspector.type';     // config types
export * from './types/graph-output.schema';     // schema constant + object
export * from './types/graph-output.type';       // graph output types
export * from './types/graph-layout.schema';     // layout schema, constants, validator
export * from './types/graph-layout.type';       // graph layout types
export * from './types/direct-run.type';         // trace / direct-run types
```

The package's `files` field ships the full compiled `src/` tree, so consumers can
reach internal modules via deep imports (e.g. `nest-graph-inspector/src/adapters/…`).
Those deep paths are **not** in the `exports` map and are **not** part of the
supported public API.

Besides `index.ts`, the package's `bin` is public: the `nest-graph-inspector`
command, its options, exit codes, and output — see
[Command line](#command-line--nest-graph-inspector).

**Intended consumers:**

- **NestJS application developers** — import `NestGraphInspectorModule` to add the
  inspector to their app.
- **Tooling and CI authors** — import `GraphOutput` and related types to consume or
  validate the JSON graph artifact.
- **Viewer / frontend code** — imports `GraphOutput` and `DirectRun*` types via the
  `@library` alias (type-only, not runtime).

---

## Breaking changes

### Unreleased — the default `node_modules` pattern now hides installed packages

The default `ignore` is unchanged, `{ paths: ['**/node_modules/**'] }`, but it
now does what it says. A class's file is also the file the running class was
loaded from (see [Which source file a class has](#nestgraphinspectorignoreoptions)),
so modules, providers, and controllers that come from installed packages —
`InternalCoreModule`, `ModuleRef` and `ApplicationConfig` in every module, and
third-party modules such as a config or ORM module — are left out of the
default graph, are not instrumented for runtime tracing, and are not Direct
Run targets. An application provider that injects one keeps the dependency,
so the edge to the package's module stays; Nest's own providers named in
`nestCoreProviders` still gather under `NestJSCoreModule`.

**What a consumer must do:** nothing, unless the graph should keep showing
installed packages. To do that, turn path matching off, or replace the default
with your own patterns:

```ts
NestGraphInspectorModule.forRoot({
  ignore: { paths: [] },
});
```

### 0.15.1 — `ignore` defaults to `node_modules` paths only

The default `ignore` is now `{ paths: ['**/node_modules/**'] }`
([`DEFAULT_IGNORE_OPTIONS`](#default_ignore_options-and-default_ignore_paths)).
The default module list (`InternalCoreModule`, `NestGraphInspectorModule`) and
provider list (`ModuleRef`, `ApplicationConfig`) are gone, so a graph built
with the default shows `InternalCoreModule` among every module's imports and
`ModuleRef` and `ApplicationConfig` among every module's providers. The
inspector's own module stays out of the graph regardless; see
[`NestGraphInspectorIgnoreOptions`](#nestgraphinspectorignoreoptions).

**What a consumer must do:** nothing, unless the graph should keep hiding those
framework classes. To do that, name them and keep the default paths:

```ts
import { DEFAULT_IGNORE_PATHS, NestGraphInspectorModule } from 'nest-graph-inspector';

NestGraphInspectorModule.forRoot({
  ignore: {
    modules: ['InternalCoreModule'],
    providers: ['ModuleRef', 'ApplicationConfig'],
    paths: [...DEFAULT_IGNORE_PATHS],
  },
});
```

### 0.15.0 — `ignoreProvider` and `ignoreImport` are replaced by `ignore`

`NestGraphInspectorModuleOptions` no longer accepts `ignoreProvider` or
`ignoreImport`. Both are folded into one `ignore` object
([`NestGraphInspectorIgnoreOptions`](#nestgraphinspectorignoreoptions)), which
also ignores controllers, matches by `RegExp` and glob as well as exact name,
and matches route and source file paths.

**What a consumer must do:** move the arrays under `ignore`. Passing either old
key is now a type error.

```ts
// before
NestGraphInspectorModule.forRoot({
  ignoreProvider: ['ModuleRef', 'ApplicationConfig', 'MetricsService'],
  ignoreImport: ['InternalCoreModule', 'NestGraphInspectorModule', 'HealthModule'],
});

// after
NestGraphInspectorModule.forRoot({
  ignore: {
    providers: ['ModuleRef', 'ApplicationConfig', 'MetricsService'],
    modules: ['InternalCoreModule', 'NestGraphInspectorModule', 'HealthModule'],
  },
});
```

Defaults apply category by category: configuring `providers` replaces only
the default for providers, exactly as `ignoreProvider` did. The defaults
themselves have since changed; see the entry above.

### Unreleased — the Ollama proxy is gone

The `viewer` output no longer accepts an `ollama` option, and
`NestGraphInspectorOllamaProxyOptions` is no longer exported. The library no
longer opens a proxy of any kind: the viewer's AI chat now runs the model
entirely in the visitor's browser on WebGPU, so there is no model server for the
library to forward requests to.

**What a consumer must do:** delete the `ollama` key from the `viewer` output.
The option is gone rather than deprecated, so passing it is a type error, and
importing `NestGraphInspectorOllamaProxyOptions` no longer compiles.

```ts
// before
NestGraphInspectorModule.forRoot({
  outputs: [{
    type: 'viewer',
    ollama: { origin: 'http://localhost:11434', path: '/ollama' },
  }],
});

// after
NestGraphInspectorModule.forRoot({
  outputs: [{ type: 'viewer' }],
});
```

Nothing else about the `viewer` output changes — the graph endpoint, the access
token, and Direct Run are untouched. The AI chat now needs a WebGPU-capable
browser instead of a reachable Ollama daemon.

---

## Public entry point

### `NestGraphInspectorModule`

| | |
|---|---|
| **Kind** | Class (NestJS `@Module`) |
| **Source** | `src/nest-graph-inspector.module.ts` |
| **Stability** | Stable |
| **Documented** | Yes — README, installation guide, configuration docs |

The root NestJS module consumers import. Extends `ConfigurableModuleClass`, which
adds two static factory methods generated by `ConfigurableModuleBuilder`:

| Method | Signature | Purpose |
|---|---|---|
| `NestGraphInspectorModule.forRoot(options?)` | `(options: NestGraphInspectorModuleOptions) → DynamicModule` | Configure the module with explicit options |
| `NestGraphInspectorModule.forRootAsync(options)` | `(options: ConfigurableModuleAsyncOptions<…>) → DynamicModule` | Configure asynchronously (e.g. from `ConfigService`) |

Using `NestGraphInspectorModule` without calling `forRoot` applies `defaultOptions`
(viewer output on port 53371 with Direct Run enabled).

**Example:**
```ts
import { NestGraphInspectorModule } from 'nest-graph-inspector';

@Module({
  imports: [NestGraphInspectorModule],           // uses defaultOptions
  // or:
  imports: [NestGraphInspectorModule.forRoot({
    outputs: [{ type: 'json', path: 'graph.json' }],
  })],
})
export class AppModule {}
```

---

### `defaultOptions`

| | |
|---|---|
| **Kind** | Exported `const` |
| **Source** | `src/nest-graph-inspector.module.ts` |
| **Stability** | Uncertain — see note |
| **Documented** | No |

The default `NestGraphInspectorModuleOptions` object applied when the module is
imported without `forRoot`. Current value:

```ts
{
  outputs: [{
    type: 'viewer',
    host: '0.0.0.0',
    port: 53371,
    directRun: { path: '/direct-run' },
  }],
  ignore: { paths: ['**/node_modules/**'] },     // DEFAULT_IGNORE_OPTIONS
  nestCoreModuleName: 'NestJSCoreModule',
  nestCoreProviders: ['ModuleRef', 'ApplicationConfig', 'Reflector', 'REQUEST', 'INQUIRER'],
}
```

**Note:** This constant is re-exported via `export * from './nest-graph-inspector.module'`
but carries no documented stability guarantee. It appears to be a module-level
implementation detail that became public incidentally. Consumers should not depend
on this value being stable. See [Exports that may not belong](#exports-that-may-not-belong).
To build on the default `ignore`, use the constants below instead.

---

### `DEFAULT_IGNORE_OPTIONS` and `DEFAULT_IGNORE_PATHS`

| | |
|---|---|
| **Kind** | Exported `const`s |
| **Source** | `src/nest-graph-inspector.module.ts` |
| **Stability** | Stable |
| **Documented** | This document, JSDoc |

```ts
const DEFAULT_IGNORE_PATHS = ['**/node_modules/**'] as const;
const DEFAULT_IGNORE_OPTIONS: NestGraphInspectorIgnoreOptions = {
  paths: [...DEFAULT_IGNORE_PATHS],
};
```

`DEFAULT_IGNORE_OPTIONS` is the `ignore` applied when none is configured, and
`defaultOptions.ignore` is the same object. Both are exported by name so a
consumer can extend the defaults rather than replace them. Configuring
`paths` replaces `DEFAULT_IGNORE_PATHS` entirely, so spread it into the new
list to keep it:

```ts
NestGraphInspectorModule.forRoot({
  ignore: { paths: [...DEFAULT_IGNORE_PATHS, '**/legacy/**'] },
});
```

Treat both as read-only. Neither is frozen, and mutating one changes the
default for every inspector in the process.

---

## Command line — `nest-graph-inspector`

| | |
|---|---|
| **Kind** | Executable — `package.json` `bin` |
| **Source** | `src/cli/bin.ts` → `dist/cli/bin.js` |
| **Stability** | Experimental — the command is new; its output is the versioned `GraphOutput` |
| **Documented** | Yes — `--help`, README, the "Export Without Running" documentation page |

```
nest-graph-inspector export [options]
nest-graph-inspector --help | --version
```

`export` boots the application's root module in NestJS's preview mode
(`NestFactory.create(root, { preview: true, snapshot: true, abortOnError: false })`,
or `NestFactory.createApplicationContext` when `@nestjs/platform-express` is not
installed), never calls `init()` or `listen()`, and writes the `GraphOutput`
the inspector builds from that container. Nothing is added to `index.ts`.

| Option | Default | Meaning |
|---|---|---|
| `--entry <file>` | Detected | File exporting the root module, compiled JavaScript or — with `--require` — TypeScript. Given, it is used as is and main.ts is not read. Detected, in order: `<outDir>/app.module.js`, `<outDir>/<sourceRoot>/app.module.js`, or the only `app.module.js` under `<outDir>`, from `nest-cli.json`'s `sourceRoot` (default `src`) and the `outDir` (default `dist`) of the tsconfig `nest build` uses; failing that, the root module `<sourceRoot>/<entryFile>.ts` (`.mts`, `.cts`, `.tsx`, `.js`, `.mjs`, `.cjs`; `entryFile` default `main`) passes to the `NestFactory.create`, `createApplicationContext` or `createMicroservice` of `@nestjs/core` — each name resolved in its own scope, so a parameter or local that shadows the import boots nothing, an alias counts only while it holds what it was declared with, and `require()` only when it is CommonJS's own; the module passed is resolved the same way, and its import as the compiler resolves it — `import x = require()` and `require()` in CommonJS mode, an `import` in the mode of main.ts's own format — found by parsing it, not by loading it, and loaded from the file tsc or SWC compiled it to (tsc: beside its source when the tsconfig sets no `outDir`, under an explicit `rootDir` only at its path from it, else under each root directory tsc may infer; SWC: under an `swc` builder's `options.outDir` when it sets one, else the tsconfig's, with its `outFileExtension`, as `@swc/cli` lays it out for Nest CLI 12 or 11 — for `--app`, the application's own builder's options from Nest CLI 12.0.14, the top level's before, and both when no installed Nest CLI can be read) — and not at all when more than one of those places holds it, all but one of them stale. A compiled file another application's build writes as well — that build's own `outDir` and root directories considered; a webpack or rspack build, which writes one bundle, never — is not loaded either. In those two cases, as when nothing is built or the build is a bundle, a `--require` loads the TypeScript source instead, and without one the export fails, saying why (a webpack or rspack build has no other file to load: `compilerOptions.webpack: true`, or a `webpack` or `rspack` builder; with no builder named, monorepo or not, the build is `tsc`'s, as in the Nest CLI). Given or detected, the file about to be loaded is refused when it calls a `NestFactory` method or is an application's entry file, paths compared with symlinks resolved; the modules it imports are not checked |
| `--module <name>` | Detected | Export name of the root module class. Unset: the export main.ts boots, when the entry was found from main.ts; otherwise `AppModule` — but when the file exports no `AppModule`, or an `AppModule` with no `@Module()` metadata (an empty `@Module({})` has none), and exactly one other class with that metadata, that class is used. Set, it also chooses among several root modules main.ts boots — by export name, else by the name main.ts imports it as, or that of a `const` main.ts boots it through; one that names several, one export name from two files, fails, asking for `--entry` and `--module` |
| `--app <name>` | Default project | Application of a Nest CLI monorepo, by its name under `projects` in `nest-cli.json`: its entry is detected as above, from its own settings, else the top level's — an `swc` builder's options as the installed Nest CLI takes them (above) — and the tsconfig `nest build <name>` uses (`tsConfigPath`, else a `tsc` builder's `configPath`) — except that only its own `app.module.js` is taken: the one file where its build writes `<sourceRoot>/app.module.ts`, found as for any root module (under an explicit `rootDir`, only the path tsc writes) — none when more than one is there — and only when no other application's build could write there too; the outDir is never searched, and a bundled application has none. Unset, the default project — the top level of `nest-cli.json` alone — is used; a monorepo whose `nest-cli.json` sets neither `sourceRoot` nor `root` at its top level fails, asking for `--app`, unless the `app.module.js` convention finds an entry first, which is then used as it always has been. When nothing of the application is built, the message names `nest build <name>`. No effect with `--entry` |
| `-o, --out <file>` | `nest-graph.json` | Output file, created with its directories; `-` for stdout |
| `-p, --project <dir>` | Current directory | Project root: `@nestjs/core`, `reflect-metadata`, and `--require` modules resolve from it, and the export runs with it as the working directory |
| `--env-file <file>` | — | Loaded into `process.env` with `process.loadEnvFile()` before the entry is located and before anything is required; repeatable. A variable already set in the environment keeps its value, and a later file wins over an earlier one, as with `node --env-file`. Node.js 20.12 or later; otherwise the command fails, suggesting `--require dotenv/config` |
| `-r, --require <module>` | — | Loaded before anything else, resolved from the project; repeatable |
| `--compact` | Off | One-line JSON, byte for byte what `/output.json` serves; the default is `JSON.stringify(graph, null, 2)`, byte for byte what the `json` output writes |
| `-h, --help` / `-v, --version` | | Help or version on stdout |

`--entry`, `--out`, `--project`, and `--env-file` resolve against the current
directory.
The output carries no trailing newline. Everything else the command prints —
the summary, warnings, Nest's errors, and anything the application writes
through `process.stdout` — goes to stderr; a write straight to file
descriptor 1 is not diverted. An entry Node treats as an ES module (`.mjs`,
or `.js` under `"type": "module"`) is loaded with `import()`, anything else
with `require()`.

| Exit code | Meaning |
|---|---|
| `0` | The graph was written |
| `1` | The export failed (missing entry, no root module export, a file that would start the application, a failed preview bootstrap, an unwritable output) |
| `2` | Invalid command line, including an `--app` that names no project in `nest-cli.json`, names a library, or is given where `nest-cli.json` defines no projects |

**Messages.** Besides the summary, the command says on stderr how it found
the entry when main.ts decided it —
`nest-graph-inspector: entry dist/root.module.js (RootModule, from src/main.ts)`
— each `NestFactory` call it passed over then, whose root module only exists
at runtime or comes from a package, by file and line —
`nest-graph-inspector: skipped src/main.ts:8 NestFactory.createApplicationContext(rootFor(process.env.APP)): its root module is not an import the export can follow`
— and, without `--app` among several applications, which one it took: the
default project, or, for an `app.module.js` found by convention that is not
plainly the default project's own output, that file.
It warns when main.ts boots a module other than the one found by convention —
followed through static re-exports to the file that declares it, an explicit
export of a name before any `export *`, a default-exported class or function
only as `default`, at most three files of re-exports
deep; past that, or wherever the trail cannot be read, no warning is given,
so pass `--entry` and `--module` where it matters — which is
still the one exported, and when main.ts boots it through
`forRoot()`-style calls whose options the export goes without. When a
TypeScript entry loaded with `--require` preloads fails to load, the error
names those preloads and adds that a preload must register the file's
extension and emit decorator metadata, as `--require ts-node/register` does
when the tsconfig it reads sets `emitDecoratorMetadata`.
Where only the
TypeScript source could be loaded and no `--require` was given, it fails with
the command line to run, the user's own plus
`--require ts-node/register` (and `--require tsconfig-paths/register` when the
tsconfig maps `paths`), prefixed with `TS_NODE_PROJECT=<tsconfig>` for a POSIX
shell when the application builds with a tsconfig other than `tsconfig.json`;
it never installs or chooses a loader. Given any `--require`, it loads the
TypeScript source without checking which modules were required, so
`--require tsconfig-paths/register` for path aliases is the caller's to add.

**Options.** The graph is built with the `NestGraphInspectorModuleOptions` the
application registered: `forRoot()` or a plain import of the module is read
from the container, with root-module auto-detection exactly as at runtime.
`forRootAsync()` cannot be read — preview mode runs no factory — so the
defaults apply with the entry module as the root, and the command warns. An
application without the inspector gets the defaults with the entry module as
the root.

**Copies.** When the project resolves its own `nest-graph-inspector` and that
copy is not the one running, the command runs the project's copy instead, if
it ships this bin. `NEST_GRAPH_INSPECTOR_CLI_DELEGATED` marks the hand-over;
it is internal and not meant to be set by hand.

**Differences from a running inspector's graph**: Direct Run metadata of
`useFactory` and `useExisting` providers is absent, since a running inspector
reads it off the value the factory returned or the provider the alias points
at, which preview mode never creates. Provider names and dependencies do not
differ; see [provider names](./graph-contract.md#provider-names).

---

## Configuration types

All exported from `src/nest-graph-inspector.type.ts`.

### `NestGraphInspectorModuleOptions`

| | |
|---|---|
| **Kind** | Interface |
| **Stability** | Stable |
| **Documented** | Yes — configuration docs, JSDoc on each field |

The options object passed to `forRoot()`.

| Field | Type | Required | Default | Purpose |
|---|---|---|---|---|
| `rootModule` | `Type` | No | auto-detected | Entry module for graph traversal |
| `outputs` | `NestGraphInspectorOutput[]` | No | viewer on port 53371 | Output channel configuration |
| `ignore` | `NestGraphInspectorIgnoreOptions` | No | `{ paths: ['**/node_modules/**'] }` (`DEFAULT_IGNORE_OPTIONS`) | Modules, providers, and controllers to omit from the graph, by name, token, route path, or source file path; see [`NestGraphInspectorIgnoreOptions`](#nestgraphinspectorignoreoptions) |
| `nestCoreModuleName` | `string` | No | `'NestJSCoreModule'` | Name for the virtual NestJS core module |
| `nestCoreProviders` | `string[]` | No | `['ModuleRef', 'ApplicationConfig', 'Reflector', 'REQUEST', 'INQUIRER']` | Providers grouped under the virtual core module |
| `directRun` | `NestGraphInspectorViewerDirectRunOptions` | No | `{ allowUnsafeMethods: true, maxBodySizeBytes: 50 MiB }` | Module-wide Direct Run defaults, applied to every `viewer` output that does not set its own `directRun.allowUnsafeMethods` or `directRun.maxBodySizeBytes`; a `viewer` output's own `directRun` wins where it sets a value |
| `ui` | `NestGraphInspectorUiOptions` | No | `{ layout: { saveAs: 'file' } }` | UI-facing settings, applied to every `viewer` and `http` output. Currently holds only `layout.saveAs`; see [Graph layout](#graph-layout-types) |

---

### `NestGraphInspectorIgnoreOptions`

| | |
|---|---|
| **Kind** | Interface |
| **Stability** | Stable |
| **Documented** | This document, JSDoc on each field |

```ts
type IgnorePattern = string | RegExp;

interface NestGraphInspectorIgnoreOptions {
  modules?: IgnorePattern | IgnorePattern[];
  module?: IgnorePattern | IgnorePattern[];      // alias of modules
  providers?: IgnorePattern | IgnorePattern[];
  provider?: IgnorePattern | IgnorePattern[];    // alias of providers
  inject?: IgnorePattern | IgnorePattern[];      // alias of providers
  controllers?: IgnorePattern | IgnorePattern[];
  controller?: IgnorePattern | IgnorePattern[];  // alias of controllers
  paths?: IgnorePattern | IgnorePattern[];
  path?: IgnorePattern | IgnorePattern[];        // alias of paths
}
```

Set on `NestGraphInspectorModuleOptions.ignore`. `IgnorePattern` is exported
too. Each key takes one pattern or an array; a singular key is combined with
its plural form.

| Category | Matched against | Effect |
|---|---|---|
| `modules` | Module class name | The module is omitted together with everything reached only through it: its providers, controllers, and imports |
| `providers` / `inject` | Provider class name and injection token; a symbol token by its description (`'CONFIG'`) or string form (`'Symbol(CONFIG)'`) | Omitted from provider lists, exports, and runtime-trace instrumentation |
| `controllers` | Controller class name | Omitted from controller lists and runtime-trace instrumentation |
| `paths` | A controller's `@Controller()` path, alone and joined with its module's `RouterModule` mount path; a module's mount path; the source file declaring a module, provider, or controller | As for the category of whatever matched |

**Matching.** A `RegExp` is tested with any `g` or `y` flag dropped, so it
answers the same way on every call. A string without `*` matches exactly; with
`*` it is a glob, where `*` matches within one `/`-separated segment and `**`
across segments (`**/` also matches no segment). Under `paths`, both pattern
and path are first normalised to one leading slash, no trailing slash, and `/`
as the only separator, and a plain string also matches every path beneath it:
`'/admin'` matches `/admin` and `/admin/users`, not `/administrator`. Source
file paths are absolute, so match them with a glob such as `'**/legacy/**'` or a
`RegExp`. Source files are looked up whenever `paths` is non-empty, which the
default makes it; `paths: []` turns the lookup off.

**Defaults.** The default is `{ paths: ['**/node_modules/**'] }`, exported as
[`DEFAULT_IGNORE_OPTIONS`](#default_ignore_options-and-default_ignore_paths),
with the path list itself as `DEFAULT_IGNORE_PATHS`. Each category falls back
to its own default only when none of its keys is set:
`ignore: { controllers: ['HealthController'] }` keeps the default paths, while
`ignore: { paths: ['/admin'] }` drops them. Write
`paths: [...DEFAULT_IGNORE_PATHS, '/admin']` to keep both.

**Which source file a class has.** A class can have two files, and a `paths`
pattern that matches either one ignores it: the file that declares a class of
that name in the application's own TypeScript project — the files its
`tsconfig.json` includes — and the file the running class was loaded from.
Installed packages under `node_modules` are not part of that project, so for a
class from an installed package only the second applies; that is what lets the
default pattern hide them. The loaded file is the CommonJS module that exports
the class as a plain property — the file that declares it, not one that
re-exports it — read from Node's module cache when the graph is first built.
A class no loaded CommonJS module exports, such as one an ES module or a
single-file bundle declares, has no loaded file.

**The inspector's own module is never in the graph**, whatever `ignore` says,
and neither its providers nor a re-export of it appear. Tracing the inspector's
own `RuntimeTraceRecorder` would recurse into itself, and its adapters would
otherwise become Direct Run targets.

An ignored provider still appears in the `dependencies` of the providers and
controllers that inject it: `ignore` removes graph nodes, not the edges into
them.

---

### `NestGraphInspectorOutput`

| | |
|---|---|
| **Kind** | Discriminated union type |
| **Stability** | Stable for existing members; `viewer` members marked as evolving in docs |
| **Documented** | Yes — outputs configuration doc |

```ts
type NestGraphInspectorOutput =
  | { type: 'viewer'; origin?: string; host?: string; port?: number;
      path?: string; directRun?: NestGraphInspectorViewerDirectRunOptions; }
  | { type: 'markdown'; path: string }
  | { type: 'json'; path: string }
  | { type: 'http'; origin?: string; host?: string; port?: number; path?: string; }
```

Discriminator: `type` field. Each member configures one output channel.

Layout persistence is not configurable per output. Every `viewer` and `http`
output shares the one module-wide setting,
`NestGraphInspectorModuleOptions.ui.layout.saveAs`; see
[Graph layout](#graph-layout-types).

---

### `NestGraphInspectorViewerOptions`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable — tracks the `viewer` member of `NestGraphInspectorOutput` |
| **Documented** | This document |

```ts
type NestGraphInspectorViewerOptions = Extract<NestGraphInspectorOutput, { type: 'viewer' }>;
```

The `viewer` member of the output union, named so a consumer can type a
viewer output on its own without repeating the `Extract`.

---

### `NestGraphInspectorUiOptions`

| | |
|---|---|
| **Kind** | Interface |
| **Stability** | Stable |
| **Documented** | Yes — configuration docs, this document |

```ts
interface NestGraphInspectorUiOptions {
  layout?: NestGraphInspectorLayoutOptions;
}
```

Set on `NestGraphInspectorModuleOptions.ui`. Currently a single field; grouped
under `ui` so viewer-facing settings have one place to grow into, separate
from graph-extraction options like `ignore`.

---

### `NestGraphInspectorLayoutOptions`

| | |
|---|---|
| **Kind** | Interface |
| **Stability** | Stable |
| **Documented** | Yes — configuration docs, this document |

```ts
interface NestGraphInspectorLayoutOptions {
  saveAs?: 'file' | 'runtime';
}
```

How graph layout is persisted, for every `viewer` and `http` output — this is
a module-wide setting, not configurable per output.

| Value | Behavior |
|---|---|
| `'file'` (default) | Saved to a fixed path, `./.muse` relative to `process.cwd()`. Not configurable. |
| `'runtime'` | Kept purely in memory on `HttpOutputAdapter`; no file is ever read or written. Resets to an empty layout (`{ version: '1', modules: {} }`) on every process restart. |

---

### `NestGraphInspectorViewerDirectRunOptions`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Experimental |
| **Documented** | Yes — `docs/architecture.md` (Direct Run and runtime tracing), this document |

```ts
type NestGraphInspectorViewerDirectRunOptions = {
  enabled?: boolean;            // Defaults to true; false omits Direct Run routes
  path?: string;                 // Path prefix for Direct Run endpoints
  allowUnsafeMethods?: boolean;  // Defaults to true — see below
  maxBodySizeBytes?: number;     // Defaults to 50 MiB; 0 or negative removes the limit
}
```

Controls Direct Run within the `viewer` output. With `enabled: false`, the
viewer still serves graph routes but does not register Direct Run or runtime
trace-history routes.

| Field | Default | Purpose |
|---|---|---|
| `allowUnsafeMethods` | `true` | Permissive (`true`): any callable method found on a provider's prototype chain or instance may be invoked, including ones TypeScript marks `private` or `protected` — that keyword is erased at compile time and is not a runtime boundary. Only `constructor` is refused. On a controller, only a direct method may be invoked — a function-valued own property of the instance, or a method declared on the controller's own class — and the constructor, Nest lifecycle hooks, getters, and inherited methods (from a base class or a built-in prototype) are refused. Strict (`false`): only the method `SourceMetadataService` confirms is public on the application's own sources, advertised in that provider's or controller's `directRun` metadata, and not shadowed on the instance. |
| `maxBodySizeBytes` | 50 MiB (`50 * 1024 * 1024`) | Upper bound on a Direct Run request body, in encoded bytes. A request over the limit receives `413` before it is parsed as JSON. `0` or a negative number removes the limit. |

Both fields can also be set module-wide on `NestGraphInspectorModuleOptions.directRun`,
applied to every `viewer` output that does not set its own value; a `viewer`
output's own `directRun` wins where it sets a value.

---

## Graph output types

All exported from `src/types/graph-output.type.ts`. These types describe the
JSON artifact produced by the library and consumed by the viewer site.

### `GraphOutput`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable (versioned; current schema version is `'3'`) |
| **Documented** | Yes — `docs/graph-contract.md` |

The top-level graph artifact.

```ts
type GraphOutput = {
  version: string;                          // schema version string, currently '3'
  root: string;                             // root module class name
  modules: Record<string, GraphOutputModule>; // keyed by module class name
  cycles: GraphOutputCycles;
}
```

**Primary consumers:** viewer site (`graph-inspector.ts` store), CI tools that
validate the JSON artifact.

---

### `GraphOutputModule`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable |
| **Documented** | Yes — `docs/graph-contract.md` |

Per-module data within `GraphOutput.modules`.

```ts
type GraphOutputModule = {
  jsdoc?: string;
  imports: string[];                // imported module class names
  exports: string[];                // exported provider token names
  providers: GraphOutputProvider[];
  controllers: GraphOutputController[];
}
```

---

### `GraphOutputProvider`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable; `directRun` field is experimental |
| **Documented** | Yes — `docs/graph-contract.md` |

```ts
type GraphOutputProvider = {
  name: string;
  jsdoc?: string;
  dependencies: GraphOutputDependencyRef[];
  directRun?: DirectRunProviderMeta;   // absent when ts-morph cannot resolve source
}
```

---

### `GraphOutputController`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable; `directRun` field is experimental |
| **Documented** | Yes — `docs/graph-contract.md` |

```ts
type GraphOutputController = {
  name: string;
  jsdoc?: string;
  dependencies: GraphOutputDependencyRef[];
  directRun?: DirectRunControllerMeta;   // absent when ts-morph cannot resolve source
}
```

---

### `GraphOutputDependencyRef`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable; `providedBy.type` value set undocumented |
| **Documented** | Yes — `docs/graph-contract.md` |

```ts
type GraphOutputDependencyRef = {
  providedBy: {
    type: string;  // currently always 'module'; future values unspecified
    name: string;  // module name that provides this dependency
  };
  token: string;   // provider token name
}
```

---

### `GraphOutputCycles`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable |
| **Documented** | Yes — `docs/graph-contract.md` |

```ts
type GraphOutputCycles = {
  modules: GraphOutputCycle[];
  providers: GraphOutputProviderCycle[];
  controllers: GraphOutputCycle[];
}
```

Note: `modules` and `controllers` use `GraphOutputCycle` (string paths), while
`providers` uses `GraphOutputProviderCycle` (structured object paths). This
asymmetry is a known inconsistency with no documented rationale.

---

### `GraphOutputCycle`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable |
| **Documented** | Yes — `docs/graph-contract.md` |

Used for module-level and controller-level cycles.

```ts
type GraphOutputCycle = GraphOutputCycleBase & {
  path: string[];   // closed walk; last element repeats the first
}
```

---

### `GraphOutputCycleBase`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable |
| **Documented** | Implicitly via `GraphOutputCycle` |

```ts
type GraphOutputCycleBase = {
  id: number;
  from: string;
  to: string;
  type: GraphOutputCycleType;
}
```

`id` is a monotonically increasing integer shared across all three cycle
categories in a single dispatch.

---

### `GraphOutputCycleType`

| | |
|---|---|
| **Kind** | Type alias (string literal union) |
| **Stability** | Stable |
| **Documented** | Yes — `docs/graph-contract.md` |

```ts
type GraphOutputCycleType = 'direct' | 'indirect';
```

`'direct'` — nodes mutually reference each other (A → B → A) or self-reference.  
`'indirect'` — cycle passes through at least one intermediate node.

---

### `GraphOutputProviderCycle`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable |
| **Documented** | Yes — `docs/graph-contract.md` |

```ts
type GraphOutputProviderCycle = GraphOutputCycleBase & {
  path: GraphOutputProviderCyclePathItem[];
}
```

`from` and `to` use the composite `"ModuleName:ProviderName"` format.

---

### `GraphOutputProviderCyclePathItem`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable |
| **Documented** | Yes — `docs/graph-contract.md` |

```ts
type GraphOutputProviderCyclePathItem = {
  module: { name: string };
  provider: { name: string };
}
```

---

## Graph schema constants

Both exported from `src/types/graph-output.schema.ts`.

### `GRAPH_OUTPUT_SCHEMA_VERSION`

| | |
|---|---|
| **Kind** | Exported `const` (string) |
| **Current value** | `'3'` |
| **Stability** | Stable; bumped on breaking schema changes |
| **Documented** | Implicitly — `docs/graph-contract.md` |

The authoritative schema version string embedded in every `GraphOutput` object.
Used by the viewer to gate compatibility.

---

### `GRAPH_OUTPUT_JSON_SCHEMA`

| | |
|---|---|
| **Kind** | Exported `const` (JSON Schema object, `as const`) |
| **Stability** | Stable; tied to `GRAPH_OUTPUT_SCHEMA_VERSION` |
| **Documented** | No standalone documentation; served at `/output.schema.json` by the HTTP adapter |

The full JSON Schema (draft 2020-12) for `GraphOutput`. Consumers can use this to
validate arbitrary JSON against the schema. The schema ID is:

```
https://albasyir.github.io/nest-graph-inspector/schemas/graph-output-v3.schema.json
```

---

## Graph layout types

All exported from `src/types/graph-layout.type.ts`. They describe the
viewer's arrangement of a graph, persisted according to
`NestGraphInspectorModuleOptions.ui.layout.saveAs` (see
[`NestGraphInspectorLayoutOptions`](#nestgraphinspectorlayoutoptions)), and the
body of the layout endpoints every `viewer` and `http` output installs:

| Method | Path (relative to the output's `path`) | Behaviour |
|---|---|---|
| `GET` | `/layout.json`, `/layout` | `200` with the saved `GraphLayout`, or `{ version: '1', modules: {} }` when nothing has been saved yet. In `'file'` mode, `500` with `{ ok: false, message, errors? }` when `./.muse` exists but is not valid JSON or not a valid layout — it is reported, never served as empty |
| `POST` | `/layout`, `/layout.json` | Replaces the saved layout with the body. `200` `{ ok: true, message: 'Layout saved successfully' }`; `400` `{ ok: false, message: 'Invalid layout payload', errors }` for a body that fails `validateGraphLayout`, or `{ ok: false, message }` for one that is not JSON; `413` over 10 MiB; in `'file'` mode, `500` when the file cannot be written |

Both are token-guarded like every other inspector route.

**`saveAs: 'file'` (default).** Saved to `./.muse`, relative to
`process.cwd()` — fixed, not configurable per output. Saves to that one file
are written one at a time in arrival order, so overlapping requests cannot
interleave into an invalid file and the later request is the one that lands.
The file is written as `JSON.stringify(layout, null, 2) + '\n'`.

**`saveAs: 'runtime'`.** Kept purely in memory on `HttpOutputAdapter` — no file
is ever read or written, and every `viewer`/`http` output on the process
shares that one in-memory layout. It resets to `{ version: '1', modules: {} }`
on every restart.

### `GraphLayout`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable (versioned; current layout schema version is `'1'`) |
| **Documented** | This document |

```ts
type GraphLayout = {
  $schema?: string;                           // optional pointer to the JSON Schema
  version: '1';                               // layout schema version
  modules: Record<string, GraphLayoutModule>; // keyed by module class name
}
```

### `GraphLayoutModule`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable |
| **Documented** | This document |

```ts
type GraphLayoutModule = {
  position: GraphLayoutPosition;
  isCollapsed?: boolean;                        // absent means expanded
  items?: Record<string, GraphLayoutPosition>;  // keyed by the viewer's item id
}
```

The library treats item keys as opaque; the viewer chooses them and draws
items relative to their module.

### `GraphLayoutPosition`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Stable |
| **Documented** | This document |

```ts
type GraphLayoutPosition = {
  x: number;  // finite
  y: number;  // finite
}
```

---

## Graph layout schema

All exported from `src/types/graph-layout.schema.ts`.

### `GRAPH_LAYOUT_SCHEMA_VERSION`

| | |
|---|---|
| **Kind** | Exported `const` (string) |
| **Current value** | `'1'` |
| **Stability** | Stable; bumped on breaking layout changes |

### `GRAPH_LAYOUT_SCHEMA_ID`

| | |
|---|---|
| **Kind** | Exported `const` (string) |
| **Current value** | `'https://albasyir.github.io/nest-graph-inspector/schemas/graph-layout-v1.schema.json'` |
| **Stability** | Stable; carries the version, so it changes with `GRAPH_LAYOUT_SCHEMA_VERSION` |

The `$id` of `GRAPH_LAYOUT_JSON_SCHEMA`. Like the graph output schema's id, it
names the schema; the site does not currently serve a file at that URL.

### `GRAPH_LAYOUT_JSON_SCHEMA`

| | |
|---|---|
| **Kind** | Exported `const` (JSON Schema object, `as const`) |
| **Stability** | Stable; tied to `GRAPH_LAYOUT_SCHEMA_VERSION` |

The JSON Schema (draft 2020-12) for `GraphLayout`. `additionalProperties` is
`false` at every level, so a field this version does not define is invalid
rather than ignored; and a `__proto__` key is refused among `modules` and
`items`, because a layout file is committed and shared and a naive deep merge
would follow that key into `Object.prototype`.

### `validateGraphLayout`

| | |
|---|---|
| **Kind** | Exported function |
| **Stability** | Stable |

```ts
function validateGraphLayout(value: unknown): GraphLayoutValidationResult;

type GraphLayoutValidationResult =
  | { ok: true; layout: GraphLayout }   // `layout` is `value`, not a copy
  | { ok: false; errors: string[] };
```

Checks a value against `GRAPH_LAYOUT_JSON_SCHEMA` without a schema engine — the
package has no runtime dependency beyond ts-morph — reading required and
allowed property names from the schema object itself. It also requires
coordinates to be finite, since `JSON.parse('1e999')` is `Infinity` and would
be written back as `null`. Each error is a JSON Pointer rooted at `layout`,
for example `layout/modules/UserModule/position/x must be a finite number`;
at most 20 are reported. The `POST` layout endpoint and the `GET` read-back
both use it, and a CI script can use it to check a committed layout file.

---

## Direct Run and runtime trace types

All exported from `src/types/direct-run.type.ts`.

### `DirectRunProviderMeta`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Experimental |
| **Documented** | Partially — appears in `GraphOutputProvider` |

```ts
type DirectRunProviderMeta = {
  methods: DirectRunProviderMethod[];
}
```

Embedded in `GraphOutputProvider.directRun`. Absent when ts-morph cannot locate
the provider source file.

---

### `DirectRunProviderMethod`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Experimental |
| **Documented** | Partially — `docs/graph-contract.md` |

```ts
type DirectRunProviderMethod = {
  name: string;           // method name
  parameterTypes: string; // TypeScript parameter signature as raw string
}
```

`parameterTypes` is a human-readable string, not a parsed structure.

---

### `DirectRunTargetType`

| | |
|---|---|
| **Kind** | Type alias (string literal union) |
| **Stability** | Experimental |
| **Documented** | Yes — `docs/graph-contract.md`, `docs/controller-direct-run-design.md` |

```ts
type DirectRunTargetType = 'provider' | 'controller';
```

Which instance table a Direct Run request or trace addresses.

---

### `DirectRunHttpRoute`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Experimental |
| **Documented** | Yes — `docs/graph-contract.md` |

```ts
type DirectRunHttpRoute = {
  method: string;
  path: string;
}
```

The HTTP verb/path NestJS recorded for a controller method, read from its own
route metadata. Informational only — Direct Run calls the method directly and
never sends it an HTTP request. `path` joins the first `@Controller()` prefix
to the method's first path; it does not include a `RouterModule` mount path,
the global prefix, URI versioning, or any prefix but the first.

---

### `DirectRunControllerMethod`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Experimental |
| **Documented** | Yes — `docs/graph-contract.md` |

```ts
type DirectRunControllerMethod = {
  name: string;
  parameterTypes: string;
  http?: DirectRunHttpRoute; // absent when Nest has no route metadata for this method
}
```

Same eligibility rule as `DirectRunProviderMethod`, plus optional `http`.

---

### `DirectRunControllerMeta`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Experimental |
| **Documented** | Yes — `docs/graph-contract.md` |

```ts
type DirectRunControllerMeta = {
  methods: DirectRunControllerMethod[];
}
```

Embedded in `GraphOutputController.directRun`. Absent when ts-morph cannot
locate the controller source file.

---

### `DirectRunResult`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Experimental |
| **Documented** | No |

The HTTP response body shape returned by the Direct Run execution endpoint.

```ts
type DirectRunResult = {
  ok: boolean;
  method?: string;
  result?: unknown;
  error?: string;
  runId?: string;
  traceId?: string;
  runtimeTrace?: RuntimeTrace;
}
```

**Note:** This type is currently used only by the viewer's `direct-run-provider.ts`
utility. It describes an HTTP response shape, not an object that library consumers
directly construct. Exporting it as a public type is reasonable for tooling authors
who want to type-check their own Direct Run clients.

---

### `DirectRunTraceRecorder`

| | |
|---|---|
| **Kind** | Type alias (interface-like object type) |
| **Stability** | Experimental |
| **Documented** | No |

The port interface that `RuntimeTraceRecorder` implements.

```ts
type DirectRunTraceRecorder = {
  start(context: RuntimeTraceStartContext): RuntimeTraceHandle;
  runWithContext?<T>(handle: RuntimeTraceHandle, callback: () => Promise<T>): Promise<T>;
  finishSuccess(handle: RuntimeTraceHandle, result: unknown): Promise<RuntimeTrace>;
  finishError(handle: RuntimeTraceHandle, error: unknown): Promise<RuntimeTrace>;
  getCompletedTrace(traceId: string): RuntimeTrace | undefined;
  getCompletedTraces(): RuntimeTrace[];
}
```

Intended consumer: future code that wants to provide an alternative trace recorder
implementation. Not yet used externally.

---

### `RuntimeTrace`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Experimental |
| **Documented** | Partially — structure visible in the Direct Run history the library writes |

The completed trace record persisted after a Direct Run execution.

```ts
type RuntimeTrace = {
  traceId: string;
  runId: string;
  entrypoint: RuntimeTraceEntrypoint;
  startedAt: string;   // ISO 8601
  endedAt: string;     // ISO 8601
  totalDurationMs: number;
  status: RuntimeTraceStatus;
  totalSpans: number;
  failedSpanId?: string;
  spans: RuntimeTraceSpan[];
}
```

---

### `RuntimeTraceEntrypoint`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Experimental |
| **Documented** | No |

```ts
type RuntimeTraceEntrypoint = {
  module?: string;
  className?: string;
  methodName: string;
}
```

---

### `RuntimeTraceHandle`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Experimental |
| **Documented** | No |

The opaque handle returned by `DirectRunTraceRecorder.start()`.

```ts
type RuntimeTraceHandle = {
  traceId: string;
  runId: string;
  startedAtMs: number;
} & RuntimeTraceStartContext;
```

Only needed by implementors of `DirectRunTraceRecorder`.

---

### `RuntimeTraceStartContext`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Experimental |
| **Documented** | No |

```ts
type RuntimeTraceStartContext = {
  moduleName: string;
  providerName: string;
  methodName: string;
  args: unknown[];
}
```

---

### `RuntimeTraceSpan`

| | |
|---|---|
| **Kind** | Type alias |
| **Stability** | Experimental |
| **Documented** | Partially — structure visible in the Direct Run history the library writes |

A single recorded call within a trace.

```ts
type RuntimeTraceSpan = {
  spanId: string;
  parentSpanId?: string;
  runId: string;
  order: number;
  name: string;
  moduleName?: string;
  className?: string;
  methodName?: string;
  resource?: string;
  startedAt: string;
  endedAt?: string;       // absent while the span is in 'partial' state
  durationMs: number;
  status: RuntimeTraceSpanStatus;
  errorName?: string;
  errorMessage?: string;
  args?: unknown;
  result?: unknown;
  metadata?: Record<string, string | number | boolean | null>;
}
```

---

### `RuntimeTraceStatus`

| | |
|---|---|
| **Kind** | Type alias (string literal union) |
| **Stability** | Experimental |
| **Documented** | No |

```ts
type RuntimeTraceStatus = 'success' | 'error' | 'partial';
```

`'partial'` indicates the trace was interrupted or not all async spans resolved.

---

### `RuntimeTraceSpanStatus`

| | |
|---|---|
| **Kind** | Type alias (string literal union) |
| **Stability** | Experimental |
| **Documented** | No |

```ts
type RuntimeTraceSpanStatus = 'success' | 'error' | 'cancelled' | 'partial' | 'unknown';
```

---

### `RuntimeTraceSpanType`

| | |
|---|---|
| **Kind** | Type alias (string literal union) |
| **Stability** | Experimental |
| **Documented** | No |

```ts
type RuntimeTraceSpanType =
  | 'controller' | 'provider' | 'repository'
  | 'database' | 'external-http' | 'external-queue'
  | 'framework' | 'unknown';
```

Inferred by `RuntimeTraceRecorder` from provider class name suffixes; not
set by the consumer. Exported because `DirectRunTraceRecorder`'s interface
references the `RuntimeTraceSpanInput` internal type that uses it — however
`RuntimeTraceSpanInput` itself is *not* exported (it is a private type on
`RuntimeTraceRecorder`).

---

## Summary table

| Export | Kind | Stability | In index.ts | Documented |
|---|---|---|---|---|
| `NestGraphInspectorModule` | Class | Stable | ✅ | ✅ |
| `defaultOptions` | Const | Uncertain | ✅ via module re-export | ❌ |
| `DEFAULT_IGNORE_OPTIONS` | Const | Stable | ✅ | ✅ |
| `DEFAULT_IGNORE_PATHS` | Const | Stable | ✅ | ✅ |
| `NestGraphInspectorModuleOptions` | Interface | Stable | ✅ | ✅ |
| `NestGraphInspectorIgnoreOptions` | Interface | Stable | ✅ | ✅ |
| `IgnorePattern` | Type | Stable | ✅ | ✅ |
| `NestGraphInspectorOutput` | Union type | Stable / partial | ✅ | ✅ |
| `NestGraphInspectorViewerDirectRunOptions` | Type | Experimental | ✅ | ✅ |
| `NestGraphInspectorViewerOptions` | Type | Stable | ✅ | ✅ |
| `NestGraphInspectorUiOptions` | Interface | Stable | ✅ | ✅ |
| `NestGraphInspectorLayoutOptions` | Interface | Stable | ✅ | ✅ |
| `GraphLayout` | Type | Stable | ✅ | ✅ |
| `GraphLayoutModule` | Type | Stable | ✅ | ✅ |
| `GraphLayoutPosition` | Type | Stable | ✅ | ✅ |
| `GRAPH_LAYOUT_SCHEMA_VERSION` | Const | Stable | ✅ | ✅ |
| `GRAPH_LAYOUT_SCHEMA_ID` | Const | Stable | ✅ | ✅ |
| `GRAPH_LAYOUT_JSON_SCHEMA` | Const | Stable | ✅ | ✅ |
| `validateGraphLayout` | Function | Stable | ✅ | ✅ |
| `GraphLayoutValidationResult` | Type | Stable | ✅ | ✅ |
| `GRAPH_OUTPUT_SCHEMA_VERSION` | Const | Stable | ✅ | Partial |
| `GRAPH_OUTPUT_JSON_SCHEMA` | Const | Stable | ✅ | ❌ |
| `GraphOutput` | Type | Stable | ✅ | ✅ |
| `GraphOutputModule` | Type | Stable | ✅ | ✅ |
| `GraphOutputProvider` | Type | Stable | ✅ | ✅ |
| `GraphOutputController` | Type | Stable / partial | ✅ | ✅ |
| `GraphOutputDependencyRef` | Type | Stable | ✅ | ✅ |
| `GraphOutputCycles` | Type | Stable | ✅ | ✅ |
| `GraphOutputCycle` | Type | Stable | ✅ | ✅ |
| `GraphOutputCycleBase` | Type | Stable | ✅ | Partial |
| `GraphOutputCycleType` | Type | Stable | ✅ | ✅ |
| `GraphOutputProviderCycle` | Type | Stable | ✅ | ✅ |
| `GraphOutputProviderCyclePathItem` | Type | Stable | ✅ | ✅ |
| `DirectRunProviderMeta` | Type | Experimental | ✅ | Partial |
| `DirectRunProviderMethod` | Type | Experimental | ✅ | Partial |
| `DirectRunTargetType` | Type | Experimental | ✅ | ✅ |
| `DirectRunHttpRoute` | Type | Experimental | ✅ | ✅ |
| `DirectRunControllerMeta` | Type | Experimental | ✅ | ✅ |
| `DirectRunControllerMethod` | Type | Experimental | ✅ | ✅ |
| `DirectRunResult` | Type | Experimental | ✅ | ❌ |
| `DirectRunTraceRecorder` | Type | Experimental | ✅ | ❌ |
| `RuntimeTrace` | Type | Experimental | ✅ | Partial |
| `RuntimeTraceEntrypoint` | Type | Experimental | ✅ | ❌ |
| `RuntimeTraceHandle` | Type | Experimental | ✅ | ❌ |
| `RuntimeTraceStartContext` | Type | Experimental | ✅ | ❌ |
| `RuntimeTraceSpan` | Type | Experimental | ✅ | Partial |
| `RuntimeTraceStatus` | Type | Experimental | ✅ | ❌ |
| `RuntimeTraceSpanStatus` | Type | Experimental | ✅ | ❌ |
| `RuntimeTraceSpanType` | Type | Experimental | ✅ | ❌ |

---

## Exports that may not belong in the public API

The following are reachable by consumers (either via `index.ts` re-exports or via
deep imports into the shipped `src/` directory) but appear to be internal
implementation details. None have JSDoc, stability notes, or user-facing
documentation.

### `defaultOptions` (via `index.ts`)

Re-exported incidentally via `export * from './nest-graph-inspector.module'`.
It is the default configuration object used when `NestGraphInspectorModule`
is imported without `forRoot`. Consumers have no documented reason to import
or depend on this value.

**Recommendation:** Either re-export it with an explicit `export { defaultOptions }`
and add JSDoc, or stop re-exporting the module file with `export *` in favour of
an explicit named list that excludes `defaultOptions`.

---

### `NestGraphInspectorSetup` (deep import, not in `index.ts`)

The `@Injectable()` service that drives all graph extraction. It is compiled into
the dist tree and reachable at:

```
nest-graph-inspector/src/nest-graph-inspector.setup
```

It inherits three public methods from its base class `GraphOutputBuilder`
(`nest-graph-inspector/src/graph-output.builder`) — `buildModuleMap()` and
`buildModuleMapFromAutoDetect()`, which the test suite accesses, and
`getGraphOutput()`, which the CLI export uses — and a fourth
(`enrichModuleMap`) that the spec accesses only via a private-cast workaround.
None of these is intended for consumers. Neither class is in `index.ts`, and
neither are the CLI's modules under `src/cli/`.

**Assessment:** Internal. The public methods appear to exist to satisfy testing
needs without full private casting, not to serve external consumers. If
`buildModuleMap` is intentionally public, it needs documentation, a stable type
signature, and export from `index.ts`.

---

### `RuntimeTraceRecorder` (deep import, not in `index.ts`)

The `@Injectable()` concrete implementation of `DirectRunTraceRecorder`. Compiled
into the dist and reachable at:

```
nest-graph-inspector/src/runtime-trace.recorder
```

It has two public methods beyond the interface — `recordSpan()` and
`summarizeValue()`/`previewValue()` — that are called internally by
`NestGraphInspectorSetup` after it instruments provider instances at runtime.
`recordSpan` takes a `RuntimeTraceSpanInput` type that is *not* exported from
`index.ts` (it is a private `type` alias inside `runtime-trace.recorder.ts`).

**Assessment:** Internal. If `RuntimeTraceRecorder` is meant to be injectable
by consumers who want to record their own spans, it needs to be added to `index.ts`
and `RuntimeTraceSpanInput` needs to be exported. As of 0.3.0 there is no
documented usage pattern for external injection.

---

### Adapter classes (deep imports, not in `index.ts`)

All five adapter classes and `HttpServeAdapter` are compiled into the dist and
reachable via deep imports:

```
nest-graph-inspector/src/adapters/http-output.adapter
nest-graph-inspector/src/adapters/http-serve.adapter
nest-graph-inspector/src/adapters/file-output.adapter
nest-graph-inspector/src/adapters/json-output.adapter
nest-graph-inspector/src/adapters/viewer-output.adapter
nest-graph-inspector/src/adapters/direct-run-output.adapter
```

`HttpOutputAdapter` has a public `normalizePath()` method and a public static
`defaultConfig` property. `FileOutputAdapter` has a public `buildMarkdownText()`
method. Neither is documented for external use.

**Assessment:** Internal. These are NestJS `@Injectable()` services managed by
the module's DI container. Consumers should not inject or instantiate them
directly. If the `exports` map is ever tightened (e.g. using Node.js `exports`
subpath patterns), these should be excluded.

---

### Port interface (deep import, not in `index.ts`)

```text
nest-graph-inspector/src/ports/output.adapter     → OutputAdapter<Config>
```

This is the internal contract every adapter class implements. It is not in
`index.ts`. `OutputAdapter` could be a useful extension point if a future version
supports custom output channels, but it is not currently documented or exported for
that purpose.

**Assessment:** Currently internal. `OutputAdapter` is a natural extension point
that may warrant export if custom outputs become a supported feature.

---

### Internal intermediate types (deep imports, not in `index.ts`)

```
nest-graph-inspector/src/types/module-map.type    → ModuleMap
nest-graph-inspector/src/types/module.type        → Modules
nest-graph-inspector/src/types/module-provider.type → ModuleProvider
nest-graph-inspector/src/types/module-controller.type → ModuleController
```

These are the intermediate representation produced during graph extraction, before
enrichment into `GraphOutput`. They use raw `string[]` for dependencies rather than
the resolved `GraphOutputDependencyRef[]` of the final output.

**Assessment:** Internal. They are used in test code (`NestGraphInspectorSetup.buildModuleMap`
returns `ModuleMap`) but are not part of any consumer-facing contract.

---

## Open questions

1. **`defaultOptions` intentionality** — Was re-exporting `defaultOptions` a
   deliberate choice to let consumers check or extend defaults, or is it an
   accidental side-effect of `export *`?

2. **`buildModuleMap` and `buildModuleMapFromAutoDetect` on `NestGraphInspectorSetup`** —
   These are public TypeScript methods with no access modifier, no JSDoc, and no
   entry in `index.ts`. Their publicity appears to be a testing convenience. Are
   they intended as a programmatic API for advanced consumers?

3. **`RuntimeTraceRecorder.recordSpan`** — This method is called internally by
   `NestGraphInspectorSetup` after instrumenting provider instances. Is it intended
   to be callable by consumers who want to manually record spans inside their own
   providers?

4. **`RuntimeTraceSpanType` export** — The type is used only in the internal
   `RuntimeTraceSpanInput` private type. Exporting it without also exporting
   `RuntimeTraceSpanInput` makes it hard to use. Is this export intentional?

5. **`GRAPH_OUTPUT_JSON_SCHEMA` consumer guidance** — The HTTP adapter serves this
   at `/output.schema.json`, but there is no documentation explaining why a consumer
   would import it directly from the npm package vs. fetching the served URL.
