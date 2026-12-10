import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  computeProductivityStats,
  GraphBucketPoint,
  StatsWindowDays,
} from '../domain/stats';
import { Completion, Task } from '../domain/types';
import { RADII, SPACING, ThemeColors } from '../theme';

interface StatsViewProps {
  tasks: Task[];
  completions: Completion[];
  now: Date;
  todayKey: string;
  colors: ThemeColors;
  onBack: () => void;
}

const WINDOW_OPTIONS: readonly { value: StatsWindowDays; label: string }[] = [
  { value: 7, label: '7D' },
  { value: 30, label: '30D' },
  { value: 90, label: '90D' },
];

export function StatsView({
  tasks,
  completions,
  now,
  todayKey,
  colors,
  onBack,
}: StatsViewProps) {
  const { width: windowWidth } = useWindowDimensions();
  const [windowDays, setWindowDays] = useState<StatsWindowDays>(7);
  const [selectedBucketKey, setSelectedBucketKey] = useState<string | null>(null);

  const summary = useMemo(
    () =>
      computeProductivityStats({
        tasks,
        completions,
        now,
        windowDays,
      }),
    [completions, now, tasks, windowDays],
  );

  const selectedBucket: GraphBucketPoint | null = useMemo(() => {
    if (summary.graphBuckets.length === 0) return null;
    if (selectedBucketKey) {
      const found = summary.graphBuckets.find((b) => b.key === selectedBucketKey);
      if (found) return found;
    }
    return summary.graphBuckets[summary.graphBuckets.length - 1];
  }, [selectedBucketKey, summary.graphBuckets]);

  const recentActiveDays = useMemo(
    () =>
      summary.dailyPoints
        .filter((d) => d.plannedCount > 0)
        .slice()
        .reverse()
        .slice(0, 14),
    [summary.dailyPoints],
  );

  const horizontalPadding = windowWidth < 360 ? SPACING.lg : SPACING.xl;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingHorizontal: horizontalPadding },
      ]}
      showsVerticalScrollIndicator={false}
      testID="stats-page"
    >
      <View style={styles.contentColumn}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            onPress={onBack}
            style={[
              styles.backButton,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Back to Today"
            testID="stats-back-button"
          >
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>

          <View style={styles.headerTextWrap}>
            <Text
              style={[styles.title, { color: colors.text }]}
              accessibilityRole="header"
            >
              Productivity Stats
            </Text>
            <Text style={[styles.subtitle, { color: colors.secondary }]}>
              Score & history from your daily set tasks
            </Text>
          </View>
        </View>

        {/* Window Selector */}
        <View style={styles.windowRow}>
          {WINDOW_OPTIONS.map((option) => {
            const active = windowDays === option.value;
            return (
              <Pressable
                key={option.value}
                onPress={() => {
                  setWindowDays(option.value);
                  setSelectedBucketKey(null);
                }}
                style={[
                  styles.windowChip,
                  {
                    backgroundColor: active ? colors.selectedBg : colors.surface,
                    borderColor: active ? colors.gold : colors.border,
                  },
                ]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Last ${option.value} days`}
                testID={`stats-window-${option.value}`}
              >
                <Text
                  style={[
                    styles.windowChipText,
                    {
                      color: active ? colors.text : colors.secondary,
                      fontWeight: active ? '700' : '500',
                    },
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Productivity Score Hero Card */}
        <LinearGradient
          colors={[colors.quoteStart, colors.quoteEnd]}
          start={{ x: 0.05, y: 0 }}
          end={{ x: 0.95, y: 1 }}
          style={[styles.scoreCard, { borderColor: colors.border }]}
          testID="productivity-score-card"
        >
          <View style={styles.scoreTopRow}>
            <View>
              <Text style={[styles.scoreEyebrow, { color: colors.secondary }]}>
                PRODUCTIVITY SCORE
              </Text>
              <View style={styles.scoreValueRow}>
                <Text
                  style={[styles.scoreNumber, { color: colors.text }]}
                  testID="productivity-score-value"
                >
                  {summary.productivityScore}
                </Text>
                <Text style={[styles.scoreMax, { color: colors.muted }]}>/100</Text>
              </View>
              <Text style={[styles.scoreStatus, { color: colors.gold }]}>
                {summary.scoreLabel}
              </Text>
            </View>

            <View style={styles.scoreRightCol}>
              {summary.deltaFromPrevPeriod !== null ? (
                <View
                  style={[
                    styles.deltaPill,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      summary.deltaFromPrevPeriod >= 0
                        ? 'trending-up-outline'
                        : 'trending-down-outline'
                    }
                    size={15}
                    color={
                      summary.deltaFromPrevPeriod >= 0 ? colors.doneBg : colors.error
                    }
                  />
                  <Text style={[styles.deltaText, { color: colors.text }]}>
                    {summary.deltaFromPrevPeriod >= 0 ? '+' : ''}
                    {summary.deltaFromPrevPeriod} vs prior {windowDays}d
                  </Text>
                </View>
              ) : null}

              <Text style={[styles.formulaNote, { color: colors.secondary }]}>
                Completion {summary.completionComponent}/70 · Consistency{' '}
                {summary.consistencyComponent}/30
              </Text>
            </View>
          </View>
        </LinearGradient>

        {/* Key Metrics Row */}
        <View style={styles.metricsRow}>
          <View
            style={[
              styles.metricCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="flame-outline" size={18} color={colors.gold} />
            <Text style={[styles.metricValue, { color: colors.text }]}>
              {summary.currentStreakDays}d
            </Text>
            <Text style={[styles.metricLabel, { color: colors.muted }]}>
              Current streak
            </Text>
          </View>

          <View
            style={[
              styles.metricCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="checkmark-done-outline" size={18} color={colors.doneBg} />
            <Text style={[styles.metricValue, { color: colors.text }]}>
              {summary.totalCompleted}/{summary.totalPlanned}
            </Text>
            <Text style={[styles.metricLabel, { color: colors.muted }]}>
              Tasks done
            </Text>
          </View>

          <View
            style={[
              styles.metricCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="analytics-outline" size={18} color={colors.gold} />
            <Text style={[styles.metricValue, { color: colors.text }]}>
              {summary.completionRatePercent}%
            </Text>
            <Text style={[styles.metricLabel, { color: colors.muted }]}>
              Completion rate
            </Text>
          </View>
        </View>

        {/* Productivity Graph Over Time */}
        <View
          style={[
            styles.chartCard,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
          testID="productivity-graph-card"
        >
          <View style={styles.chartHeader}>
            <Text style={[styles.chartTitle, { color: colors.text }]}>
              Progress over time
            </Text>
            {selectedBucket ? (
              <Text style={[styles.chartDetail, { color: colors.gold }]}>
                {selectedBucket.detailLabel}:{' '}
                {selectedBucket.plannedCount > 0
                  ? `${selectedBucket.completedCount}/${selectedBucket.plannedCount} (${selectedBucket.ratePercent}%)`
                  : 'No tasks set'}
              </Text>
            ) : null}
          </View>

          <View style={styles.chartPlotArea}>
            {/* Subtle horizontal reference lines */}
            <View style={styles.gridLines} pointerEvents="none">
              {[100, 50, 0].map((pct) => (
                <View key={pct} style={styles.gridRow}>
                  <Text style={[styles.gridLabel, { color: colors.muted }]}>{pct}%</Text>
                  <View
                    style={[styles.gridLine, { backgroundColor: colors.border }]}
                  />
                </View>
              ))}
            </View>

            <View style={styles.barsRow}>
              {summary.graphBuckets.map((bucket, idx) => {
                const selected = selectedBucket?.key === bucket.key;
                const heightPct =
                  bucket.ratePercent === null
                    ? 6
                    : Math.max(8, bucket.ratePercent);
                const barColor =
                  bucket.ratePercent === null
                    ? colors.border
                    : bucket.ratePercent >= 80
                      ? colors.gold
                      : bucket.ratePercent >= 50
                        ? colors.doneBg
                        : colors.secondary;
                const showAxisLabel =
                  windowDays === 7 || idx % 2 === 0 || idx === summary.graphBuckets.length - 1;

                return (
                  <Pressable
                    key={bucket.key}
                    onPress={() => setSelectedBucketKey(bucket.key)}
                    style={styles.barColumn}
                    accessibilityRole="button"
                    accessibilityLabel={`${bucket.detailLabel}: ${
                      bucket.plannedCount > 0
                        ? `${bucket.completedCount} of ${bucket.plannedCount} tasks completed, ${bucket.ratePercent} percent`
                        : 'No tasks scheduled'
                    }`}
                    testID={`stats-bar-${idx}`}
                  >
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            height: `${heightPct}%`,
                            backgroundColor: barColor,
                            opacity: bucket.ratePercent === null ? 0.35 : selected ? 1 : 0.78,
                            borderColor: selected ? colors.text : 'transparent',
                            borderWidth: selected ? 1 : 0,
                          },
                        ]}
                      />
                    </View>
                    <Text
                      style={[
                        styles.barLabel,
                        {
                          color: selected ? colors.text : colors.muted,
                          fontWeight: selected ? '700' : '400',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {showAxisLabel ? bucket.label : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* Daily Breakdown History */}
        <View style={styles.historySection}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>
            Daily history
          </Text>

          {recentActiveDays.length === 0 ? (
            <View
              style={[
                styles.emptyHistoryCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons name="bar-chart-outline" size={24} color={colors.gold} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                No historical tasks yet
              </Text>
              <Text style={[styles.emptyBody, { color: colors.secondary }]}>
                Add tasks to your daily plan and check them off to build your productivity
                score and daily trend graph.
              </Text>
            </View>
          ) : (
            <View style={styles.historyList}>
              {recentActiveDays.map((day) => {
                const rate = day.ratePercent ?? 0;
                const isToday = day.dateKey === todayKey;
                return (
                  <View
                    key={day.dateKey}
                    style={[
                      styles.historyRow,
                      {
                        backgroundColor: colors.surface,
                        borderColor: isToday ? colors.gold : colors.border,
                      },
                    ]}
                  >
                    <View style={styles.historyRowTop}>
                      <Text style={[styles.historyDate, { color: colors.text }]}>
                        {isToday ? `Today (${day.dateKey})` : day.dateKey}
                      </Text>
                      <Text style={[styles.historyCount, { color: colors.secondary }]}>
                        {day.completedCount}/{day.plannedCount} · {rate}%
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.progressTrack,
                        { backgroundColor: colors.surfaceRaised },
                      ]}
                    >
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${rate}%`,
                            backgroundColor: rate >= 80 ? colors.gold : colors.doneBg,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxl,
    alignItems: 'center',
  },
  contentColumn: {
    width: '100%',
    maxWidth: 560,
    gap: SPACING.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  backButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextWrap: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 19,
  },
  windowRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  windowChip: {
    minHeight: 40,
    minWidth: 68,
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  windowChipText: {
    fontSize: 14,
  },
  scoreCard: {
    borderRadius: RADII.quote,
    borderWidth: 1,
    padding: SPACING.xl,
  },
  scoreTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  scoreEyebrow: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  scoreValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 4,
  },
  scoreNumber: {
    fontSize: 44,
    lineHeight: 48,
    fontWeight: '700',
  },
  scoreMax: {
    fontSize: 18,
    fontWeight: '600',
    marginLeft: 4,
  },
  scoreStatus: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2,
  },
  scoreRightCol: {
    alignItems: 'flex-end',
    gap: SPACING.xs,
    flexShrink: 1,
  },
  deltaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 5,
  },
  deltaText: {
    fontSize: 12,
    fontWeight: '600',
  },
  formulaNote: {
    fontSize: 12,
    textAlign: 'right',
  },
  metricsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  metricCard: {
    flex: 1,
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 4,
  },
  metricValue: {
    fontSize: 20,
    fontWeight: '700',
    marginTop: 2,
  },
  metricLabel: {
    fontSize: 12,
  },
  chartCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  chartTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  chartDetail: {
    fontSize: 13,
    fontWeight: '600',
  },
  chartPlotArea: {
    height: 176,
    position: 'relative',
    justifyContent: 'flex-end',
  },
  gridLines: {
    position: 'absolute',
    top: 0,
    right: 0,
    left: 0,
    bottom: 24,
    justifyContent: 'space-between',
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  gridLabel: {
    width: 34,
    fontSize: 11,
    textAlign: 'right',
  },
  gridLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    opacity: 0.7,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingLeft: 40,
    height: 176,
    gap: 4,
  },
  barColumn: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  barTrack: {
    flex: 1,
    width: '100%',
    maxWidth: 26,
    justifyContent: 'flex-end',
    paddingBottom: 6,
  },
  barFill: {
    width: '100%',
    borderRadius: 6,
  },
  barLabel: {
    fontSize: 11,
    height: 18,
    textAlign: 'center',
  },
  historySection: {
    gap: SPACING.sm,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  emptyHistoryCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  historyList: {
    gap: SPACING.sm,
  },
  historyRow: {
    borderRadius: RADII.field,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  historyRowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  historyDate: {
    fontSize: 14,
    fontWeight: '600',
  },
  historyCount: {
    fontSize: 13,
    fontWeight: '500',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
});
