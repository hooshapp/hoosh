import AsyncStorage from '@react-native-async-storage/async-storage';

// A grant belongs to one account on this device. Bump the version if prompt fields change.
const key = (owner: string) => 'hoosh.openai.v1.' + owner;
export async function readAIChoice(owner: string) {
  const value = await AsyncStorage.getItem(key(owner));
  return !!value && Number.isFinite(Date.parse(value));
}
export function saveAIChoice(owner: string, allowed: boolean) {
  return allowed ? AsyncStorage.setItem(key(owner), new Date().toISOString()) : AsyncStorage.removeItem(key(owner));
}
