import Constants from 'expo-constants';
import MobileAds, {
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  MaxAdContentRating,
  TestIds,
} from 'react-native-google-mobile-ads';
import {
  getGoogleMobileAdsModule,
  initializeAdsWithConsent,
  openAdPrivacyOptions,
  resetAdsForTests,
  resolveBannerAdUnitId,
} from '../src/services/ads';
import { getPrivacyPolicyUrl } from '../src/services/links';

describe('AdMob consent, NPA configuration & fail-closed gating (T20, T21)', () => {
  beforeEach(() => {
    resetAdsForTests();
  });

  test('uses TestIds.BANNER in non-production environments', () => {
    expect(resolveBannerAdUnitId()).toBe(TestIds.BANNER);
  });

  test('does not initialize SDK when consent denies ad requests', async () => {
    (AdsConsent.gatherConsent as jest.Mock).mockResolvedValueOnce({
      canRequestAds: false,
      privacyOptionsRequirementStatus: AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
    });

    const summary = await initializeAdsWithConsent();
    expect(summary.canRequestAds).toBe(false);
    expect(summary.initialized).toBe(false);
    expect(summary.privacyOptionsRequired).toBe(true);
    expect(MobileAds().initialize).not.toHaveBeenCalled();
  });

  test('configures G rating and disabled personalization before initializing SDK when permitted', async () => {
    (AdsConsent.gatherConsent as jest.Mock).mockResolvedValueOnce({
      canRequestAds: true,
      privacyOptionsRequirementStatus: AdsConsentPrivacyOptionsRequirementStatus.NOT_REQUIRED,
    });

    const summary = await initializeAdsWithConsent();
    expect(summary.canRequestAds).toBe(true);
    expect(summary.initialized).toBe(true);
    expect(MobileAds().setRequestConfiguration).toHaveBeenCalledWith({
      maxAdContentRating: MaxAdContentRating.G,
      publisherPrivacyPersonalizationState: 'disabled',
    });
    expect(MobileAds().initialize).toHaveBeenCalledTimes(1);
  });

  test('fails closed gracefully if offline or UMP throws', async () => {
    (AdsConsent.gatherConsent as jest.Mock).mockRejectedValueOnce(new Error('Offline'));
    const summary = await initializeAdsWithConsent();
    expect(summary.canRequestAds).toBe(false);
    expect(summary.initialized).toBe(false);
  });

  test('opens privacy options form when requested', async () => {
    const res = await openAdPrivacyOptions();
    expect(AdsConsent.showPrivacyOptionsForm).toHaveBeenCalledTimes(1);
    expect(res.privacyOptionsRequired).toBe(true);
  });

  test('resolves verified HTTPS privacy policy URL', () => {
    expect(getPrivacyPolicyUrl()).toBe('https://varjiis.com/privacy-policy-dailybuddy/');
  });

  test('skips native AdMob module safely inside Expo Go', async () => {
    const mutableConstants = Constants as unknown as { appOwnership?: string | null };
    const previous = mutableConstants.appOwnership;
    mutableConstants.appOwnership = 'expo';
    try {
      expect(getGoogleMobileAdsModule()).toBeNull();
      expect(resolveBannerAdUnitId()).toBeNull();

      const summary = await initializeAdsWithConsent();
      expect(summary).toEqual({
        initialized: false,
        canRequestAds: false,
        privacyOptionsRequired: false,
        bannerUnitId: null,
      });
      expect(AdsConsent.gatherConsent).not.toHaveBeenCalled();

      const privacy = await openAdPrivacyOptions();
      expect(privacy).toEqual({
        canRequestAds: false,
        privacyOptionsRequired: false,
      });
    } finally {
      mutableConstants.appOwnership = previous;
    }
  });
});
