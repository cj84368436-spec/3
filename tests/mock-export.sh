#!/usr/bin/env bash
# From repo root. Replace only the native service boundary in a disposable test tree.
set -eu
root=$(mktemp -d)
cp -r app assets compat metro.config.js camera-no-scan.js *.ts *.tsx app.json tsconfig.json package*.json "$root/"
mv "$root/service.tsx" "$root/shop-real.tsx"
cp tests/mock-service.js "$root/service.tsx"
cd "$root"
echo "Test tree $root"
npm ci --no-audit --no-fund
EXPO_OFFLINE=1 npx expo export -p web --max-workers 2
