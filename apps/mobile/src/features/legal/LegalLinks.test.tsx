import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { LegalLinks } from './LegalLinks';

it.each(['Privacy Policy', 'Terms of Use'])('aligns the %s title and Done in the same header', async title => {
  await render(<LegalLinks />);
  await fireEvent.press(screen.getByText(title));
  const header = screen.getByTestId('legal-header');
  expect(header).toHaveStyle({ flexDirection: 'row', alignItems: 'center', minHeight: 56 });
  expect(within(header).getByRole('header', { name: 'Hoosh ' + title })).toBeOnTheScreen();
  const done = within(header).getByRole('button', { name: 'Done' });
  expect(done).toHaveStyle({ minHeight: 44, minWidth: 44 });
  await fireEvent.press(done);
  expect(screen.queryByText('Done')).toBeNull();
});
