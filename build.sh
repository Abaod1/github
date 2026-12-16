#!/usr/bin/env bash
set -euo pipefail

# Cloudflare Pages / CI build script
export NITRO_PRESET="${NITRO_PRESET:-cloudflare_pages}"
export NODE_ENV="${NODE_ENV:-production}"

npm ci --no-audit --no-fund || npm install --no-audit --no-fund
npm run build
