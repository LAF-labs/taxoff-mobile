import { Linking, View } from 'react-native';
import { PRIVACY_URL } from '../config';
import { space } from '../theme';
import { Actions } from '../ui/card';
import { Button, Group, Row, T } from '../ui/kit';
import { Sheet } from '../ui/sheet';

export function AiConsent({ onYes, onClose }: { onYes: () => void; onClose: () => void }) {
  return (
    <Sheet
      title="AI가 답해도 될까요?"
      height="fit"
      onClose={onClose}
      testID="ai-consent"
      footer={
        <Actions>
          <Button label="동의하고 보내기" onPress={onYes} testID="ai-consent-yes" />
          <Button kind="secondary" label="그만두기" onPress={onClose} testID="ai-consent-no" />
        </Actions>
      }
    >
      <View style={{ gap: space.s4 }}>
        <T v="body">답을 만들려고 대화 글을 AI 회사에 보내요. 이름과 번호는 가리고 보내요.</T>
        <Group>
          <Row label="받는 곳" sub="OpenAI, OpenRouter(Makora, Cohere, Crusoe)" />
          <Row label="개인정보 처리방침" onPress={() => void Linking.openURL(PRIVACY_URL).catch(() => {})} testID="ai-consent-privacy" />
        </Group>
      </View>
    </Sheet>
  );
}
