#!/usr/bin/env bash
# Skrip serangan black-box. Pakai: test/attack.sh <BASE_URL> [PASSWORD]
# Tanpa PASSWORD: hanya uji yang tidak butuh login (aman untuk produksi/preview).
# Catatan: uji brute force mengunci IP kamu sendiri 15 menit. Bersihkan dengan:
#   npx wrangler d1 execute gebang-inbox-db --remote --command "DELETE FROM ratelimit"
set -u
BASE="${1:?pakai: attack.sh <BASE_URL> [PASSWORD]}"
PW="${2:-}"
pass=0; fail=0
check() { # nama, hasil, harapan
  if [ "$2" = "$3" ]; then pass=$((pass+1)); printf 'LULUS  %-58s -> %s\n' "$1" "$2"
  else fail=$((fail+1)); printf 'GAGAL  %-58s -> %s (harusnya %s)\n' "$1" "$2" "$3"; fi
}
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
hdr() { curl -s -D - -o /dev/null "$1" | tr -d '\r' | grep -i "^$2:" | cut -d' ' -f2- ; }

echo "== Header halaman"
csp=$(hdr "$BASE/" content-security-policy)
check "CSP ada frame-ancestors 'none'" "$(echo "$csp" | grep -c "frame-ancestors 'none'")" 1
check "CSP script hanya nonce" "$(echo "$csp" | grep -Ec "script-src 'nonce-[0-9a-f]{32}'")" 1
check "X-Frame-Options" "$(hdr "$BASE/" x-frame-options)" "DENY"
check "Referrer-Policy" "$(hdr "$BASE/" referrer-policy)" "no-referrer"
check "/health tidak bocor konfigurasi" "$(curl -s "$BASE/health")" '{"ok":true}'
check "/api/me tanpa apiKeySet" "$(curl -s "$BASE/api/me" | grep -c apiKeySet)" 0

echo "== Semua API wajib login"
for r in "GET /api/emails" "GET /api/poll" "GET /api/addresses" "GET /api/emails/x" "DELETE /api/emails/x" "POST /api/emails/x/read" "POST /api/password" "POST /api/logout-all"; do
  set -- $r
  check "$1 $2 tanpa login" "$(code -X "$1" -H "Origin: $BASE" -H 'Content-Type: application/json' -d '{}' "$BASE$2")" 401
done
check "cookie palsu" "$(code -H 'Cookie: __Host-gebang_inbox=MS45OTk5OTk5OTk5OTk5OS5kZWFkYmVlZg' "$BASE/api/emails")" 401
check "cookie format lama" "$(code -H 'Cookie: gebang_inbox_session=apa' "$BASE/api/emails")" 401

echo "== CSRF"
check "login dari Origin asing" "$(code -X POST -H 'Origin: https://evil.example.com' -H 'Content-Type: application/json' -d '{"password":"x"}' "$BASE/api/login")" 403
check "login Sec-Fetch-Site: cross-site" "$(code -X POST -H 'Sec-Fetch-Site: cross-site' -H 'Content-Type: application/json' -d '{"password":"x"}' "$BASE/api/login")" 403

echo "== Brute force login (5 salah lalu terkunci)"
for i in 1 2 3 4 5; do
  check "tebakan salah #$i" "$(code -X POST -H "Origin: $BASE" -H 'Content-Type: application/json' -d "{\"password\":\"tebakan-$i\"}" "$BASE/api/login")" 401
done
check "tebakan #6 diblokir" "$(code -X POST -H "Origin: $BASE" -H 'Content-Type: application/json' -d '{"password":"tebakan-6"}' "$BASE/api/login")" 429
if [ -n "$PW" ]; then
  check "password BENAR pun diblokir saat terkunci" "$(code -X POST -H "Origin: $BASE" -H 'Content-Type: application/json' -d "{\"password\":\"$PW\"}" "$BASE/api/login")" 429
fi
echo "   Retry-After: $(curl -s -D - -o /dev/null -X POST -H "Origin: $BASE" -H 'Content-Type: application/json' -d '{"password":"x"}' "$BASE/api/login" | tr -d '\r' | grep -i '^retry-after' | cut -d' ' -f2) detik"

echo
echo "Hasil: $pass lulus, $fail gagal"
[ "$fail" = 0 ]
