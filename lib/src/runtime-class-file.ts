/**
 * The loaded CommonJS modules, keyed by file name: Node's `require.cache`,
 * reduced to the fields this file reads.
 */
export type LoadedModuleCache = Record<
  string,
  | {
      filename?: string;
      exports?: unknown;
      children?: readonly ({ filename?: string } | undefined)[];
    }
  | undefined
>;

/**
 * Where a class — or any function — was loaded from at run time, when
 * `SourceMetadataService` cannot say: classes from installed packages, whose
 * declaring files ts-morph never holds, so that an `ignore.paths` pattern such
 * as the default `**\/node_modules/**` can match them.
 *
 * Built once, on the first lookup, from the modules already loaded: each
 * function a module exports as a plain data property is taken to come from
 * that module's file. A file that only re-exports a class does so through an
 * accessor — what TypeScript and `tslib` emit for `export … from` — and
 * accessors are never called, so a re-export neither runs code nor takes the
 * class away from the file that declares it. When several files do export a
 * function as data — a barrel that copies another module's exports, or one
 * that forwards it with `module.exports = require(…)` — a file that requires
 * another of them, directly or not, is taken to re-export it, so the file
 * required last keeps it. A function no loaded module
 * exports that way, such as one an ES module or a bundle declares, has no
 * file.
 */
export class RuntimeClassFileLocator {
  private files: WeakMap<object, string> | undefined;

  constructor(
    private readonly loadedModules: () => LoadedModuleCache | undefined =
      defaultLoadedModules,
  ) {}

  /** The file `target` was loaded from, or `undefined` when unknown. */
  getFilePath(target: unknown): string | undefined {
    if (typeof target !== 'function') {
      return undefined;
    }

    this.files ??= this.index();

    return this.files.get(target);
  }

  private index(): WeakMap<object, string> {
    const candidates = new Map<object, string[]>();
    const requires = new Map<string, string[]>();

    for (const [key, loaded] of Object.entries(this.loadedModules() ?? {})) {
      const filename = loaded?.filename ?? key;
      requires.set(
        filename,
        (loaded?.children ?? []).flatMap((child) =>
          child?.filename ? [child.filename] : [],
        ),
      );
      for (const exported of exportedFunctions(loaded?.exports)) {
        const files = candidates.get(exported);
        if (!files) {
          candidates.set(exported, [filename]);
        } else if (!files.includes(filename)) {
          files.push(filename);
        }
      }
    }

    const files = new WeakMap<object, string>();
    for (const [exported, filenames] of candidates) {
      files.set(exported, origin(filenames, requires));
    }

    return files;
  }
}

/**
 * Of the files exporting one function, the first in the cache that requires
 * none of the others — a barrel enters the cache before the file it copies
 * from — or, when every one does, as in a require cycle, the first.
 */
function origin(
  filenames: readonly string[],
  requires: ReadonlyMap<string, readonly string[]>,
): string {
  if (filenames.length === 1) {
    return filenames[0];
  }

  const others = new Set(filenames);
  return (
    filenames.find((filename) => !requiresAny(filename, others, requires)) ??
    filenames[0]
  );
}

function requiresAny(
  filename: string,
  targets: ReadonlySet<string>,
  requires: ReadonlyMap<string, readonly string[]>,
): boolean {
  const seen = new Set([filename]);
  const pending = [...(requires.get(filename) ?? [])];

  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (next !== filename && targets.has(next)) {
      return true;
    }
    if (!seen.has(next)) {
      seen.add(next);
      pending.push(...(requires.get(next) ?? []));
    }
  }

  return false;
}

function defaultLoadedModules(): LoadedModuleCache | undefined {
  // `require` is absent when the package itself is loaded as an ES module.
  return typeof require === 'undefined'
    ? undefined
    : require.cache;
}

function exportedFunctions(moduleExports: unknown): object[] {
  if (typeof moduleExports === 'function') {
    return [moduleExports, ...ownDataFunctions(moduleExports)];
  }

  if (moduleExports && typeof moduleExports === 'object') {
    return ownDataFunctions(moduleExports);
  }

  return [];
}

function ownDataFunctions(target: object): object[] {
  let descriptors: PropertyDescriptor[];
  try {
    descriptors = Object.values(Object.getOwnPropertyDescriptors(target));
  } catch {
    // A Proxy may refuse to describe itself.
    return [];
  }

  return descriptors
    .map((descriptor) => descriptor.value as unknown)
    .filter(
      (value): value is object =>
        typeof value === 'function' && value !== Object && value !== Function,
    );
}
