#!/usr/bin/env bash
# One fixed Apple Development certificate for the TestFlight workflow (.github/workflows/testflight.yml).
# Without one, every CI archive let Xcode create a new certificate ("Created via API") whose private key died
# with the runner, until the account hit Apple's limit. This creates the certificate through the App Store
# Connect API, stores it with its key as repository secrets (APPLE_CERT_P12, APPLE_CERT_PASSWORD) and its id
# as the variable APPLE_CERT_ID; a rerun replaces it and revokes the previous one.
#   ./scripts/ci-certificate.sh                   → new CI certificate
#   ./scripts/ci-certificate.sh --revoke-orphans  → first revoke the other "Created via API" development
#                                                   certificates (lists them and asks)
# Needs Config/asc.env (ASC_KEY_ID, ASC_ISSUER_ID, the .p8 key) and gh logged in to this repository.
set -euo pipefail
cd "$(dirname "$0")/.."
# LibreSSL: its .p12 (3DES) is what `security import` reads on every macOS
OPENSSL=/usr/bin/openssl

[ -f Config/asc.env ] && source Config/asc.env
: "${ASC_KEY_ID:?ASC_KEY_ID fehlt (Config/asc.env)}"
: "${ASC_ISSUER_ID:?ASC_ISSUER_ID fehlt (Config/asc.env)}"
ASC_KEY_PATH="${ASC_KEY_PATH:-$HOME/.appstoreconnect/private_keys/AuthKey_$ASC_KEY_ID.p8}"
[ -f "$ASC_KEY_PATH" ] || { echo "Schlüssel $ASC_KEY_PATH fehlt" >&2; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "gh ist nicht angemeldet (gh auth login)" >&2; exit 1; }

API=https://api.appstoreconnect.apple.com/v1
tmp=$(mktemp -d)
NEW_ID=""
STORED=""
cleanup() {
  # a certificate that never made it into the secrets would be the next orphan
  if [ -n "$NEW_ID" ] && [ -z "$STORED" ]; then
    echo "Abbruch – widerrufe das eben erstellte Zertifikat $NEW_ID" >&2
    api DELETE "/certificates/$NEW_ID" >/dev/null || true
  fi
  rm -rf "$tmp"
}
trap cleanup EXIT

b64url() { "$OPENSSL" base64 -A | tr '+/' '-_' | tr -d '='; }

# ES256 JWT for the App Store Connect API (20 minutes)
token() {
  local now header payload ints
  now=$(date +%s)
  header=$(printf '{"alg":"ES256","kid":"%s","typ":"JWT"}' "$ASC_KEY_ID" | b64url)
  payload=$(printf '{"iss":"%s","iat":%d,"exp":%d,"aud":"appstoreconnect-v1"}' "$ASC_ISSUER_ID" "$now" "$((now + 1200))" | b64url)
  # openssl signs DER (SEQUENCE of r, s); a JWT carries r||s, each 32 bytes
  ints=$(printf '%s.%s' "$header" "$payload" | "$OPENSSL" dgst -sha256 -sign "$ASC_KEY_PATH" |
    "$OPENSSL" asn1parse -inform DER | awk -F: '/INTEGER/ { printf "%064s\n", $NF }' | tr ' ' 0)
  printf '%s.%s.%s' "$header" "$payload" "$(tr -d '\n' <<<"$ints" | xxd -r -p | b64url)"
}

# api METHOD PATH [JSON] → the response body; fails with Apple's error text
api() {
  local out code
  out=$(curl -gsS -w '\n%{http_code}' -X "$1" "$API$2" -H "Authorization: Bearer $(token)" \
    -H 'Content-Type: application/json' ${3:+--data "$3"})
  code=${out##*$'\n'}
  out=${out%$'\n'*}
  if [ "$code" -ge 300 ]; then
    echo "App Store Connect $1 $2: HTTP $code $(jq -r '[.errors[]?.detail] | join("; ")' <<<"$out" 2>/dev/null)" >&2
    return 1
  fi
  printf '%s' "$out"
}

if [ "${1:-}" = --revoke-orphans ]; then
  current=$(gh variable get APPLE_CERT_ID 2>/dev/null || true)
  orphans=$(api GET "/certificates?filter[certificateType]=DEVELOPMENT&limit=200" |
    jq -r --arg keep "$current" '.data[] | select(.attributes.displayName == "Created via API" and .id != $keep)
      | "\(.id)\t\(.attributes.expirationDate[0:10])"')
  if [ -n "$orphans" ]; then
    echo "Entwicklungszertifikate „Created via API“ (ohne das aktuelle CI-Zertifikat), läuft ab:"
    sed 's/^/  /' <<<"$orphans"
    read -r -p "Alle widerrufen? [y/N] " yes
    if [ "$yes" = y ]; then
      while IFS=$'\t' read -r id _; do api DELETE "/certificates/$id" >/dev/null && echo "  widerrufen: $id"; done <<<"$orphans"
    fi
  else
    echo "Keine verwaisten Zertifikate."
  fi
fi

previous=$(gh variable get APPLE_CERT_ID 2>/dev/null || true)

# Apple issues development certificates for RSA 2048 keys only
"$OPENSSL" genrsa -out "$tmp/key.pem" 2048 2>/dev/null
"$OPENSSL" req -new -key "$tmp/key.pem" -subj "/CN=Hollr CI/O=Hollr" -out "$tmp/csr.pem"
csr=$(jq -Rs . <"$tmp/csr.pem")
created=$(api POST /certificates \
  "{\"data\":{\"type\":\"certificates\",\"attributes\":{\"certificateType\":\"DEVELOPMENT\",\"csrContent\":$csr}}}")
NEW_ID=$(jq -r .data.id <<<"$created")
jq -r .data.attributes.certificateContent <<<"$created" | "$OPENSSL" base64 -d -A >"$tmp/cert.der"
"$OPENSSL" x509 -inform DER -in "$tmp/cert.der" -out "$tmp/cert.pem"
password=$("$OPENSSL" rand -hex 24)
"$OPENSSL" pkcs12 -export -inkey "$tmp/key.pem" -in "$tmp/cert.pem" -name "Hollr CI" \
  -out "$tmp/ci.p12" -passout "pass:$password"

"$OPENSSL" base64 -A -in "$tmp/ci.p12" | gh secret set APPLE_CERT_P12
gh secret set APPLE_CERT_PASSWORD --body "$password"
gh variable set APPLE_CERT_ID --body "$NEW_ID"
STORED=1
echo "✔ CI-Zertifikat $NEW_ID ($(jq -r .data.attributes.expirationDate <<<"$created" | cut -c1-10)) in den Secrets."

if [ -n "$previous" ] && [ "$previous" != "$NEW_ID" ]; then
  api DELETE "/certificates/$previous" >/dev/null && echo "  vorheriges CI-Zertifikat $previous widerrufen" ||
    echo "  vorheriges CI-Zertifikat $previous ließ sich nicht widerrufen (schon weg?)"
fi
