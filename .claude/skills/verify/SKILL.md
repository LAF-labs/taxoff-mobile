---
name: verify
description: 폰 앱의 바뀐 흐름을 맥 없이 실제로 눌러 확인하는 방법
---
1. 별도 `git worktree`에서 `index.ts`를 임시 `preview-web.tsx`로 바꿔 `SessionProvider > QueueProvider > MainScreen`을 띄운다. `initial`은 `emptyData()`에 가짜 `pair`, `pcCopy`, `cmds`를 넣는다. 임시 파일은 커밋하지 않는다.
2. 웹에는 `expo-file-system`과 `SaxNativeModule`이 없다. `metro.config.cjs`의 `resolveRequest`에서 메모리 대역으로 바꾼다. 열쇠는 0이 아닌 값이라야 대화 기록이 남는다.
3. `CI=1 npx expo start --web --port 8099 --clear`를 띄우고 Playwright로 `testID`를 누른다. 파일을 고치면 다시 띄운다.
4. 화면 잠금은 `SessionProvider`의 `key`를 바꾸고 `loadData`로 다시 읽어 흉내 낸다. 잠금 전후에 카드와 적던 값이 같아야 한다.
5. 연결과 보내기: `node dev/dummy-pc.ts`를 띄운 채 `node dev/smoke-phone.ts`.
6. 웹으로 알 수 없는 것: Face ID, 푸시, 카메라, 실제 자판, 백그라운드 시간. 실제 아이폰에서 본다.
