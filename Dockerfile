# Development and test image for the whole workspace. See "Docker" in
# CONTRIBUTING.md; compose.yaml builds the `dev` and `test` targets.
ARG NODE_VERSION=22

# ---- base: Node and pnpm ----
# Not -slim: better-sqlite3, a dependency of site/, ships no prebuilt binary and
# compiles with node-gyp, which needs the python3, make and g++ this image has.
FROM node:${NODE_VERSION}-bookworm AS base
ENV PNPM_HOME=/pnpm \
    npm_config_store_dir=/pnpm/store \
    PATH=/pnpm:$PATH \
    CI=true
WORKDIR /repo
# pnpm comes from npm, at the version `packageManager` pins. Not corepack:
# Node 25 and later no longer bundle it, and the corepack on npm does not run
# on every Node release this image builds for.
COPY package.json ./
RUN npm install -g "$(node -p "require('./package.json').packageManager")"

# ---- deps: one install, cached on the manifests and the lockfile ----
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY lib/package.json lib/
COPY demo/package.json demo/
COPY site/package.json site/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile

# ---- dev: the source is bind-mounted from the host ----
FROM deps AS dev
COPY docker/entrypoint.sh /usr/local/bin/ngi-entrypoint
COPY docker/port-forward.mjs /usr/local/lib/ngi/port-forward.mjs
ENTRYPOINT ["ngi-entrypoint"]
CMD ["pnpm", "run", "dev"]

# ---- test: the source is copied in, so a run sees exactly the build context ----
FROM deps AS test
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --offline
CMD ["sh", "-c", "pnpm run verify && pnpm --filter nest-graph-inspector-demo run test:e2e"]
