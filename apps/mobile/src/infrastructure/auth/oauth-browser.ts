import * as WebBrowser from 'expo-web-browser';
export async function openOAuthBrowser(
  url: string,
  redirectUrl: string,
  options?: WebBrowser.AuthSessionOpenOptions,
): Promise<string | null> {
  const result = await WebBrowser.openAuthSessionAsync(url, redirectUrl, options);
  return result.type === 'success' ? result.url : null;
}
