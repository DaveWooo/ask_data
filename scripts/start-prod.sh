#!/usr/bin/env bash
# AskData Web 生产启动脚本：构建（可选）→ 组装 standalone 静态资源 → 以 standalone 目录为 cwd 启动
# 用法：scripts/start-prod.sh [--build]
set -euo pipefail

export PATH="$HOME/.npm-global/bin:$PATH"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB="$ROOT/apps/web"
STANDALONE="$WEB/.next/standalone"
PORT="${PORT:-8086}"

cd "$WEB"
if [[ "${1:-}" == "--build" || ! -f "$STANDALONE/server.js" ]]; then
  echo "[askdata] building web workbench..."
  pnpm run build
fi

# Next standalone 产物不包含 .next/static 与 public，需要在启动前复制到位
mkdir -p "$STANDALONE/.next"
cp -r "$WEB/.next/static" "$STANDALONE/.next/static"
cp -r "$WEB/public" "$STANDALONE/public"

EDGE_RUNTIME="$WEB/semantic_models"
# semantic_models 在仓库根目录，standalone 按 ../../semantic_models 查找
if [[ ! -d "$STANDALONE/../../semantic_models" && -d "$EDGE_RUNTIME" ]]; then
  : # 无需复制，resolveSemanticDir 会回退读取仓库根目录
fi

cd "$STANDALONE"
PORT="$PORT" exec node server.js
