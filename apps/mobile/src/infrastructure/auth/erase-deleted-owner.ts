import { Platform } from 'react-native';

import { setupRepository } from '@/features/onboarding/progress-storage';
import { eraseGoogleBindings } from '../native/android-google-sources';
import { nativeOwnerSession } from '../native/native-owner-session';
import { productNativePort } from '../native/product-ports';

/** Runs only after a confirmed Auth deletion, with the private UI already detached.
 * Every step is owner-specific and safe to repeat after a crash. */
export async function eraseDeletedOwner(project: string, userID: string) {
  const cleanup: Promise<unknown>[] = [setupRepository(project).eraseDeletedOwner(userID)];
  if (Platform.OS === 'android') {
    const owner = `${project}:${userID}`;
    cleanup.push(eraseGoogleBindings(owner));
    if (productNativePort) {
      cleanup.push(productNativePort.interventionEndOwner(owner, true),
        productNativePort.selectionEndOwner(owner, true));
    }
  }
  if (Platform.OS === 'ios' && nativeOwnerSession) {
    cleanup.push(nativeOwnerSession.eraseDeletedOwner
      ? nativeOwnerSession.eraseDeletedOwner(project, userID)
      : Promise.reject(new Error('Update Hoosh to finish cleanup.')));
  }
  const results = await Promise.allSettled(cleanup);
  if (results.some(item => item.status === 'rejected')) throw new Error('Device cleanup pending.');
}
