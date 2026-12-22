import { useCameraPermissions } from 'expo-camera';
import { Linking } from 'react-native';

export function useCameraAccess(preview?: { denied?: boolean }) {
  const [real, request] = useCameraPermissions();
  const perm = preview?.denied ? { granted: false, canAskAgain: false } : real;
  const blocked = !!perm && !perm.granted && !perm.canAskAgain;
  return {
    granted: !!perm?.granted,
    blocked,
    open: () => void (blocked ? Linking.openSettings() : request()),
    label: (ask: string) => (blocked ? '설정에서 허용' : ask),
  };
}
