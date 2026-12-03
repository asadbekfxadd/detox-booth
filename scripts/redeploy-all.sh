#!/usr/bin/env bash
# Принудительный передеплой всех клиентских копий.
#
# Обычно НЕ нужен: все сервисы подключены к ветке main, поэтому `git push` в main
# передеплоит каждого клиента сам. Этот скрипт — для ручного передеплоя (например
# после смены переменных окружения или чтобы форснуть откат).
#
# Требуется Railway account token: https://railway.app/account/tokens
#   export RAILWAY_API_TOKEN=xxxxxxxx
#
# Список клиентов — в scripts/clients.tsv (по образцу scripts/clients.example.tsv):
#   имя<TAB>environmentId<TAB>serviceId      (строки, начинающиеся с #, игнорируются)
#
# Запуск:  RAILWAY_API_TOKEN=... bash scripts/redeploy-all.sh

set -euo pipefail

API="https://backboard.railway.app/graphql/v2"
LIST="$(dirname "$0")/clients.tsv"

: "${RAILWAY_API_TOKEN:?Задай RAILWAY_API_TOKEN (railway.app/account/tokens)}"
[ -f "$LIST" ] || { echo "Нет файла $LIST — скопируй clients.example.tsv и заполни"; exit 1; }

redeploy() {
  local env="$1" svc="$2"
  curl -sS -X POST "$API" \
    -H "Authorization: Bearer $RAILWAY_API_TOKEN" \
    -H "Content-Type: application/json" \
    --data "$(printf '{"query":"mutation($e:String!,$s:String!){serviceInstanceRedeploy(environmentId:$e,serviceId:$s)}","variables":{"e":"%s","s":"%s"}}' "$env" "$svc")"
}

ok=0; fail=0
while IFS=$'\t' read -r name env svc _; do
  [ -z "${name:-}" ] && continue
  case "$name" in \#*) continue ;; esac
  printf '→ %-24s ' "$name"
  resp="$(redeploy "$env" "$svc")" || resp='{"errors":"curl failed"}'
  if printf '%s' "$resp" | grep -q '"errors"'; then
    echo "ОШИБКА: $resp"; fail=$((fail+1))
  else
    echo "передеплой запущен"; ok=$((ok+1))
  fi
done < "$LIST"

echo "Готово: успешно $ok, с ошибкой $fail"
[ "$fail" -eq 0 ]
