#!/usr/bin/env bash
set -euo pipefail
echo "==> [1/3] Checking JS syntax..."
find public -name "*.js" -exec node --check {} +
echo "==> [2/3] Checking firebase.json..."
node -e "JSON.parse(require('fs').readFileSync('firebase.json'))"
echo "==> [3/3] Deploying to Firebase..."
firebase deploy --only hosting
echo "====================================================="
echo "  Deployment Successful! https://classic-e8ab7.web.app"
echo "====================================================="
