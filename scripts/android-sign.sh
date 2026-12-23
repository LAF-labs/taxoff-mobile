#!/bin/bash
# 출시용 APK에 정식 서명 키로 서명하고, 그 키로 서명됐는지 확인한다.
# 실행: bash scripts/android-sign.sh <release.apk> [키 이름]    결과: 같은 폴더의 <이름>-signed.apk
# 키는 scripts/android-key.sh가 만든다. 키체인에 비밀번호가 없으면(새 Mac) 물어본다.
set -euo pipefail

APK=${1:?실행: bash scripts/android-sign.sh <release.apk> [키 이름]}
NAME=${2:-taxoff-android}
KEY=$HOME/.config/tex-secrets/$NAME.p12
OUT=${APK%.apk}-signed.apk
[ -n "${JAVA_HOME:-}" ] && PATH=$JAVA_HOME/bin:$PATH
stop() { echo "멈췄어요: $1" >&2; exit 1; }

keytool -help >/dev/null 2>&1 || stop "Java(keytool)가 없어요."
[ -f "$APK" ] || stop "APK가 없어요($APK)."
[ -f "$KEY" ] || stop "서명 키가 없어요($KEY)."
[ -e "$OUT" ] && stop "서명한 APK가 이미 있어요($OUT)."
TOOLS=$(ls -d "${ANDROID_HOME:-$HOME/Library/Android/sdk}"/build-tools/*/ 2>/dev/null | sort -V | tail -1) || true
[ -x "${TOOLS}apksigner" ] || stop "Android build-tools(35 이상)가 없어요."

PASS=$(security find-generic-password -s "$NAME" -a "$NAME" -w 2>/dev/null) || { read -rsp "서명 키 비밀번호: " PASS; echo; }
export PASS
WANT=$(keytool -exportcert -keystore "$KEY" -storepass:env PASS -alias taxoff 2>/dev/null | openssl dgst -sha256 | awk '{print $NF}') || stop "비밀번호가 맞지 않아요."

TMP=$OUT.tmp
trap 'rm -f "$TMP" "$TMP.idsig"' EXIT
"${TOOLS}zipalign" -c -P 16 4 "$APK" >/dev/null || stop "정렬되지 않은 APK예요. 출시 빌드가 만든 파일을 넣어 주세요."
"${TOOLS}apksigner" sign --ks "$KEY" --ks-type PKCS12 --ks-key-alias taxoff --ks-pass env:PASS --v4-signing-enabled false --out "$TMP" "$APK"
GOT=$("${TOOLS}apksigner" verify --print-certs "$TMP" | sed -n 's/.*certificate SHA-256 digest: //p' | sort -u)
[ "$GOT" = "$WANT" ] || stop "서명한 키가 달라요."
mv "$TMP" "$OUT"
echo "서명했어요: $OUT"
echo "서명 키 지문(공개해도 되는 값): $WANT"
