import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { formatQuoteAttribution } from '../domain/quotes';
import { QuoteEntry } from '../domain/types';
import { RADII, SPACING, ThemeColors } from '../theme';

const LOTUS_DARK = require('../../assets/brand/quote-lotus-dark.png');
const LOTUS_LIGHT = require('../../assets/brand/quote-lotus-light.png');

interface QuoteCardProps {
  quote: QuoteEntry;
  isDark: boolean;
  colors: ThemeColors;
  highlighted?: boolean;
}

export function QuoteCard({ quote, isDark, colors, highlighted = false }: QuoteCardProps) {
  const attribution = formatQuoteAttribution(quote);

  return (
    <LinearGradient
      colors={[colors.quoteStart, colors.quoteEnd]}
      start={{ x: 0.1, y: 0 }}
      end={{ x: 0.95, y: 1 }}
      style={[
        styles.card,
        {
          borderColor: highlighted ? colors.gold : colors.border,
          borderWidth: highlighted ? 1.5 : 1,
        },
      ]}
      testID="daily-quote-card"
      accessible
      accessibilityLabel={`Daily inspiration. A little plan. A better day. ${quote.text}. ${attribution}`}
    >
      <View pointerEvents="none" style={styles.lotusWrap}>
        <Image
          source={isDark ? LOTUS_DARK : LOTUS_LIGHT}
          style={styles.lotus}
          resizeMode="contain"
          accessible={false}
        />
      </View>

      <View
        style={[
          styles.iconCircle,
          {
            backgroundColor: colors.selectedBg,
            borderColor: colors.border,
          },
        ]}
      >
        <Ionicons name="sparkles-outline" size={20} color={colors.gold} />
      </View>

      <Text style={[styles.headline, { color: colors.text }]}>
        {'A little plan.\nA better day.'}
      </Text>

      <Text style={[styles.quoteText, { color: colors.text }]}>
        “{quote.text}”
      </Text>

      <Text style={[styles.attribution, { color: colors.secondary }]}>
        {attribution}
      </Text>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: SPACING.xxl,
    borderRadius: RADII.quote,
    borderWidth: 1,
    padding: SPACING.xl,
    minHeight: 184,
    overflow: 'hidden',
    position: 'relative',
  },
  lotusWrap: {
    position: 'absolute',
    right: -12,
    bottom: -10,
    width: 210,
    height: 150,
    opacity: 0.65,
  },
  lotus: {
    width: '100%',
    height: '100%',
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  headline: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: SPACING.md,
  },
  quoteText: {
    fontSize: 16,
    lineHeight: 23,
    fontStyle: 'italic',
    marginBottom: SPACING.sm,
  },
  attribution: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
  },
});
