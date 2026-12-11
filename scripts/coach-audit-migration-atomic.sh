#!/bin/zsh
# COACH-AUDIT-FIX-DEC11 마이그레이션 20261211150000_coach_audit_fix 의 한 덩어리 적용 시험 — 진짜 `prisma migrate deploy` 를
# 임시 PostgreSQL(유닉스 소켓만, TCP 없음)에 돌린다. 운영 DB 와 상관없다(주소가 이 임시 소켓이 아니면 시작하지 않는다).
#  1) 실패 배포: 중간(locale) · 끝(register) 칸이 이미 있으면 배포가 실패하고 앞 ALTER(CoachLog.grantId …)도 남지 않는다
#  2) 보통 배포: 네 칸(모두 비워 둘 수 있는 text)이 생기고 schema.prisma 와 같으며 표 · 칸 권한(ACL) · 기본 권한이 그대로다
# 쓰기: zsh scripts/coach-audit-migration-atomic.sh   (initdb · pg_ctl · psql 이 있어야 한다)
set -euo pipefail
cd -- "${0:A:h}/.."
umask 077
export LC_ALL=${LC_ALL:-en_US.UTF-8}
MIG=prisma/migrations/20261211150000_coach_audit_fix
BASE_REF=${BASE_REF:-d596ac4c}
dir=$(mktemp -d "${TMPDIR:-/tmp}/coach-mig-atomic.XXXXXX")
trap 'pg_ctl -D "$dir/data" -m fast -w stop >/dev/null 2>&1 || true; rm -rf -- "$dir"' EXIT
initdb -D "$dir/data" --username=migatomic --auth=trust --no-locale --encoding=UTF8 >/dev/null
mkdir -m 700 "$dir/s"
PORT=19829
pg_ctl -D "$dir/data" -o "-F -c listen_addresses='' -k '$dir/s' -p $PORT" -l "$dir/pg.log" -w start >/dev/null
sock=$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1],safe=""))' "$dir/s")

passed=0
failed=0
ok() { if [ "$1" = 1 ]; then passed=$((passed+1)); else failed=$((failed+1)); echo "  ✗ $2"; fi; }

# 이 마이그레이션 앞의 스키마(기준 커밋) — 빈 DB 에서 그 스키마까지의 SQL
git show "$BASE_REF:prisma/schema.prisma" > "$dir/base.prisma"
DATABASE_URL=postgresql://none@127.0.0.1:1/none DIRECT_URL=postgresql://none@127.0.0.1:1/none \
  npx prisma migrate diff --from-empty --to-schema "$dir/base.prisma" --script > "$dir/base.sql" 2>/dev/null

fresh() { # $1 = 데이터베이스 이름, $2 = 기준 스키마 뒤에 더할 SQL(없으면 빈 글)
  psql -h "$dir/s" -p $PORT -U migatomic -d postgres -XAtq -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$1\"" >/dev/null
  local m="$dir/$1/prisma/migrations"
  mkdir -p "$m/00000000000000_base" "$m/${MIG:t}"
  printf 'provider = "postgresql"\n' > "$m/migration_lock.toml"
  { cat "$dir/base.sql"; printf '%s\n' "$2"; } > "$m/00000000000000_base/migration.sql"
  cp "$MIG/migration.sql" "$m/${MIG:t}/migration.sql"
  cp prisma/schema.prisma "$dir/$1/prisma/schema.prisma"
}
url() { print -r -- "postgresql://migatomic@localhost:$PORT/$1?host=$sock"; }
q() { psql -h "$dir/s" -p $PORT -U migatomic -d "$1" -XAtq -v ON_ERROR_STOP=1 -c "$2"; }
deploy() { # $1 = 데이터베이스 · 끝 코드를 돌려준다(출력은 $dir/$1.log)
  local u; u=$(url "$1")
  case "$u" in "postgresql://migatomic@localhost:$PORT/"*"?host=$sock") ;; *) echo "refusing: $u"; exit 2 ;; esac
  set +e
  DATABASE_URL="$u" DIRECT_URL="$u" npx prisma migrate deploy --schema "$dir/$1/prisma/schema.prisma" > "$dir/$1.log" 2>&1
  local e=$?
  set -e
  return $e
}
cols="SELECT string_agg(table_name || '.' || column_name, ',' ORDER BY table_name, column_name) FROM information_schema.columns
      WHERE table_schema='public' AND ((table_name='CoachLog' AND column_name='grantId') OR (table_name='CoachMessage' AND column_name IN ('author','locale','register')))"

