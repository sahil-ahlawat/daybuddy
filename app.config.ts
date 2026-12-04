import type { ConfigContext, ExpoConfig } from 'expo/config';

const GOOGLE_TEST_ANDROID_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
const GOOGLE_TEST_IOS_APP_ID = 'ca-app-pub-3940256099942544~1458002511';

export default ({ config }: ConfigContext): ExpoConfig => {
  const isProduction =
    process.env.EAS_BUILD_PROFILE === 'production' ||
    process.env.EXPO_PUBLIC_APP_ENV === 'production';

  const androidAppId =
    process.env.EXPO_PUBLIC_ADMOB_ANDROID_APP_ID ||
    (isProduction ? '' : GOOGLE_TEST_ANDROID_APP_ID);
  const iosAppId =
    process.env.EXPO_PUBLIC_ADMOB_IOS_APP_ID ||
    (isProduction ? '' : GOOGLE_TEST_IOS_APP_ID);

  if (isProduction) {
    const missing: string[] = [];
    if (!androidAppId || androidAppId === GOOGLE_TEST_ANDROID_APP_ID) {
      missing.push('EXPO_PUBLIC_ADMOB_ANDROID_APP_ID');
    }
    if (!iosAppId || iosAppId === GOOGLE_TEST_IOS_APP_ID) {
      missing.push('EXPO_PUBLIC_ADMOB_IOS_APP_ID');
    }
    if (!process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID) {
      missing.push('EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID');
    }
    if (!process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER_ID) {
      missing.push('EXPO_PUBLIC_ADMOB_IOS_BANNER_ID');
    }
    const privacyUrl =
      process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL ||
      'https://varjiis.com/privacy-policy-dailybuddy/';
    if (!privacyUrl.startsWith('https://')) {
      missing.push('EXPO_PUBLIC_PRIVACY_POLICY_URL');
    }
    if (missing.length > 0) {
      throw new Error(
        `Production build blocked: missing required public release config (${missing.join(', ')}).`,
      );
    }
  }

  const projectId = process.env.EXPO_PUBLIC_EXPO_PROJECT_ID;
  const iosBundleId =
    process.env.EXPO_PUBLIC_IOS_BUNDLE_ID || 'com.varjiis.dailybuddy';
  const androidPackage =
    process.env.EXPO_PUBLIC_ANDROID_PACKAGE || 'com.varjiis.dailybuddy';

  return {
    ...config,
    name: 'DailyBuddy',
    slug: 'dailybuddy',
    scheme: 'dailybuddy',
    version: '1.0.0',
    orientation: 'portrait',
    userInterfaceStyle: 'automatic',
    icon: './assets/brand/icon.png',
    ios: {
      supportsTablet: false,
      bundleIdentifier: iosBundleId,
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      package: androidPackage,
      predictiveBackGestureEnabled: false,
      adaptiveIcon: {
        foregroundImage: './assets/brand/adaptive-foreground.png',
        backgroundImage: './assets/brand/adaptive-background.png',
        backgroundColor: '#14130F',
        monochromeImage: './assets/brand/adaptive-monochrome.png',
      },
    },
    plugins: [
      'expo-font',
      [
        'expo-splash-screen',
        {
          image: './assets/brand/splash-light.png',
          imageWidth: 180,
          backgroundColor: '#FAF7F0',
          dark: {
            image: './assets/brand/splash-dark.png',
            backgroundColor: '#10100E',
          },
        },
      ],
      [
        'expo-notifications',
        {
          icon: './assets/brand/notification-icon.png',
          color: '#D4A64D',
        },
      ],
      [
        'react-native-google-mobile-ads',
        {
          androidAppId,
          iosAppId,
          delayAppMeasurementInit: true,
          optimizeInitialization: true,
          optimizeAdLoading: true,
        },
      ],
    ],
    ...(projectId
      ? {
          extra: {
            eas: {
              projectId,
            },
          },
        }
      : {}),
  };
};
