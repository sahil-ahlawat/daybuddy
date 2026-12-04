import { Linking } from 'react-native';

export function getPrivacyPolicyUrl(): string | null {
  const url = process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL?.trim();
  if (!url || !url.startsWith('https://')) {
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
