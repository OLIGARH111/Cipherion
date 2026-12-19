#!/usr/bin/env bash
# Prints which variables are SET or EMPTY in .env. Never prints values.
set -euo pipefail
ENV_FILE="${1:-/home/cipherion/Cipherion/.env}"
required="TURSO_DATABASE_URL TURSO_AUTH_TOKEN PUBLIC_ORIGIN VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY VAPID_SUBJECT AI_API_KEY ADMIN_USER_IDS"
optional="AI_BASE_URL AI_MODEL AI_MODELS AI_VISION_MODEL AI_API_STYLE TRANSCRIPTION_URL TRANSCRIPTION_KEY TRANSCRIPTION_MODEL TURN_URLS TURN_SHARED_SECRET METERED_TURN_API_KEY METERED_TURN_DOMAIN CLOUDFLARE_TURN_KEY_ID CLOUDFLARE_TURN_API_TOKEN ICE_SERVERS SFU_PUBLIC_IP SFU_PORT_MIN SFU_PORT_MAX EMAIL_AUTH_ENABLED EMAIL_PROVIDER EMAIL_FROM RESEND_API_KEY EMAIL_CODE_SECRET LINK_PREVIEW_SECRET VERIFICATION_TOKEN ANDROID_APK_URL ANDROID_CERT_SHA256 ANDROID_PACKAGE MAX_UPLOAD_MB MEDIA_STORAGE_MODE S3_BUCKET"
[ "$(stat -c %a "$ENV_FILE")" = 600 ] || echo "WARN: $ENV_FILE permissions are not 600"
val() { grep -E "^[[:space:]]*(export[[:space:]]+)?$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- | tr -d '"'"'"' '; }
for k in $required; do [ -n "$(val "$k")" ] && echo "OK      $k" || echo "MISSING $k (required)"; done
for k in $optional; do [ -n "$(val "$k")" ] && echo "set     $k" || echo "-       $k"; done
grep -qE '^RENDER=' "$ENV_FILE" && echo "WARN: remove RENDER= from .env on the VPS" || true
