import { Controller, type Type } from "@nestjs/common";
import { MODULE_PATH } from "@nestjs/common/constants";
import { Project } from "ts-morph";
import {
  DEFAULT_IGNORE_PATHS,
  NestGraphInspectorModule,
} from "../nest-graph-inspector.module";
import type { NestGraphInspectorIgnoreOptions } from "../nest-graph-inspector.type";
import { RuntimeTraceRecorder } from "../runtime-trace.recorder";
import {
  RuntimeClassFileLocator,
  type LoadedModuleCache,
} from "../runtime-class-file";
import { SourceMetadataService } from "../source-metadata.service";
import type { RuntimeTraceSpanType } from "../types/direct-run.type";
import {
  DiscoveryAdapter,
  getOriginalTracedMethod,
  type AnyFunction,
  type ModuleTree,
} from "./discovery";

const ownMethod = (target: object, methodName: string): AnyFunction => {
  const value = Object.getOwnPropertyDescriptor(target, methodName)?.value;
  if (typeof value !== "function") {
    throw new Error(`${methodName} is not an own method of the target.`);
  }

  return value as AnyFunction;
};

type DiscoveryAdapterInternals = {
  instrumentRuntimeTraceInstance(param: {
    instance: object;
    moduleName: string;
    className: string;
    type: RuntimeTraceSpanType;
  }): void;
};

