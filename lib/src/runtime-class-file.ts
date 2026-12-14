/**
 * The loaded CommonJS modules, keyed by file name: Node's `require.cache`,
 * reduced to the two fields this file reads.
 */
export type LoadedModuleCache = Record<
  string,
  { filename?: string; exports?: unknown } | undefined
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
 * class away from the file that declares it. A function no loaded module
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
    const files = new WeakMap<object, string>();

    for (const [key, loaded] of Object.entries(this.loadedModules() ?? {})) {
      const filename = loaded?.filename ?? key;
      for (const exported of exportedFunctions(loaded?.exports)) {
        // Two files exporting one function as data is rare — re-exports go
        // through accessors — and then the first in the cache keeps it.
        if (!files.has(exported)) {
          files.set(exported, filename);
        }
      }
    }

    return files;
  }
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
