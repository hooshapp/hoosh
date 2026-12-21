import { fireEvent, render, screen } from '@testing-library/react-native';
import { LegalReview } from './LegalReview';

it('requires separate choices and keeps them through reading and retry', async () => {
  const accept = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  await render(<LegalReview accept={accept} signOut={jest.fn()} />);
  const save = () => screen.getByRole('button', { name: 'Accept and continue' });
  expect(save()).toBeDisabled();
  await fireEvent.press(screen.getByRole('checkbox', { name: /Terms/ }));
  expect(save()).toBeDisabled();
  await fireEvent.press(screen.getByRole('link', { name: 'Privacy Policy' }));
  await fireEvent.press(screen.getByText('Done'));
  expect(save()).toBeDisabled();
  expect(accept).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('checkbox', { name: /Privacy/ }));
  await fireEvent.press(save());
  await screen.findByText(/couldn’t save/);
  await fireEvent.press(save());
  expect(accept).toHaveBeenCalledTimes(2);
  expect(accept).toHaveBeenCalledWith(false);
});

it('allows signing out without agreeing', async () => {
  const accept = jest.fn();
  const signOut = jest.fn();
  await render(<LegalReview accept={accept} signOut={signOut} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(accept).not.toHaveBeenCalled();
});

it('shows email verification without automatically accepting terms', async () => {
  await render(<LegalReview emailVerified accept={jest.fn()} signOut={jest.fn()} />);
  expect(screen.getByText('Your email is verified.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Accept and continue' })).toBeDisabled();
});

it('defaults OpenAI sharing off and only permits it with a separate opt-in', async () => {
  const accept = jest.fn().mockResolvedValue(undefined);
  await render(<LegalReview accept={accept} signOut={jest.fn()} />);
  const ai = screen.getByRole('checkbox', { name: /OpenAI/ });
  expect(ai).not.toBeChecked();
  await fireEvent.press(ai);
  expect(screen.getByRole('button', { name: 'Accept and continue' })).toBeDisabled();
  await fireEvent.press(screen.getByRole('checkbox', { name: /Terms/ }));
  await fireEvent.press(screen.getByRole('checkbox', { name: /Privacy/ }));
  await fireEvent.press(screen.getByRole('button', { name: 'Accept and continue' }));
  expect(accept).toHaveBeenCalledWith(true);
});
