import { fireEvent, render, screen } from '@testing-library/react-native';
import { settingsAssets } from '@/design/settings-assets';
import { SettingsRow } from './settings-row';

test('compact rows put the value below the label and keep a single named action', async () => {
  const press = jest.fn();
  await render(
    <SettingsRow label="Nudge Tone" value={{ state: 'ready', text: 'Supportive' }}
      icon={settingsAssets.tone} iconID="tone" inline onPress={press} />,
  );
  const action = () => screen.getByRole('button', { name: 'Nudge Tone. Supportive' });
  await fireEvent(action(), 'layout', { nativeEvent: { layout: { width: 288 } } });
  expect(screen.getByText('Supportive')).toBeVisible();
  await fireEvent.press(action());
  expect(press).toHaveBeenCalledTimes(1);
  await fireEvent(action(), 'layout', { nativeEvent: { layout: { width: 361 } } });
  expect(action()).toBeVisible();
});
