#!/bin/sh
set -e
# node_modules live in named volumes, so bring them in line with the lockfile
# on every start: quick when nothing changed, and it runs the postinstall
# scripts, such as `nuxt prepare`.
pnpm install --frozen-lockfile --prefer-offline
node /usr/local/lib/ngi/port-forward.mjs &
exec "$@"
