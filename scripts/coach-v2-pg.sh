#!/bin/zsh
# COACH-V2-1216 시험을 진짜 PostgreSQL 로 — 임시 폴더 · 유닉스 소켓만(TCP 없음) · 끝나면 멈추고 지운다. 운영 DB 와 상관없다.
# 쓰기: zsh scripts/coach-v2-pg.sh [구역 …] · SUITE=coach-v2-r2-memory 처럼 다른 시험도 — initdb · pg_ctl · psql 이 있어야 한다
set -euo pipefail
cd -- "${0:A:h}/.."
umask 077
dir=$(mktemp -d "${TMPDIR:-/tmp}/coach-v2-pg.XXXXXX")
export LC_ALL=${LC_ALL:-en_US.UTF-8}
trap 'pg_ctl -D "$dir/data" -m fast -w stop >/dev/null 2>&1 || true; rm -rf -- "$dir"' EXIT
initdb -D "$dir/data" --username=coachaudit --auth=trust --no-locale --encoding=UTF8 >/dev/null
mkdir -m 700 "$dir/s"
pg_ctl -D "$dir/data" -o "-F -c listen_addresses='' -k '$dir/s' -p 19829" -l "$dir/pg.log" -w start >/dev/null
AUDIT_PG_SOCKET="$dir/s" AUDIT_PG_PORT=19829 node --import ./scripts/alias-register.mjs "scripts/${SUITE:-coach-v2-db}-selftest.mts" "$@"
