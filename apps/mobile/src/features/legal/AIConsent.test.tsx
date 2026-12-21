import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AIConsentProvider, AISettings } from './AIConsent';
import { readAIChoice } from './ai-choice';

it('persists a grant for only the current owner and allows revocation', async () => {
  await render(<AIConsentProvider owner="one"><AISettings /></AIConsentProvider>);
  const toggle = screen.getByLabelText('Share with OpenAI on this device');
  await waitFor(() => expect(toggle).toBeEnabled());
  await fireEvent(toggle, 'valueChange', true);
  expect(await readAIChoice('one')).toBe(true);
  expect(await readAIChoice('two')).toBe(false);
  await fireEvent(toggle, 'valueChange', false);
  expect(await readAIChoice('one')).toBe(false);
});
