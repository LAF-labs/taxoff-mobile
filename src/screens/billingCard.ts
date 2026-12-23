import { Alert, Linking } from 'react-native';
import { cardUrl } from '../billing';
import type { DeviceKeys } from '../keyring';
import { accountOrigin } from '../net/account';
import { deviceAuthFor, fetchJson } from '../net/devauth';

export async function openCard(pairId: string, keys: DeviceKeys): Promise<void> {
  try {
    await Linking.openURL(await cardUrl(fetchJson, accountOrigin(), deviceAuthFor(pairId, keys.deviceId, keys.vm)));
  } catch {
    Alert.alert('카드 창을 열지 못했어요', '잠시 뒤 다시 해 주세요.');
  }
}
