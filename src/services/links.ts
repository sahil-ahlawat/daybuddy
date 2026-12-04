import { Linking } from 'react-native';

export const DEFAULT_PRIVACY_POLICY_URL =
  'https://varjiis.com/privacy-policy-dailybuddy/';

export function getPrivacyPolicyUrl(): string | null {
  const raw = process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL?.trim();
  const url = raw || DEFAULT_PRIVACY_POLICY_URL;
  if (!url.startsWith('https://')) {
    return null;
  }
  return url;
}

export function getSupportUrl(): string | null {
  const url = process.env.EXPO_PUBLIC_SUPPORT_URL?.trim();
  if (!url || (!url.startsWith('https://') && !url.startsWith('mailto:'))) {
    return null;
  }
  return url;
}

export async function openExternalUrl(url: string): Promise<boolean> {
  try {
    const supported = await Linking.canOpenURL(url);
    if (!supported) {
      return false;
    }
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
