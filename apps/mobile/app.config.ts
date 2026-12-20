import type { ExpoConfig } from 'expo/config';

const playPackage = process.env.HOOSH_PLAY_PACKAGE;
const config: ExpoConfig = {
  name: 'Hoosh',
  slug: 'disconnect',
  icon: './assets/branding/app-icon.png',
  version: playPackage ? process.env.HOOSH_PLAY_VERSION_NAME! : '0.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  ...(playPackage ? {} : { scheme: 'disconnect-dev' }),
  web: { output: 'static' },
  ios: { usesAppleSignIn: true },
  plugins: ['expo-router', 'expo-image', 'expo-apple-authentication', ['expo-secure-store', { configureAndroidBackup: true }], ['expo-splash-screen', { backgroundColor: '#FFF1DD' }]],
  experiments: { typedRoutes: true },
  android: {
    package: playPackage ?? 'com.hoosh.disconnect.dev',
    adaptiveIcon: { foregroundImage: './assets/branding/app-icon.png', backgroundColor: '#292929' },
    blockedPermissions: [
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
  },
  // Production bundle/package IDs, App Groups, and entitlements belong to the
  // existing native app. Add them only after inspecting that source and signing.
};

export default config;