describe(DiscoveryAdapter.name, () => {
  class TestRootModule {}

  const createAdapter = () =>
    new DiscoveryAdapter(
      {
        rootModule: TestRootModule,
        outputs: [],
      },
      new Map([
        [
          TestRootModule.name,
          {
            metatype: TestRootModule,
            imports: new Map(),
            exports: new Map(),
            providers: new Map(),
            controllers: new Map(),
          },
        ],
      ]) as never,
      new RuntimeTraceRecorder(),
      new SourceMetadataService(),
    );

  it("throws when tree is read before scanning", () => {
    const discovery = createAdapter();

    expect(() => discovery.tree).toThrow(
      "Discovery tree is unavailable before scan() is called.",
    );
  });

  it("returns and reuses the scanned tree", () => {
    const discovery = createAdapter();

    const firstTree = discovery.scan();
    const secondTree = discovery.scan();

    expect(secondTree).toBe(firstTree);
    expect(discovery.tree).toBe(firstTree);
  });

  it("names a factory provider by its factory or token, and matches it by token, never by its instance", () => {
    class ConfigValue {}
    class RealService {}
    const realService = new RealService();
    // Shaped as Nest registers them: a factory passed as an argument has no
    // name, one written in place is named after the `useFactory` key, and
    // Nest's useExisting alias is `metatype: (instance => instance)`.
    const anonymousFactory = (() => () => new ConfigValue())();
    const { useFactory: inlineFactory } = {
      useFactory: () => new ConfigValue(),
    };
    const { metatype: aliasFactory } = {
      metatype: (instance: unknown) => instance,
    };
    function loadConfiguration(): object {
      return {};
    }

    const tree = scanIgnoring(
      undefined,
      moduleFixture(TestRootModule, {
        providers: [
          {
            token: "CONFIGURATION(database)",
            metatype: anonymousFactory,
            inject: [],
            instance: new ConfigValue(),
          },
          {
            token: "INLINE",
            metatype: inlineFactory,
            inject: [],
            instance: new ConfigValue(),
          },
          // Registered before the provider it aliases, whose instance it has.
          {
            token: "ALIAS",
            metatype: aliasFactory,
            inject: [RealService],
            instance: realService,
            isAlias: true,
          },
          classWrapper(RealService, realService),
          { token: "VALUE", metatype: null, instance: new ConfigValue() },
          {
            token: "LOADER",
            metatype: loadConfiguration,
            inject: [RealService, "CONFIGURATION(database)"],
          },
        ],
      }),
    );

    expect(
      tree.providers.map((provider) => [provider.name, provider.dependencies]),
    ).toEqual([
      ["CONFIGURATION(database)", []],
      ["INLINE", []],
      ["ALIAS", ["RealService"]],
      ["RealService", []],
      // A value is its instance in every mode, so it is still named by it.
      ["ConfigValue", []],
      ["loadConfiguration", ["RealService", "CONFIGURATION(database)"]],
    ]);
  });

  it("names a global enhancer by its token, without the UUID Nest gives it", () => {
    class AuthGuard {}
    const authGuard = new AuthGuard();
    const { metatype: aliasFactory } = {
      metatype: (instance: unknown) => instance,
    };
    const { useFactory: inlineFactory } = { useFactory: () => ({}) };

    const tree = scanIgnoring(
      undefined,
      moduleFixture(TestRootModule, {
        providers: [
          classWrapper(AuthGuard, authGuard),
          // A random UUID on a normal start; under snapshot: true, a hash,
          // which can be negative.
          {
            token: "APP_GUARD (UUID: 2f9c1d6a0b8e4f7a91c3d)",
            metatype: aliasFactory,
            inject: [AuthGuard],
            instance: authGuard,
            isAlias: true,
          },
          {
            token: "APP_INTERCEPTOR (UUID: -1468213475)",
            metatype: inlineFactory,
            inject: [],
            instance: {},
          },
          // The same words in a token Nest did not write are the token's own.
          {
            token: "MY_GUARD (UUID: 1)",
            metatype: inlineFactory,
            inject: [],
            instance: {},
          },
        ],
      }),
    );

    expect(tree.providers.map((provider) => provider.name)).toEqual([
      "AuthGuard",
      "APP_GUARD",
      "APP_INTERCEPTOR",
      "MY_GUARD (UUID: 1)",
    ]);
  });

  it("still ignores a global enhancer by the token Nest wrote, UUID and all, without renaming it", () => {
    class AuthGuard {}
    const authGuard = new AuthGuard();
    const { metatype: aliasFactory } = {
      metatype: (instance: unknown) => instance,
    };
    const { useFactory: inlineFactory } = { useFactory: () => ({}) };
    const enhancedModule = () =>
      moduleFixture(TestRootModule, {
        providers: [
          classWrapper(AuthGuard, authGuard),
          {
            token: "APP_GUARD (UUID: 2f9c1d6a0b8e4f7a91c3d)",
            metatype: aliasFactory,
            inject: [AuthGuard],
            instance: authGuard,
            isAlias: true,
          },
          {
            token: "APP_INTERCEPTOR (UUID: -1468213475)",
            metatype: inlineFactory,
            inject: [],
            instance: {},
          },
        ],
      });
    const names = (tree: ModuleTree) =>
      tree.providers.map((provider) => provider.name);

    expect(names(scanIgnoring(undefined, enhancedModule()))).toEqual([
      "AuthGuard",
      "APP_GUARD",
      "APP_INTERCEPTOR",
    ]);

    // Written against the raw token, before the graph left its UUID out: a
    // glob and a regular expression.
    for (const pattern of ["APP_GUARD (UUID: *)", /^APP_GUARD \(UUID: /]) {
      expect(
        names(scanIgnoring({ providers: [pattern] }, enhancedModule())),
      ).toEqual(["AuthGuard", "APP_INTERCEPTOR"]);
    }
  });

  it("captures controller instances alongside provider instances", () => {
    class TestController {}
    const controllerInstance = new TestController();

    const discovery = new DiscoveryAdapter(
      { rootModule: TestRootModule, outputs: [] },
      new Map([
        [
          TestRootModule.name,
          {
            metatype: TestRootModule,
            imports: new Map(),
            exports: new Map(),
            providers: new Map(),
            controllers: new Map([
              [
                TestController.name,
                { metatype: TestController, instance: controllerInstance },
              ],
            ]),
          },
        ],
      ]) as never,
      new RuntimeTraceRecorder(),
      new SourceMetadataService(),
    );

    const tree = discovery.scan();

    expect(tree.controllers.map((controller) => controller.name)).toContain(
      TestController.name,
    );
    expect(tree.controllerInstances.get(TestController.name)).toBe(
      controllerInstance,
    );
  });

  it("preserves instrumented method arity without instance shadowing", () => {
    class ArityProvider {
      join(first: string, second: string): string {
        return `${first}:${second}`;
      }
    }
    const instance = new ArityProvider();
    const discovery = new DiscoveryAdapter(
      { rootModule: TestRootModule, outputs: [] },
      new Map([
        [
          TestRootModule.name,
          {
            metatype: TestRootModule,
            imports: new Map(),
            exports: new Map(),
            providers: new Map([
              [
                ArityProvider.name,
                { metatype: ArityProvider, instance },
              ],
            ]),
            controllers: new Map(),
          },
        ],
      ]) as never,
      new RuntimeTraceRecorder(),
      new SourceMetadataService(),
    );

    discovery.scan();

    const tracedJoin = ownMethod(ArityProvider.prototype, "join");

    expect(tracedJoin.length).toBe(2);
    expect(Object.hasOwn(instance, "join")).toBe(false);
    expect(tracedJoin.call(instance, "left", "right")).toBe("left:right");
  });

  it("uses each shared-prototype instance's module trace metadata", async () => {
    class FirstModule {}
    class SecondModule {}
    class SharedProvider {
      ping(): string {
        return "pong";
      }
    }

    const firstInstance = new SharedProvider();
    const secondInstance = new SharedProvider();
    const firstModule = {
      metatype: FirstModule,
      imports: new Map(),
      exports: new Map(),
      providers: new Map([
        [
          SharedProvider.name,
          { metatype: SharedProvider, instance: firstInstance },
        ],
      ]),
      controllers: new Map(),
    };
    const secondModule = {
      metatype: SecondModule,
      imports: new Map(),
      exports: new Map(),
      providers: new Map([
        [
          SharedProvider.name,
          { metatype: SharedProvider, instance: secondInstance },
        ],
      ]),
      controllers: new Map(),
    };
    const runtimeTraceRecorder = new RuntimeTraceRecorder();
    const discovery = new DiscoveryAdapter(
      { rootModule: TestRootModule, outputs: [] },
      new Map([
        [
          TestRootModule.name,
          {
            metatype: TestRootModule,
            imports: new Map([
              [FirstModule.name, firstModule],
              [SecondModule.name, secondModule],
            ]),
            exports: new Map(),
            providers: new Map(),
            controllers: new Map(),
          },
        ],
        [FirstModule.name, firstModule],
        [SecondModule.name, secondModule],
      ]) as never,
      runtimeTraceRecorder,
      new SourceMetadataService(),
    );

    discovery.scan();

    const handle = runtimeTraceRecorder.start({
      moduleName: TestRootModule.name,
      providerName: "TraceEntrypoint",
      methodName: "run",
      args: [],
    });
    const result = await runtimeTraceRecorder.runWithContext(handle, async () =>
      [firstInstance.ping(), secondInstance.ping()],
    );
    const trace = await runtimeTraceRecorder.finishSuccess(handle, result);

    expect(
      trace.spans
        .filter((span) => span.name === `${SharedProvider.name}.ping`)
        .map((span) => span.moduleName),
    ).toEqual([FirstModule.name, SecondModule.name]);
  });

  it("deduplicates shared-prototype instrumentation across adapters", async () => {
    class FirstModule {}
    class SecondModule {}
    class SharedProvider {
      ping(): string {
        return "pong";
      }
    }

    const firstInstance = new SharedProvider();
    const secondInstance = new SharedProvider();
    const runtimeTraceRecorder = new RuntimeTraceRecorder();
    const createDiscovery = (
      module: typeof FirstModule,
      instance: SharedProvider,
    ) =>
      new DiscoveryAdapter(
        { rootModule: module, outputs: [] },
        new Map([
          [
            module.name,
            {
              metatype: module,
              imports: new Map(),
              exports: new Map(),
              providers: new Map([
                [
                  SharedProvider.name,
                  { metatype: SharedProvider, instance },
                ],
              ]),
              controllers: new Map(),
            },
          ],
        ]) as never,
        runtimeTraceRecorder,
        new SourceMetadataService(),
      );

    createDiscovery(FirstModule, firstInstance).scan();
    createDiscovery(SecondModule, secondInstance).scan();

    const handle = runtimeTraceRecorder.start({
      moduleName: TestRootModule.name,
      providerName: "TraceEntrypoint",
      methodName: "run",
      args: [],
    });
    const result = await runtimeTraceRecorder.runWithContext(handle, async () =>
      secondInstance.ping(),
    );
    const trace = await runtimeTraceRecorder.finishSuccess(handle, result);

    expect(trace.spans).toHaveLength(2);
    expect(trace.spans[1]).toMatchObject({
      name: `${SharedProvider.name}.ping`,
      moduleName: SecondModule.name,
    });
  });

  it("skips built-in prototypes when instrumenting an instance, without throwing or instrumenting them", () => {
    const discovery = createAdapter();
    const internals = discovery as unknown as DiscoveryAdapterInternals;
    const originalObjectToString = ownMethod(Object.prototype, "toString");
    const originalArrayPush = ownMethod(Array.prototype, "push");
    const originalFunctionCall = ownMethod(Function.prototype, "call");

    expect(() =>
      internals.instrumentRuntimeTraceInstance({
        instance: {},
        moduleName: TestRootModule.name,
        className: "PlainObjectProvider",
        type: "provider",
      }),
    ).not.toThrow();
    expect(() =>
      internals.instrumentRuntimeTraceInstance({
        instance: [],
        moduleName: TestRootModule.name,
        className: "ArrayProvider",
        type: "provider",
      }),
    ).not.toThrow();
    expect(() =>
      internals.instrumentRuntimeTraceInstance({
        instance: () => undefined,
        moduleName: TestRootModule.name,
        className: "FunctionProvider",
        type: "provider",
      }),
    ).not.toThrow();

    expect(ownMethod(Object.prototype, "toString")).toBe(
      originalObjectToString,
    );
    expect(ownMethod(Array.prototype, "push")).toBe(originalArrayPush);
    expect(ownMethod(Function.prototype, "call")).toBe(originalFunctionCall);
    expect(
      getOriginalTracedMethod(originalObjectToString),
    ).toBeUndefined();
  });

  it("preserves the original method so getOriginalTracedMethod can recover it after instrumentation", () => {
    class OriginalMethodProvider {
      join(first: string, second: string): string {
        return `${first}:${second}`;
      }
    }
    const originalJoin = ownMethod(OriginalMethodProvider.prototype, "join");
    const instance = new OriginalMethodProvider();
    const discovery = new DiscoveryAdapter(
      { rootModule: TestRootModule, outputs: [] },
      new Map([
        [
          TestRootModule.name,
          {
            metatype: TestRootModule,
            imports: new Map(),
            exports: new Map(),
            providers: new Map([
              [
                OriginalMethodProvider.name,
                { metatype: OriginalMethodProvider, instance },
              ],
            ]),
            controllers: new Map(),
          },
        ],
      ]) as never,
      new RuntimeTraceRecorder(),
      new SourceMetadataService(),
    );

    discovery.scan();

    const wrappedJoin = ownMethod(OriginalMethodProvider.prototype, "join");

    expect(wrappedJoin).not.toBe(originalJoin);
    expect(getOriginalTracedMethod(wrappedJoin)).toBe(originalJoin);
    expect(
      getOriginalTracedMethod(wrappedJoin)?.call(instance, "left", "right"),
    ).toBe("left:right");
  });
});

type WrapperFixture = {
  token: unknown;
  metatype?: unknown;
  instance?: unknown;
  inject?: unknown[];
  isAlias?: boolean;
};

type ModuleFixture = {
  metatype: Type<unknown>;
  imports: Map<string, ModuleFixture>;
  exports: Set<unknown>;
  providers: Map<unknown, WrapperFixture>;
  controllers: Map<unknown, WrapperFixture>;
};

const classWrapper = (
  metatype: Type<unknown>,
  instance?: object,
): WrapperFixture => ({ token: metatype, metatype, instance });

const moduleFixture = (
  metatype: Type<unknown>,
  members: {
    imports?: ModuleFixture[];
    exports?: unknown[];
    providers?: WrapperFixture[];
    controllers?: WrapperFixture[];
  } = {},
): ModuleFixture => ({
  metatype,
  imports: new Map(
    (members.imports ?? []).map((imported) => [imported.metatype.name, imported]),
  ),
  exports: new Set(members.exports ?? []),
  providers: new Map(
    (members.providers ?? []).map((wrapper) => [wrapper.token, wrapper]),
  ),
  controllers: new Map(
    (members.controllers ?? []).map((wrapper) => [wrapper.token, wrapper]),
  ),
});

/** Source metadata over an in-memory project, so no test reads the disk. */
const sourceMetadataFor = (
  files: Record<string, string> = {},
): SourceMetadataService => {
  const project = new Project({ useInMemoryFileSystem: true });
  for (const [path, source] of Object.entries(files)) {
    project.createSourceFile(path, source);
  }

  const sourceMetadata = new SourceMetadataService();
  jest
    .spyOn(
      sourceMetadata as unknown as { createProject(): Project },
      "createProject",
    )
    .mockReturnValue(project);

  return sourceMetadata;
};

const scanIgnoring = (
  ignore: NestGraphInspectorIgnoreOptions | undefined,
  root: ModuleFixture,
  sourceMetadata: SourceMetadataService = sourceMetadataFor(),
  loadedModules: LoadedModuleCache = {},
): ModuleTree => {
  const modules = new Map<string, ModuleFixture>();
  const collect = (moduleRef: ModuleFixture): void => {
    if (modules.has(moduleRef.metatype.name)) {
      return;
    }

    modules.set(moduleRef.metatype.name, moduleRef);
    moduleRef.imports.forEach(collect);
  };
  collect(root);

  const discovery = new DiscoveryAdapter(
    { rootModule: root.metatype, outputs: [], ...(ignore ? { ignore } : {}) },
    modules as never,
    new RuntimeTraceRecorder(),
    sourceMetadata,
  );
  // The modules Node loaded, as given, rather than whatever Jest's own
  // `require.cache` holds.
  (
    discovery as unknown as { runtimeClassFiles: RuntimeClassFileLocator }
  ).runtimeClassFiles = new RuntimeClassFileLocator(() => loadedModules);

  return discovery.scan();
};

const allModules = (tree: ModuleTree): ModuleTree[] => [
  tree,
  ...tree.children.flatMap(allModules),
];

const moduleNames = (tree: ModuleTree): string[] =>
  allModules(tree).map((node) => node.name);

const findModule = (tree: ModuleTree, name: string): ModuleTree => {
  const found = allModules(tree).find((node) => node.name === name);
  if (!found) {
    throw new Error(`${name} is not in the scanned tree.`);
  }

  return found;
};

const memberNames = (members: { name: string }[]): string[] =>
  members.map((member) => member.name);

const isInstrumented = (metatype: Type<unknown>, methodName: string) =>
  getOriginalTracedMethod(ownMethod(metatype.prototype as object, methodName)) !==
  undefined;

describe(`${DiscoveryAdapter.name} ignore options`, () => {
  class RootModule {}

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("ignores modules by exact name, RegExp, and wildcard, with everything reached only through them", () => {
    class AdminModule {}
    class AdminChildModule {}
    class ReportingModule {}
    class InternalAuditModule {}
    class VisibleModule {}
    class AdminChildService {}

    const tree = scanIgnoring(
      { modules: ["AdminModule", /^Reporting/, "Internal*"] },
      moduleFixture(RootModule, {
        imports: [
          moduleFixture(AdminModule, {
            imports: [
              moduleFixture(AdminChildModule, {
                providers: [classWrapper(AdminChildService)],
              }),
            ],
          }),
          moduleFixture(ReportingModule),
          moduleFixture(InternalAuditModule),
          moduleFixture(VisibleModule),
        ],
      }),
    );

    expect(moduleNames(tree)).toEqual([RootModule.name, VisibleModule.name]);
    expect(tree.imports).toEqual([VisibleModule.name]);
  });

  it("ignores providers by class name, RegExp, injection token, and symbol token", () => {
    class HiddenService {
      run(): string {
        return "hidden";
      }
    }
    class UserCache {}
    class VisibleService {
      run(): string {
        return "visible";
      }
    }
    const FEATURE_FLAGS = Symbol("FEATURE_FLAGS");
    const AUDIT_SINK = Symbol("AUDIT_SINK");

    const tree = scanIgnoring(
      {
        providers: ["HiddenService", /Cache$/],
        inject: ["CONFIG", "FEATURE_FLAGS", "Symbol(AUDIT_SINK)"],
      },
      moduleFixture(RootModule, {
        providers: [
          classWrapper(HiddenService, new HiddenService()),
          classWrapper(UserCache),
          classWrapper(VisibleService, new VisibleService()),
          { token: "CONFIG" },
          { token: FEATURE_FLAGS },
          { token: AUDIT_SINK },
          { token: "VISIBLE_TOKEN" },
        ],
        exports: [HiddenService, VisibleService, "CONFIG", FEATURE_FLAGS],
      }),
    );

    expect(memberNames(tree.providers)).toEqual([
      VisibleService.name,
      "VISIBLE_TOKEN",
    ]);
    expect(tree.exports).toEqual([VisibleService.name]);
    expect([...tree.providerInstances.keys()]).toEqual([
      VisibleService.name,
      "VISIBLE_TOKEN",
    ]);
    expect(isInstrumented(HiddenService, "run")).toBe(false);
    expect(isInstrumented(VisibleService, "run")).toBe(true);
  });

  it("treats a RegExp with the global flag the same on every match", () => {
    class HiddenFirst {}
    class HiddenSecond {}

    const tree = scanIgnoring(
      { providers: [/Hidden/g] },
      moduleFixture(RootModule, {
        providers: [classWrapper(HiddenFirst), classWrapper(HiddenSecond)],
      }),
    );

    expect(tree.providers).toEqual([]);
  });

  it("ignores controllers by name and RegExp", () => {
    class HealthController {
      check(): string {
        return "ok";
      }
    }
    class DebugToolsController {}
    class UsersController {
      list(): string[] {
        return [];
      }
    }

    const tree = scanIgnoring(
      { controllers: ["HealthController", /^Debug/] },
      moduleFixture(RootModule, {
        controllers: [
          classWrapper(HealthController, new HealthController()),
          classWrapper(DebugToolsController),
          classWrapper(UsersController, new UsersController()),
        ],
      }),
    );

    expect(memberNames(tree.controllers)).toEqual([UsersController.name]);
    expect([...tree.controllerInstances.keys()]).toEqual([
      UsersController.name,
    ]);
    expect(isInstrumented(HealthController, "check")).toBe(false);
    expect(isInstrumented(UsersController, "list")).toBe(true);
  });

  it("ignores controllers by route path, as a path prefix or a glob", () => {
    @Controller("admin")
    class AdminController {
      dashboard(): string {
        return "dashboard";
      }
    }
    @Controller("/admin/users/")
    class AdminUsersController {}
    @Controller("administrator")
    class AdministratorController {}
    @Controller("internal/metrics")
    class InternalMetricsController {}
    @Controller("internal/deep/metrics")
    class InternalDeepController {}
    @Controller(["public", "internal/health"])
    class MultiPathController {}
    @Controller()
    class RootController {}

    const tree = scanIgnoring(
      { paths: ["/admin", "/internal/*"] },
      moduleFixture(RootModule, {
        controllers: [
          classWrapper(AdminController, new AdminController()),
          classWrapper(AdminUsersController),
          classWrapper(AdministratorController),
          classWrapper(InternalMetricsController),
          classWrapper(InternalDeepController),
          classWrapper(MultiPathController),
          classWrapper(RootController),
        ],
      }),
    );

    expect(memberNames(tree.controllers)).toEqual([
      AdministratorController.name,
      InternalDeepController.name,
      RootController.name,
    ]);
    expect(isInstrumented(AdminController, "dashboard")).toBe(false);
  });

  it("ignores a module mounted at an ignored route path, with all of its members and imports", () => {
    class InternalModule {}
    class InternalChildModule {}
    class InternalService {}
    @Controller("status")
    class InternalStatusController {}
    class ReportsModule {}
    @Controller("daily")
    class DailyReportController {}
    @Controller("weekly")
    class WeeklyReportController {}
    // RouterModule records a mount path under MODULE_PATH + application id.
    Reflect.defineMetadata(`${MODULE_PATH}app-id`, "/internal", InternalModule);
    Reflect.defineMetadata(`${MODULE_PATH}app-id`, "reports", ReportsModule);

    const tree = scanIgnoring(
      { paths: ["/internal", "/reports/daily"] },
      moduleFixture(RootModule, {
        imports: [
          moduleFixture(InternalModule, {
            imports: [moduleFixture(InternalChildModule)],
            providers: [classWrapper(InternalService)],
            controllers: [classWrapper(InternalStatusController)],
          }),
          moduleFixture(ReportsModule, {
            controllers: [
              classWrapper(DailyReportController),
              classWrapper(WeeklyReportController),
            ],
          }),
        ],
      }),
    );

    expect(moduleNames(tree)).toEqual([RootModule.name, ReportsModule.name]);
    expect(
      memberNames(findModule(tree, ReportsModule.name).controllers),
    ).toEqual([WeeklyReportController.name]);
  });

  it("ignores modules, providers, and controllers by source file path", () => {
    class LegacyModule {}
    class LegacyService {}
    class LegacyController {}
    class CurrentService {}
    const sourceMetadata = sourceMetadataFor({
      "/repo/src/legacy/legacy.module.ts": "class LegacyModule {}",
      "/repo/src/app/legacy.service.legacy.ts": "class LegacyService {}",
      "/repo/src/app/legacy.controller.ts": "class LegacyController {}",
      "/repo/src/app/current.service.ts": "class CurrentService {}",
    });

    const tree = scanIgnoring(
      { paths: ["**/legacy/**", "**/*.legacy.ts", /legacy\.controller\.ts$/] },
      moduleFixture(RootModule, {
        imports: [moduleFixture(LegacyModule)],
        providers: [classWrapper(LegacyService), classWrapper(CurrentService)],
        controllers: [classWrapper(LegacyController)],
      }),
      sourceMetadata,
    );

    expect(moduleNames(tree)).toEqual([RootModule.name]);
    expect(memberNames(tree.providers)).toEqual([CurrentService.name]);
    expect(tree.controllers).toEqual([]);
  });

  it("does not look up source files when no path is ignored", () => {
    class SomeService {}
    const sourceMetadata = sourceMetadataFor();
    const getClassFilePath = jest.spyOn(sourceMetadata, "getClassFilePath");

    // `paths` defaults to node_modules, so turning path matching off takes
    // an explicitly empty list.
    scanIgnoring(
      { providers: ["Unrelated"], paths: [] },
      moduleFixture(RootModule, { providers: [classWrapper(SomeService)] }),
      sourceMetadata,
    );

    expect(getClassFilePath).not.toHaveBeenCalled();
  });

  it("ignores modules, providers, and controllers declared under node_modules by default", () => {
    class ExternalModule {}
    class ExternalChildModule {}
    class ExternalService {
      run(): string {
        return "external";
      }
    }
    class ExternalController {}
    class AppService {
      run(): string {
        return "app";
      }
    }
    class AppController {}
    const sourceMetadata = sourceMetadataFor({
      "/repo/node_modules/external/pkg.ts": [
        "class ExternalModule {}",
        "class ExternalService {}",
        "class ExternalController {}",
      ].join("\n"),
      "/repo/src/app.service.ts": "class AppService {}",
      "/repo/src/app.controller.ts": "class AppController {}",
    });

    const tree = scanIgnoring(
      undefined,
      moduleFixture(RootModule, {
        imports: [
          moduleFixture(ExternalModule, {
            imports: [moduleFixture(ExternalChildModule)],
          }),
        ],
        providers: [
          classWrapper(ExternalService, new ExternalService()),
          classWrapper(AppService, new AppService()),
        ],
        controllers: [
          classWrapper(ExternalController),
          classWrapper(AppController),
        ],
        exports: [ExternalService, AppService],
      }),
      sourceMetadata,
    );

    expect(moduleNames(tree)).toEqual([RootModule.name]);
    expect(memberNames(tree.providers)).toEqual([AppService.name]);
    expect(tree.exports).toEqual([AppService.name]);
    expect(memberNames(tree.controllers)).toEqual([AppController.name]);
    expect(isInstrumented(ExternalService, "run")).toBe(false);
    expect(isInstrumented(AppService, "run")).toBe(true);
  });

  it("never walks, instruments, or exports the inspector's own module, even when nothing is ignored", () => {
    class InspectorInternalService {
      run(): string {
        return "internal";
      }
    }

    const tree = scanIgnoring(
      { modules: [], providers: [], controllers: [], paths: [] },
      moduleFixture(RootModule, {
        imports: [
          moduleFixture(NestGraphInspectorModule, {
            providers: [
              classWrapper(
                InspectorInternalService,
                new InspectorInternalService(),
              ),
            ],
          }),
        ],
        exports: [NestGraphInspectorModule],
      }),
    );

    expect(moduleNames(tree)).toEqual([RootModule.name]);
    expect(tree.imports).toEqual([]);
    expect(tree.exports).toEqual([]);
    expect(isInstrumented(InspectorInternalService, "run")).toBe(false);
  });

  it("accepts singular aliases and single patterns, combined with their plural keys", () => {
    class AliasModule {}
    class PluralModule {}
    class AliasService {}
    class PluralService {}
    class AliasController {}
    @Controller("aliased")
    class RoutedController {}
    class KeptController {}

    const tree = scanIgnoring(
      {
        module: "AliasModule",
        modules: "PluralModule",
        provider: "AliasService",
        providers: [/^Plural/],
        inject: "ALIAS_TOKEN",
        controller: /^Alias/,
        path: "/aliased",
      },
      moduleFixture(RootModule, {
        imports: [moduleFixture(AliasModule), moduleFixture(PluralModule)],
        providers: [
          classWrapper(AliasService),
          classWrapper(PluralService),
          { token: "ALIAS_TOKEN" },
          { token: "KEPT_TOKEN" },
        ],
        controllers: [
          classWrapper(AliasController),
          classWrapper(RoutedController),
          classWrapper(KeptController),
        ],
      }),
    );

    expect(moduleNames(tree)).toEqual([RootModule.name]);
    expect(memberNames(tree.providers)).toEqual(["KEPT_TOKEN"]);
    expect(memberNames(tree.controllers)).toEqual([KeptController.name]);
  });

  it("replaces a category's default only when that category is configured", () => {
    class VendorModule {}
    class VendorService {}
    class LegacyService {}
    class AppService {}
    const files = {
      "/repo/node_modules/vendor/vendor.module.ts": "class VendorModule {}",
      "/repo/node_modules/vendor/vendor.service.ts": "class VendorService {}",
      "/repo/src/legacy/legacy.service.ts": "class LegacyService {}",
      "/repo/src/app.service.ts": "class AppService {}",
    };
    const scan = (ignore: NestGraphInspectorIgnoreOptions) =>
      scanIgnoring(
        ignore,
        moduleFixture(RootModule, {
          imports: [moduleFixture(VendorModule)],
          providers: [
            classWrapper(VendorService),
            classWrapper(LegacyService),
            classWrapper(AppService),
          ],
        }),
        sourceMetadataFor(files),
      );

    // Configuring other categories keeps the default node_modules paths.
    const withDefaultPaths = scan({
      modules: ["Unrelated"],
      providers: ["Unrelated"],
      controllers: ["Unrelated"],
    });
    expect(moduleNames(withDefaultPaths)).toEqual([RootModule.name]);
    expect(memberNames(withDefaultPaths.providers)).toEqual([
      LegacyService.name,
      AppService.name,
    ]);

    // Configuring `paths` replaces the default list entirely...
    const replaced = scan({ paths: ["**/legacy/**"] });
    expect(moduleNames(replaced)).toEqual([
      RootModule.name,
      VendorModule.name,
    ]);
    expect(memberNames(replaced.providers)).toEqual([
      VendorService.name,
      AppService.name,
    ]);

    // ...unless the defaults are spread into it.
    const extended = scan({ paths: [...DEFAULT_IGNORE_PATHS, "**/legacy/**"] });
    expect(moduleNames(extended)).toEqual([RootModule.name]);
    expect(memberNames(extended.providers)).toEqual([AppService.name]);
  });

  it("ignores modules and providers loaded from node_modules by default, though the source project has no file for them", () => {
    class VendorModule {}
    class VendorService {
      run(): string {
        return "vendor";
      }
    }
    class VendorConfig {}
    class VendorController {}
    class ReExportedVendorModule {}
    class AppService {
      run(): string {
        return "app";
      }
    }
    const loadedModules: LoadedModuleCache = {
      "/repo/node_modules/vendor/dist/index.js": {
        filename: "/repo/node_modules/vendor/dist/index.js",
        exports: { VendorModule, VendorService, VendorController },
      },
      "/repo/node_modules/.pnpm/re-exported@1.0.0/node_modules/re-exported/index.js":
        { exports: ReExportedVendorModule },
      "/repo/node_modules/vendor/dist/config.js": {
        exports: { VendorConfig },
      },
      "/repo/dist/app.service.js": { exports: { AppService } },
    };

    const tree = scanIgnoring(
      undefined,
      moduleFixture(RootModule, {
        imports: [
          moduleFixture(VendorModule),
          moduleFixture(ReExportedVendorModule),
        ],
        providers: [
          classWrapper(VendorService, new VendorService()),
          classWrapper(AppService, new AppService()),
          // A provider Nest registers with an instance and no class, as it
          // does ApplicationConfig in every module.
          { token: VendorConfig, instance: new VendorConfig() },
        ],
        controllers: [classWrapper(VendorController)],
        exports: [ReExportedVendorModule, AppService],
      }),
      sourceMetadataFor({ "/repo/src/app.service.ts": "class AppService {}" }),
      loadedModules,
    );

    expect(moduleNames(tree)).toEqual([RootModule.name]);
    expect(tree.imports).toEqual([]);
    expect(memberNames(tree.providers)).toEqual([AppService.name]);
    expect(tree.exports).toEqual([AppService.name]);
    expect(tree.controllers).toEqual([]);
    expect(isInstrumented(VendorService, "run")).toBe(false);
    expect(isInstrumented(AppService, "run")).toBe(true);
  });

  it("keeps classes from node_modules when paths are configured empty", () => {
    class VendorModule {}
    class VendorService {}

    const tree = scanIgnoring(
      { paths: [] },
      moduleFixture(RootModule, {
        imports: [moduleFixture(VendorModule)],
        providers: [classWrapper(VendorService)],
      }),
      sourceMetadataFor(),
      {
        "/repo/node_modules/vendor/index.js": {
          exports: { VendorModule, VendorService },
        },
      },
    );

    expect(moduleNames(tree)).toEqual([RootModule.name, VendorModule.name]);
    expect(memberNames(tree.providers)).toEqual([VendorService.name]);
  });

  it("ignores a provider from node_modules by default when an application barrel copies its class", () => {
    class VendorService {}
    const declared = "/repo/node_modules/vendor/dist/vendor.service.js";

    const tree = scanIgnoring(
      undefined,
      moduleFixture(RootModule, { providers: [classWrapper(VendorService)] }),
      sourceMetadataFor(),
      {
        // `module.exports = { ...require("vendor") }` enters the cache first.
        "/repo/dist/vendor.js": {
          exports: { VendorService },
          children: [{ filename: declared }],
        },
        [declared]: { exports: { VendorService } },
      },
    );

    expect(tree.providers).toEqual([]);
  });

  it("matches a path pattern against the loaded file when the source project has another class of the same name", () => {
    // The application declares its own ConfigService; the one this module
    // registers comes from an installed package.
    class ConfigService {}

    const tree = scanIgnoring(
      undefined,
      moduleFixture(RootModule, { providers: [classWrapper(ConfigService)] }),
      sourceMetadataFor({
        "/repo/src/config.service.ts": "class ConfigService {}",
      }),
      {
        "/repo/node_modules/@nestjs/config/dist/config.service.js": {
          exports: { ConfigService },
        },
      },
    );

    expect(tree.providers).toEqual([]);
  });
});
