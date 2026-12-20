import { Alert } from 'react-native';

export function approveAndroidSource(source: 'sync' | 'calendar' | 'tasks'): Promise<boolean> {
  const data = {
    sync: 'event titles and times from visible Google calendars synced to this phone',
    calendar: 'event titles and times directly from your Google Calendar',
    tasks: 'unfinished task titles, due dates and status from Google Tasks',
  }[source];
  return new Promise(resolve => {
    Alert.alert(
      source === 'tasks' ? 'Use Google Tasks?' : 'Use Google Calendar?',
      `Hoosh reads ${data}, including in the background, for nudges and quest suggestions. Titles can appear in on-screen pauses and notifications. If you save a quest, its details sync to your Hoosh account. Access is optional and read-only. Disconnect in Hoosh Settings at any time.`,
      [
        { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Agree and continue', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
