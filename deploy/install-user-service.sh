#!/usr/bin/env bash
# 在本机把 AskData Web 工作台注册为 systemd 用户服务（生产 standalone 模式）
#
# 用法：
#   deploy/install-user-service.sh [--password <访问口令>] [--secret <加密密钥>] [--no-auth]
# 说明：
#   - 生成 ~/.config/askdata/web.env（600 权限），写入 ASKDATA_ACCESS_PASSWORD / ASKDATA_SECRET
#   - 写入 ~/.config/systemd/user/ask-data.service，使用 standalone 产物与 scripts/start-prod.sh
#   - 重启后 systemctl --user restart ask-data，并自动 enable 以保证开机拉起
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_DIR="$HOME/.config/askdata"
ENV_FILE="$ENV_DIR/web.env"
UNIT_DIR="$HOME/.config/systemd/user"
UNIT_FILE="$UNIT_DIR/ask-data.service"

PASSWORD="${ASKDATA_ACCESS_PASSWORD:-}"
SECRET="${ASKDATA_SECRET:-}"
NO_AUTH=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --password) PASSWORD="${2:-}"; shift 2 ;;
    --secret) SECRET="${2:-}"; shift 2 ;;
    --no-auth) NO_AUTH=1; shift ;;
    *) echo "未知参数：$1" >&2; exit 2 ;;
  esac
done

mkdir -p "$ENV_DIR" "$UNIT_DIR"
umask 077
{
  echo "# AskData Web 运行环境（由 deploy/install-user-service.sh 生成，权限 600）"
  if [[ "$NO_AUTH" == "1" ]]; then
    echo "# 未启用访问口令（本地/内网演示）"
  else
    if [[ -z "$PASSWORD" ]]; then
      # 生成一个强随机口令并打印一次
      PASSWORD="$(node -e "console.log(require('crypto').randomBytes(18).toString('base64url'))" 2>/dev/null || head -c 24 /dev/urandom | base64 | tr -d '/+=' | head -c 24)"
      echo "# 自动生成访问口令（请妥善保存）"
    fi
    echo "ASKDATA_ACCESS_PASSWORD=${PASSWORD}"
    SECRET="${SECRET:-$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))" 2>/dev/null || echo askdata-local-secret-2027)}"
    echo "ASKDATA_SECRET=${SECRET}"
  fi
  echo "ASKDATA_DATA_DIR=${ASKDATA_DATA_DIR:-$ROOT/apps/web/.askdata}"
  echo "PORT=${PORT:-8086}"
  echo "NODE_ENV=production"
} > "$ENV_FILE"
chmod 600 "$ENV_FILE"

cat > "$UNIT_FILE" <<UNIT
[Unit]
Description=AskData CRM ChatBI Web Workbench (Next.js standalone :8086)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
Environment="PATH=$HOME/.nvm/versions/node/v26.15.1/bin:/usr/local/bin:/usr/bin:/bin"
EnvironmentFile=$ENV_FILE
WorkingDirectory=$ROOT
ExecStart=$ROOT/scripts/start-prod.sh
Restart=always
RestartSec=5
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=default.target
UNIT

systemctl --user daemon-reload
systemctl --user enable ask-data.service >/dev/null 2>&1 || true
systemctl --user restart ask-data.service

echo "[askdata] 环境文件：$ENV_FILE"
if [[ "$NO_AUTH" != "1" ]]; then
  echo "[askdata] 访问口令：$PASSWORD"
  echo "[askdata] 服务地址：http://127.0.0.1:${PORT:-8086}/ （未登录会跳转 /login）"
else
  echo "[askdata] 服务地址：http://127.0.0.1:${PORT:-8086}/ （未启用访问口令）"
fi
echo "[askdata] 重启：systemctl --user restart ask-data ；日志：journalctl --user -u ask-data -f"
