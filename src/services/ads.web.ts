import type * as GoogleMobileAdsTypes from 'react-native-google-mobile-ads';

export interface AdsStateSummary {
  initialized: boolean;
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
  bannerUnitId: string | null;
}

export function isExpoGo(): boolean {
  return false;
}

export function getGoogleMobileAdsModule(): typeof GoogleMobileAdsTypes | null {
  return null;
}

export function resolveBannerAdUnitId(): string | null {
  return null;
}

export async function initializeAdsWithConsent(_options?: {
  debugGeography?: unknown;
  testDeviceIdentifiers?: string[];
}): Promise<AdsStateSummary> {
  return {
    initialized: false,
    canRequestAds: false,
    privacyOptionsRequired: false,
    bannerUnitId: null,
  };
}

export async function openAdPrivacyOptions(): Promise<{
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
}> {
  return {
    canRequestAds: false,
    privacyOptionsRequired: false,
  };
}

export function resetAdsForTests(): void {
  // No-op on web.
}
