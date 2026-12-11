// @ts-check

const GOOGLE_TEST_ANDROID_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
const GOOGLE_TEST_IOS_APP_ID = 'ca-app-pub-3940256099942544~1458002511';

/**
 * @param {import('expo/config').ConfigContext} context
 * @returns {import('expo/config').ExpoConfig}
 */
module.exports = ({ config }) => {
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
    /** @type {string[]} */
    const missing = [];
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

  const projectId =
    process.env.EXPO_PUBLIC_EXPO_PROJECT_ID ||
    config.extra?.eas?.projectId ||
    'af3c6630-543f-479e-aa08-8080b549f300';
  const iosBundleId =
    process.env.EXPO_PUBLIC_IOS_BUNDLE_ID || 'com.varjiis.daybuddy';
  const androidPackage =
    process.env.EXPO_PUBLIC_ANDROID_PACKAGE || 'com.varjiis.daybuddy';
  const rawBaseUrl = process.env.EXPO_BASE_URL || process.env.EXPO_PUBLIC_BASE_URL || '';
  const baseUrl = rawBaseUrl ? `/${rawBaseUrl.replace(/^\/+|\/+$/g, '')}` : '';

  return {
    ...config,
    name: 'DayBuddy',
    // Keep existing Expo project slug matching extra.eas.projectId (user-facing name is DayBuddy).
    slug: 'dailybuddy',
    owner: 'devsahilahlawat',
    scheme: 'daybuddy',
    version: '1.0.0',
    orientation: 'portrait',
    userInterfaceStyle: 'automatic',
    icon: './assets/brand/icon.png',
    web: {
      bundler: 'metro',
      output: 'single',
      favicon: './assets/brand/icon.png',
    },
    ...(baseUrl
      ? {
          experiments: {
            baseUrl,
          },
        }
      : {}),
    ios: {
      supportsTablet: false,
      bundleIdentifier: iosBundleId,
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        NSSiriUsageDescription:
          'DayBuddy uses Siri to let you create task reminders hands-free.',
        NSUserActivityTypes: ['com.varjiis.daybuddy.addTask'],
      },
    },
    android: {
      package: androidPackage,
      predictiveBackGestureEnabled: false,
      permissions: [
        'android.permission.POST_NOTIFICATIONS',
        'android.permission.RECEIVE_BOOT_COMPLETED',
        'android.permission.SCHEDULE_EXACT_ALARM',
      ],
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
          imageWidth: 200,
          resizeMode: 'contain',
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
          defaultChannel: 'daybuddy-tasks',
        },
      ],
      './plugins/withVoiceAssistant',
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
