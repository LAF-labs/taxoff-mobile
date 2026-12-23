#!/bin/bash
# Android 정식 서명 키를 만든다. 대표 Mac에서 대표가 한 번만 실행한다.
# 실행: bash scripts/android-key.sh [이름]    이름은 연습용 키를 따로 만들 때만 준다(기본 taxoff-android).
# 결과: ~/.config/tex-secrets/<이름>.p12, 로그인 키체인의 <이름>(비밀번호), USB에 옮길 폴더 ~/<이름>-USB.
# 비밀번호와 키는 화면과 명령줄에 나오지 않는다. 키가 이미 있으면 아무것도 바꾸지 않고 멈춘다.
set -euo pipefail
umask 077

NAME=${1:-taxoff-android}
DIR=$HOME/.config/tex-secrets
KEY=$DIR/$NAME.p12
USB=$HOME/$NAME-USB
[ -n "${JAVA_HOME:-}" ] && PATH=$JAVA_HOME/bin:$PATH
stop() { echo "멈췄어요: $1" >&2; exit 1; }

[[ $NAME =~ ^[a-z0-9-]+$ ]] || stop "이름은 영문 소문자, 숫자, - 만 쓸 수 있어요."
keytool -help >/dev/null 2>&1 || stop "Java(keytool)가 없어요."
[ -e "$KEY" ] && stop "서명 키가 이미 있어요($KEY)."
[ -e "$USB" ] && stop "USB 폴더가 이미 있어요($USB)."
rc=0; security find-generic-password -s "$NAME" -a "$NAME" >/dev/null 2>&1 || rc=$?
[ $rc -eq 0 ] && stop "키체인에 이 키의 비밀번호가 이미 있어요($NAME)."
[ $rc -eq 44 ] || stop "키체인을 읽지 못했어요(코드 $rc)."

echo "서명 키의 비밀번호를 정해 주세요. 영문과 숫자로 12자 이상이에요."
echo "종이에 적어 USB와 다른 곳에 두세요. 입력하는 글자는 보이지 않아요."
read -rsp "비밀번호: " PASS; echo
[[ $PASS =~ ^[A-Za-z0-9]{12,}$ ]] || stop "영문과 숫자로 12자 이상이어야 해요."
read -rsp "한 번 더: " AGAIN; echo
[ "$PASS" = "$AGAIN" ] || stop "두 비밀번호가 달라요."
export PASS

mkdir -p "$DIR"
WORK=$(mktemp -d "$DIR/new.XXXXXX")
SAVED=
cleanup() {
  rm -rf "$WORK"
  [ -z "$SAVED" ] || security delete-generic-password -s "$NAME" -a "$NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

keytool -genkeypair -keystore "$WORK/key.p12" -storetype PKCS12 -storepass:env PASS -alias taxoff \
  -keyalg RSA -keysize 4096 -sigalg SHA256withRSA -validity 10950 -dname "CN=TaxOff, O=LAF, C=KR" >/dev/null 2>&1 || stop "키를 만들지 못했어요."

SAVED=1
printf 'add-generic-password -s "%s" -a "%s" -w "%s"\n' "$NAME" "$NAME" "$PASS" | security -i >/dev/null 2>&1 || true
[ "$(security find-generic-password -s "$NAME" -a "$NAME" -w 2>/dev/null)" = "$PASS" ] || stop "비밀번호를 키체인에 넣지 못했어요."

mkdir "$USB"
cp "$WORK/key.p12" "$USB/$NAME.p12"
cat > "$USB/읽어 주세요.txt" <<TXT
택스오프 Android 서명 키 사본 (암호로 잠겨 있음)

Mac을 잃어버렸을 때:
1. 새 Mac에 이 폴더의 $NAME.p12를 ~/.config/tex-secrets/ 에 넣는다.
2. 서명할 때 종이에 적어 둔 비밀번호를 넣는다.

이 파일과 비밀번호 가운데 하나라도 없으면 되살릴 수 없다.
비밀번호는 이 USB에 두지 않는다.
TXT
keytool -list -keystore "$USB/$NAME.p12" -storepass:env PASS -alias taxoff >/dev/null 2>&1 || stop "USB 사본이 열리지 않아요. $USB 폴더를 지우고 다시 해 주세요."
ln "$WORK/key.p12" "$KEY"
SAVED=

echo
echo "다 됐어요."
echo "1. 지금 열리는 폴더($NAME-USB)를 USB에 옮겨 주세요."
echo "2. USB에 들어간 것을 보고 나서 Mac에 있는 그 폴더는 지워 주세요."
open "$USB" || true
