import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Alert, PermissionsAndroid, Platform } from 'react-native';
import { useNativeOwner, type NativeOwner } from '@/features/protection/native-owner-boundary';
import { useAccountData } from '@/infrastructure/query/account-data-provider';
import { useAndroidGoogleCalendar } from './use-android-google-calendar';

jest.mock('@/features/protection/native-owner-boundary', () => ({ useNativeOwner: jest.fn() }));
jest.mock('@/infrastructure/query/account-data-provider', () => ({ useAccountData: jest.fn() }));

const owner = 'qa:calendar-owner';
const androidIt = Platform.OS === 'android' ? it : it.skip;

function fixture() {
  const settings = jest.fn().mockResolvedValue('off');
  const port = {
    androidCalendarSettings: settings,
    interventionOpen: jest.fn().mockResolvedValue('fixture-token'),
    interventionRelease: jest.fn().mockResolvedValue(undefined),
  };
  const scope = { isCurrent: jest.fn(() => true), assertCurrent: jest.fn() };
  jest.mocked(useNativeOwner).mockReturnValue({ owner, generation: 1, port } as unknown as NativeOwner);
  jest.mocked(useAccountData).mockReturnValue({ scope } as unknown as ReturnType<typeof useAccountData>);
  return { scope, port, settings };
}

beforeEach(() => {
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => buttons?.[1]?.onPress?.());
});
afterEach(() => jest.restoreAllMocks());

androidIt('declining the in-app disclosure does not request Calendar or enable a previously granted connection', async () => {
  const { settings } = fixture();
  const permission = jest.spyOn(PermissionsAndroid, 'request');
  jest.mocked(Alert.alert).mockImplementationOnce((_title, message, buttons) => {
    expect(message).toMatch(/background.*notifications.*sync/);
    buttons?.[0]?.onPress?.();
  });
  const { result } = await renderHook(useAndroidGoogleCalendar);
  await waitFor(() => expect(result.current.onPress).toBeDefined());
  await act(async () => { result.current.onPress?.(); });
  expect(Alert.alert).toHaveBeenCalledTimes(1);
  expect(permission).not.toHaveBeenCalled();
  expect(settings.mock.calls).toEqual([[owner, 'fixture-token', null]]);
});

it('keeps the Calendar action unavailable without the native feature', async () => {
  fixture();
  jest.mocked(useNativeOwner).mockReturnValue(null);
  const { result } = await renderHook(useAndroidGoogleCalendar);
  expect(result.current).toEqual({ value: { state: 'unavailable' } });
});

androidIt('requests read permission from an explicit action and connects and disconnects under a lease', async () => {
  const { settings, port } = fixture();
  settings.mockResolvedValueOnce('off').mockResolvedValueOnce('connected').mockResolvedValueOnce('off');
  const permission = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
  const { result } = await renderHook(useAndroidGoogleCalendar);
  await waitFor(() => expect(result.current.value).toEqual({ state: 'ready', text: 'Use Google calendars synced to this phone' }));
  expect(permission).not.toHaveBeenCalled();
  await act(async () => { result.current.onPress?.(); });
  await waitFor(() => expect(result.current.value).toEqual({ state: 'ready', text: 'Connected through Android sync · tap to disconnect' }));
  expect(permission).toHaveBeenCalledWith(PermissionsAndroid.PERMISSIONS.READ_CALENDAR);
  await act(async () => { result.current.onPress?.(); });
  await waitFor(() => expect(result.current.value).toEqual({ state: 'ready', text: 'Use Google calendars synced to this phone' }));
  expect(settings.mock.calls).toEqual([[owner, 'fixture-token', null], [owner, 'fixture-token', true], [owner, 'fixture-token', false]]);
  expect(port.interventionRelease).toHaveBeenCalledTimes(3);
});

androidIt('keeps the connection off when Calendar permission is declined', async () => {
  const { settings } = fixture();
  jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);
  const { result } = await renderHook(useAndroidGoogleCalendar);
  await waitFor(() => expect(result.current.onPress).toBeDefined());
  await act(async () => { result.current.onPress?.(); });
  await waitFor(() => expect(result.current.value).toEqual({ state: 'ready', text: 'Calendar permission needed · tap to review' }));
  expect(settings.mock.calls).toEqual([[owner, 'fixture-token', null]]);
});
