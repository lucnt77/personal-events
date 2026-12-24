#!/usr/bin/env bash
set -euo pipefail
# Secrets live only on the runner. Never publish or commit the keystore.
if [[ -z "${SSK_KEYSTORE_B64:-}" && -z "${SSK_KEYSTORE_PASSWORD:-}" ]]; then
  echo "enabled=false" >> "$GITHUB_OUTPUT"
  echo "::notice::No signing secrets configured: online APK publishing is disabled."
  exit 0
fi
if [[ -z "${SSK_KEYSTORE_B64:-}" || -z "${SSK_KEYSTORE_PASSWORD:-}" ]]; then
  echo "::error::Both SSK_KEYSTORE_B64 and SSK_KEYSTORE_PASSWORD must be configured."
  exit 1
fi
umask 077
keyfile="$RUNNER_TEMP/ssk-release.p12"
printf '%s' "$SSK_KEYSTORE_B64" | base64 --decode > "$keyfile"
keytool -list -storetype PKCS12 -keystore "$keyfile" -alias ssk-release -storepass:env SSK_KEYSTORE_PASSWORD >/dev/null
echo "SSK_SIGNING_FILE=$keyfile" >> "$GITHUB_ENV"
echo "enabled=true" >> "$GITHUB_OUTPUT"
