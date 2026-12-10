import React, { useEffect, useState } from 'react';
import { AppState, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AdsStateSummary, getGoogleMobileAdsModule } from '../services/ads';
import { ThemeColors } from '../theme';

interface AdFooterProps {
  adsState: AdsStateSummary;
  hidden: boolean;
  colors: ThemeColors;
}

export function AdFooter({ adsState, hidden, colors }: AdFooterProps) {
  const { width } = useWindowDimensions();
  const [adFailed, setAdFailed] = useState(false);

  // Restrained retry only when app returns to foreground after an earlier load failure.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        setAdFailed(false);
      }
    });
    return () => sub.remove();
  }, []);

  const adsModule = getGoogleMobileAdsModule();

  if (
    hidden ||
    !adsModule ||
    !adsState.initialized ||
    !adsState.canRequestAds ||
    !adsState.bannerUnitId ||
    adFailed
  ) {
    return null;
  }

  const { BannerAd, BannerAdSize } = adsModule;

  return (
    <View
      style={[
        styles.container,
        {
          borderTopColor: colors.border,
          backgroundColor: colors.background,
        },
      ]}
      testID="ad-footer-container"
    >
      <BannerAd
        unitId={adsState.bannerUnitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        width={Math.max(320, Math.floor(width))}
        requestOptions={{
          requestNonPersonalizedAdsOnly: true,
        }}
        onAdLoaded={() => {
          if (adFailed) setAdFailed(false);
        }}
        onAdFailedToLoad={() => {
          setAdFailed(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 4,
  },
});
