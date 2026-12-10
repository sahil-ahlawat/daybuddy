import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type * as GoogleMobileAdsTypes from 'react-native-google-mobile-ads';

type GoogleMobileAdsModule = typeof GoogleMobileAdsTypes;

export interface AdsStateSummary {
  initialized: boolean;
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
  bannerUnitId: string | null;
}

const APP_ENV = process.env.EXPO_PUBLIC_APP_ENV ?? (__DEV__ ? 'development' : 'preview');

export function isExpoGo(): boolean {
  return Constants.appOwnership === 'expo';
}

export function getGoogleMobileAdsModule(): GoogleMobileAdsModule | null {
  if (isExpoGo()) {
    return null;
  }
  try {
    // Lazy-require so Expo Go (which lacks the native AdMob binary) never evaluates the module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-google-mobile-ads') as GoogleMobileAdsModule;
  } catch {
    return null;
  }
}

export function resolveBannerAdUnitId(): string | null {
  const ads = getGoogleMobileAdsModule();
  if (!ads) {
    return null;
  }
  if (__DEV__ || APP_ENV !== 'production') {
    return ads.TestIds.BANNER;
  }
  const prodId = Platform.select({
    android: process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID,
    ios: process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER_ID,
    default: undefined,
  });
  if (!prodId || !prodId.includes('/')) {
    return null;
  }
  return prodId;
}

let sdkInitialized = false;
let initInFlight: Promise<AdsStateSummary> | null = null;

export async function initializeAdsWithConsent(options?: {
  debugGeography?: GoogleMobileAdsTypes.AdsConsentDebugGeography;
  testDeviceIdentifiers?: string[];
}): Promise<AdsStateSummary> {
  if (initInFlight) return initInFlight;

  initInFlight = (async () => {
    const ads = getGoogleMobileAdsModule();
    const bannerUnitId = resolveBannerAdUnitId();
    if (!ads || !bannerUnitId) {
      return {
        initialized: false,
        canRequestAds: false,
        privacyOptionsRequired: false,
        bannerUnitId: null,
      };
    }

    try {
      const {
        default: MobileAds,
        AdsConsent,
        AdsConsentPrivacyOptionsRequirementStatus,
        MaxAdContentRating,
      } = ads;

      const consentOptions =
        __DEV__ && options?.debugGeography !== undefined
          ? {
              debugGeography: options.debugGeography,
              testDeviceIdentifiers: options.testDeviceIdentifiers,
            }
          : {};

      const consentInfo = await AdsConsent.gatherConsent(consentOptions);
      const privacyOptionsRequired =
        consentInfo.privacyOptionsRequirementStatus ===
        AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;

      if (!consentInfo.canRequestAds) {
        return {
          initialized: sdkInitialized,
          canRequestAds: false,
          privacyOptionsRequired,
          bannerUnitId,
        };
      }

      if (!sdkInitialized) {
        await MobileAds().setRequestConfiguration({
          maxAdContentRating: MaxAdContentRating.G,
          publisherPrivacyPersonalizationState: 'disabled',
        });
        await MobileAds().initialize();
        sdkInitialized = true;
      }

      return {
        initialized: true,
        canRequestAds: true,
        privacyOptionsRequired,
        bannerUnitId,
      };
    } catch {
      return {
        initialized: sdkInitialized,
        canRequestAds: false,
        privacyOptionsRequired: false,
        bannerUnitId,
      };
    } finally {
      initInFlight = null;
    }
  })();

  return initInFlight;
}

export async function openAdPrivacyOptions(): Promise<{
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
}> {
  const ads = getGoogleMobileAdsModule();
  if (!ads) {
    return {
      canRequestAds: false,
      privacyOptionsRequired: false,
    };
  }
  try {
    const {
      default: MobileAds,
      AdsConsent,
      AdsConsentPrivacyOptionsRequirementStatus,
      MaxAdContentRating,
    } = ads;
    const info = await AdsConsent.showPrivacyOptionsForm();
    const privacyOptionsRequired =
      info.privacyOptionsRequirementStatus ===
      AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
    if (info.canRequestAds && !sdkInitialized) {
      await MobileAds().setRequestConfiguration({
        maxAdContentRating: MaxAdContentRating.G,
        publisherPrivacyPersonalizationState: 'disabled',
      });
      await MobileAds().initialize();
      sdkInitialized = true;
    }
    return {
      canRequestAds: info.canRequestAds,
      privacyOptionsRequired,
    };
  } catch {
    return {
      canRequestAds: false,
      privacyOptionsRequired: true,
    };
  }
}

export function resetAdsForTests(): void {
  sdkInitialized = false;
  initInFlight = null;
}
