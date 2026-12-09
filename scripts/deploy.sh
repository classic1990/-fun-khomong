#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
echo "==> [1/4] Checking JS syntax..."
find public -name "*.js" -exec node --check {} +
echo "==> [2/4] Checking firebase.json + database rules..."
node -e "JSON.parse(require('fs').readFileSync('firebase.json'))"
node -e "JSON.parse(require('fs').readFileSync('database.rules.json'))"
echo "==> [2b/4] Running unit tests..."
npm test --silent
echo "==> [3/4] Deploying to Firebase..."
firebase deploy --only hosting
firebase deploy --only database
echo "==> [4/4] Done"
echo "====================================================="
echo "  Deployment Successful! https://classic-e8ab7.web.app"
echo "====================================================="
