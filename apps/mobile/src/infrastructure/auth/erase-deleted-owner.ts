import { saveAIChoice } from '@/features/legal/ai-choice';
import { recordCleanupStage } from './cleanup-stage';
import { Platform } from 'react-native';

import { setupRepository } from '@/features/onboarding/progress-storage';
import { eraseGoogleBindings } from '../native/android-google-sources';
import { nativeOwnerSession } from '../native/native-owner-session';
import { productNativePort } from '../native/product-ports';

/** Runs only after a confirmed Auth deletion, with the private UI already detached.
 * Every step is owner-specific and safe to repeat after a crash. */
export async function eraseDeletedOwner(project: string, userID: string) {
  const cleanup: Promise<unknown>[] = [
    setupRepository(project).eraseDeletedOwner(userID),
    saveAIChoice(userID, false),
  ];
  if (Platform.OS === 'android') {
    const owner = `${project}:${userID}`;
    cleanup.push(eraseGoogleBindings(owner));
    if (productNativePort) {
      cleanup.push(productNativePort.interventionEndOwner(owner, true),
        productNativePort.selectionEndOwner(owner, true));
    } else {
      // Never discard the recovery marker while native rules might still be installed.
      cleanup.push(Promise.reject(new Error('Android cleanup unavailable.')));
    }
  }
  if (Platform.OS === 'ios') {
    cleanup.push(nativeOwnerSession?.eraseDeletedOwner
      ? nativeOwnerSession.eraseDeletedOwner(project, userID)
      : Promise.reject(new Error('Update Hoosh to finish cleanup.')));
  }
  const results = await Promise.allSettled(cleanup);
  const failed = results.findIndex(item => item.status === 'rejected');
  if (failed >= 0) {
    if (failed === 0) recordCleanupStage('setup');
    throw new Error('Device cleanup pending.');
  }
}
