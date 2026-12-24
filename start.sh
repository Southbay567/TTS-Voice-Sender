#!/usr/bin/env sh
cd "$(dirname "$0")" || exit 1
if [ -x "./runtime/node" ]; then
  exec ./runtime/node server.mjs
fi
exec node server.mjs
