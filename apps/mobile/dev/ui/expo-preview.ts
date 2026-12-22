// Mirror Expo's public native-view alias without loading its Metro bootstrap in Vite.
export * from 'expo-modules-core';
export { requireNativeViewManager as requireNativeView } from 'expo-modules-core';
