import { RuntimeClassFileLocator } from './runtime-class-file';

describe(RuntimeClassFileLocator.name, () => {
  it('finds the file that exports a class as a plain property, or as the whole module', () => {
    class Named {}
    class WholeModule {}
    const locator = new RuntimeClassFileLocator(() => ({
      '/app/node_modules/pkg/named.js': {
        filename: '/app/node_modules/pkg/named.js',
        exports: { Named, VERSION: '1.0.0' },
      },
      '/app/node_modules/pkg/whole.js': { exports: WholeModule },
    }));

    expect(locator.getFilePath(Named)).toBe('/app/node_modules/pkg/named.js');
    expect(locator.getFilePath(WholeModule)).toBe(
      '/app/node_modules/pkg/whole.js',
    );
  });

  it('leaves a class to the file that declares it, not a file that re-exports it through an accessor, and never calls the accessor', () => {
    class Declared {}
    const reExports = {};
    const getter = jest.fn(() => Declared);
    Object.defineProperty(reExports, 'Declared', {
      enumerable: true,
      get: getter,
    });
    const locator = new RuntimeClassFileLocator(() => ({
      '/app/node_modules/pkg/index.js': { exports: reExports },
      '/app/node_modules/pkg/declared.js': { exports: { Declared } },
    }));

    expect(locator.getFilePath(Declared)).toBe(
      '/app/node_modules/pkg/declared.js',
    );
    expect(getter).not.toHaveBeenCalled();
  });

  it('knows no file for a class no loaded module exports, for built-ins, or for a value that is not a function', () => {
    class Unexported {}
    const locator = new RuntimeClassFileLocator(() => ({
      '/app/node_modules/odd/index.js': { exports: { Object, Function } },
    }));

    expect(locator.getFilePath(Unexported)).toBeUndefined();
    expect(locator.getFilePath(Object)).toBeUndefined();
    expect(locator.getFilePath(Function)).toBeUndefined();
    expect(locator.getFilePath('Unexported')).toBeUndefined();
    expect(locator.getFilePath(undefined)).toBeUndefined();
  });

  it('knows no file when there is no module cache, as under an ES module loader', () => {
    class Anything {}
    const locator = new RuntimeClassFileLocator(() => undefined);

    expect(locator.getFilePath(Anything)).toBeUndefined();
  });

  it('skips a module whose exports cannot be described', () => {
    class Kept {}
    const refusing = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('no');
        },
      },
    );
    const locator = new RuntimeClassFileLocator(() => ({
      '/app/node_modules/refusing/index.js': { exports: refusing },
      '/app/node_modules/kept/index.js': { exports: { Kept } },
    }));

    expect(locator.getFilePath(Kept)).toBe('/app/node_modules/kept/index.js');
  });

  it('indexes the loaded modules once', () => {
    class Indexed {}
    const loadedModules = jest.fn(() => ({
      '/app/node_modules/pkg/index.js': { exports: { Indexed } },
    }));
    const locator = new RuntimeClassFileLocator(loadedModules);

    locator.getFilePath(Indexed);
    locator.getFilePath(class Other {});

    expect(loadedModules).toHaveBeenCalledTimes(1);
  });

  it('reads the process module cache by default', () => {
    const locator = new RuntimeClassFileLocator();

    expect(() => locator.getFilePath(class Any {})).not.toThrow();
  });
});
