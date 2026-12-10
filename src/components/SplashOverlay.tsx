import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { SPACING, ThemeColors } from '../theme';

const LOGO_MARK = require('../../assets/brand/logo.png');

interface SplashOverlayProps {
  hydrated: boolean;
  colors: ThemeColors;
}

const IS_TEST_ENV =
  typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);

export function SplashOverlay({ hydrated, colors }: SplashOverlayProps) {
  const [done, setDone] = useState(IS_TEST_ENV);
  const [opacity] = useState(() => new Animated.Value(1));
  const [scale] = useState(() => new Animated.Value(0.94));

  useEffect(() => {
    if (IS_TEST_ENV) return;
    Animated.spring(scale, {
      toValue: 1,
      friction: 7,
      tension: 50,
      useNativeDriver: true,
    }).start();
  }, [scale]);

  useEffect(() => {
    if (IS_TEST_ENV || !hydrated || done) return;
    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 360,
        useNativeDriver: true,
      }).start(() => {
        setDone(true);
      });
    }, 850);
    return () => clearTimeout(timer);
  }, [done, hydrated, opacity]);

  if (done) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.overlay, { opacity }]}
      testID="daybuddy-splash-overlay"
    >
      <LinearGradient
        colors={[colors.quoteStart, colors.background, colors.background]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.gradient}
      >
        <Animated.View style={[styles.centerBlock, { transform: [{ scale }] }]}>
          <View
            style={[
              styles.haloOuter,
              {
                borderColor: colors.border,
                backgroundColor: colors.surface,
              },
            ]}
          >
            <Image source={LOGO_MARK} style={styles.logo} resizeMode="contain" />
          </View>

          <Text style={[styles.appName, { color: colors.text }]}>DayBuddy</Text>
          <Text style={[styles.tagline, { color: colors.gold }]}>
            A little plan. A better day.
          </Text>
        </Animated.View>
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 60,
  },
  gradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
  },
  centerBlock: {
    alignItems: 'center',
  },
  haloOuter: {
    width: 112,
    height: 112,
    borderRadius: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xl,
  },
  logo: {
    width: 74,
    height: 74,
  },
  appName: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  tagline: {
    marginTop: SPACING.sm,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
});