# ─── 1. 실패 배포 — 이미 있는 칸(중간 locale · 끝 register) ───
for pre in locale register; do
  db="fail_$pre"
  fresh "$db" "ALTER TABLE \"CoachMessage\" ADD COLUMN \"$pre\" TEXT;"
  deploy "$db" && e=0 || e=$?
  ok $([ $e -ne 0 ] && echo 1 || echo 0) "failed deploy ($pre exists): prisma migrate deploy fails (exit $e)"
  # 진짜 까닭은 서버 기록에서 — 명시 트랜잭션이 끊긴 뒤 Prisma 는 실패를 적으려다 'current transaction is aborted' 를 보인다
  ok $(grep -q "column \"$pre\" of relation \"CoachMessage\" already exists" "$dir/pg.log" && echo 1 || echo 0) "failed deploy ($pre exists): the server logged the real cause (42701 already exists)"
  echo "  · CLI said: $(grep -m1 -E 'Database error:|^Error:' -A1 "$dir/$db.log" | tr '\n' ' ' | cut -c1-140)"
  got=$(q "$db" "$cols")
  ok $([ "$got" = "CoachMessage.$pre" ] && echo 1 || echo 0) "failed deploy ($pre exists): nothing from the migration remains — columns now: $got"
  st=$(q "$db" "SELECT (finished_at IS NULL)::text || ',' || (rolled_back_at IS NULL)::text || ',' || applied_steps_count FROM _prisma_migrations WHERE migration_name='${MIG:t}'")
  ok $([ "$st" = "true,true,0" ] && echo 1 || echo 0) "failed deploy ($pre exists): recorded as started, not finished, 0 steps ($st)"
  # 다시 배포하면 실패한 마이그레이션이라고 멈춘다(P3009) — 운영의 복구 길(migrate resolve)과 같다
  deploy "$db" && e2=0 || e2=$?
  ok $([ $e2 -ne 0 ] && grep -q 'P3009' "$dir/$db.log" && echo 1 || echo 0) "failed deploy ($pre exists): a second deploy stops with P3009 (exit $e2)"
  ok $([ "$(q "$db" "$cols")" = "CoachMessage.$pre" ] && echo 1 || echo 0) "failed deploy ($pre exists): still nothing partial after the second attempt"
done

# ─── 2. 보통 배포 — 네 칸 · 스키마 계약 · 권한 그대로 ───
db=ok_deploy
fresh "$db" ""
q postgres "DO \$\$BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='coach_reader') THEN CREATE ROLE coach_reader NOLOGIN; END IF; END\$\$" >/dev/null
# 기준까지 먼저 올리고(마이그레이션 둘 중 첫째만) 권한을 건 뒤, 둘째를 올린다
mv "$dir/$db/prisma/migrations/${MIG:t}" "$dir/$db/held"
deploy "$db" || { echo "base deploy failed"; cat "$dir/$db.log"; exit 1; }
q "$db" 'GRANT SELECT ON "CoachLog", "CoachMessage" TO coach_reader; GRANT UPDATE ("text") ON "CoachMessage" TO coach_reader; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO coach_reader;' >/dev/null
acl="SELECT string_agg(c.relname || '=' || coalesce(c.relacl::text,'-'), ';' ORDER BY c.relname) FROM pg_class c WHERE c.relname IN ('CoachLog','CoachMessage')"
colacl="SELECT coalesce(string_agg(c.relname || '.' || a.attname || '=' || a.attacl::text, ';' ORDER BY c.relname, a.attname), '-') FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid WHERE c.relname IN ('CoachLog','CoachMessage') AND a.attnum > 0 AND a.attacl IS NOT NULL"
defacl="SELECT coalesce(string_agg(defaclacl::text, ';'), '-') FROM pg_default_acl"
before="$(q "$db" "$acl")|$(q "$db" "$colacl")|$(q "$db" "$defacl")"
mv "$dir/$db/held" "$dir/$db/prisma/migrations/${MIG:t}"
deploy "$db" && e=0 || e=$?
ok $([ $e -eq 0 ] && echo 1 || echo 0) "ordinary deploy: prisma migrate deploy succeeds (exit $e)"
got=$(q "$db" "$cols")
ok $([ "$got" = "CoachLog.grantId,CoachMessage.author,CoachMessage.locale,CoachMessage.register" ] && echo 1 || echo 0) "ordinary deploy: all four columns added — $got"
shape=$(q "$db" "SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default,'-'), ',' ORDER BY table_name, column_name) FROM information_schema.columns WHERE table_schema='public' AND ((table_name='CoachLog' AND column_name='grantId') OR (table_name='CoachMessage' AND column_name IN ('author','locale','register')))")
ok $([ "$shape" = "grantId:text:YES:-,author:text:YES:-,locale:text:YES:-,register:text:YES:-" ] && echo 1 || echo 0) "ordinary deploy: nullable text, no default — $shape"
after="$(q "$db" "$acl")|$(q "$db" "$colacl")|$(q "$db" "$defacl")"
ok $([ "$before" = "$after" ] && echo 1 || echo 0) "ordinary deploy: table, column and default ACLs unchanged — before $before after $after"
u=$(url "$db")
set +e
DATABASE_URL="$u" DIRECT_URL="$u" npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code > "$dir/diff.log" 2>&1
de=$?
set -e
ok $([ $de -eq 0 ] && echo 1 || echo 0) "ordinary deploy: database equals prisma/schema.prisma (migrate diff exit $de)"
[ $de -eq 0 ] || head -20 "$dir/diff.log"
ok $(grep -qiE '\b(GRANT|REVOKE|OWNER|DEFAULT PRIVILEGES|SECURITY)\b' "$MIG/migration.sql" && echo 0 || echo 1) "migration text has no GRANT/REVOKE/OWNER/default-privilege statements"

echo "migration sha256 $(shasum -a 256 "$MIG/migration.sql" | cut -c1-64)"
if [ $failed -gt 0 ]; then echo "coach migration atomic: $passed passed, $failed failed"; exit 1; fi
echo "coach migration atomic: $passed checks passed (disposable PostgreSQL, socket only)"
