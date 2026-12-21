import { saveAIChoice } from '@/features/legal/ai-choice';
import { Platform } from 'react-native';
import { setupRepository } from '@/features/onboarding/progress-storage';
import { eraseGoogleBindings } from '../native/android-google-sources';
import { nativeOwnerSession } from '../native/native-owner-session';
import { productNativePort } from '../native/product-ports';
import { eraseDeletedOwner } from './erase-deleted-owner';

jest.mock('@/features/legal/ai-choice', () => ({ saveAIChoice: jest.fn() }));
jest.mock('@/features/onboarding/progress-storage', () => ({
  setupRepository: jest.fn().mockReturnValue({ eraseDeletedOwner: jest.fn() }),
}));
jest.mock('../native/android-google-sources', () => ({ eraseGoogleBindings: jest.fn() }));
jest.mock('../native/native-owner-session', () => ({ nativeOwnerSession: { eraseDeletedOwner: jest.fn() } }));
jest.mock('../native/product-ports', () => ({ productNativePort: {
  interventionEndOwner: jest.fn(), selectionEndOwner: jest.fn(),
} }));

it('uses the deleted project and subject for each native cleanup operation', async () => {
  await eraseDeletedOwner('project', 'owner');
  expect(setupRepository).toHaveBeenCalledWith('project');
  expect(saveAIChoice).toHaveBeenCalledWith('owner', false);
  expect(setupRepository('project').eraseDeletedOwner).toHaveBeenCalledWith('owner');
  if (Platform.OS === 'android') {
    expect(productNativePort!.interventionEndOwner).toHaveBeenCalledWith('project:owner', true);
    expect(productNativePort!.selectionEndOwner).toHaveBeenCalledWith('project:owner', true);
    expect(eraseGoogleBindings).toHaveBeenCalledWith('project:owner');
    expect(nativeOwnerSession!.eraseDeletedOwner).not.toHaveBeenCalled();
  } else {
    expect(nativeOwnerSession!.eraseDeletedOwner).toHaveBeenCalledWith('project', 'owner');
    expect(productNativePort!.interventionEndOwner).not.toHaveBeenCalled();
    expect(eraseGoogleBindings).not.toHaveBeenCalled();
  }
});

it('propagates a failed local cleanup so Auth retains its retry marker', async () => {
  const method = Platform.OS === 'android' ? productNativePort!.selectionEndOwner : nativeOwnerSession!.eraseDeletedOwner!;
  (method as jest.Mock).mockRejectedValueOnce(new Error('unavailable'));
  await expect(eraseDeletedOwner('project', 'owner')).rejects.toThrow('Device cleanup pending');
});

it('retains cleanup when clearing consent fails and permits a local retry', async () => {
  (saveAIChoice as jest.Mock).mockRejectedValueOnce(new Error('storage'));
  await expect(eraseDeletedOwner('project', 'owner')).rejects.toThrow('Device cleanup pending');
  await expect(eraseDeletedOwner('project', 'owner')).resolves.toBeUndefined();
});
