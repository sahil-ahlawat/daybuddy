import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AdFooter } from './src/components/AdFooter';
import { PinLockScreen } from './src/components/PinLockScreen';
import { QuoteCard } from './src/components/QuoteCard';
import { SettingsSheet } from './src/components/SettingsSheet';
import { SplashOverlay } from './src/components/SplashOverlay';
import { StatsView } from './src/components/StatsView';
import { TaskRow } from './src/components/TaskRow';
import { TaskDraftInput, TaskSheet } from './src/components/TaskSheet';
import { formatHeaderDate, getGreeting } from './src/domain/calendar';
import { Task, TodayTaskItem } from './src/domain/types';
import { PlannerNavigationEvent, usePlanner } from './src/hooks/usePlanner';
import {
  AdsStateSummary,
  initializeAdsWithConsent,
  openAdPrivacyOptions,
} from './src/services/ads';
import { RADII, resolveTheme, SPACING } from './src/theme';

void SplashScreen.preventAutoHideAsync().catch(() => {});

function DayBuddyHome() {
  const systemScheme = useColorScheme();
  const { width: windowWidth } = useWindowDimensions();

  const [activeView, setActiveView] = useState<'home' | 'stats'>('home');
  const [taskSheetVisible, setTaskSheetVisible] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [draftTaskInput, setDraftTaskInput] = useState<TaskDraftInput | null>(null);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const scrollViewRef = useRef<ScrollView | null>(null);
  const taskListYRef = useRef(0);
  const taskYPositionsRef = useRef<Record<string, number>>({});

  const handleNavigationEvent = useCallback((event: PlannerNavigationEvent) => {
    setSettingsVisible(false);

    if (event.kind === 'stats') {
      setTaskSheetVisible(false);
      setActiveView('stats');
      return;
    }

    setActiveView('home');

    if (event.kind === 'open_add_task') {
      setEditingTask(null);
      setDraftTaskInput(event.draft);
      setTaskSheetVisible(true);
      return;
    }

    setTaskSheetVisible(false);

    if (event.kind === 'morning') {
      setTimeout(() => {
        scrollViewRef.current?.scrollTo({ y: 0, animated: true });
      }, 80);
      return;
    }

    if (event.kind === 'task') {
      const targetId = event.taskId;
      setTimeout(() => {
        const rowY = taskYPositionsRef.current[targetId];
        if (typeof rowY === 'number') {
          const targetY = Math.max(0, taskListYRef.current + rowY - 24);
          scrollViewRef.current?.scrollTo({ y: targetY, animated: true });
        }
      }, 100);
    }
  }, []);

  const planner = usePlanner(handleNavigationEvent);
  const { isDark, colors } = resolveTheme(planner.state.settings.theme, systemScheme);

  const [adsState, setAdsState] = useState<AdsStateSummary>({
    initialized: false,
    canRequestAds: false,
    privacyOptionsRequired: false,
    bannerUnitId: null,
  });

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  useEffect(() => {
    if (
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator
    ) {
      const rawBase = process.env.EXPO_PUBLIC_BASE_URL ?? '';
      const basePrefix = rawBase ? `/${rawBase.replace(/^\/+|\/+$/g, '')}` : '';
      const swUrl = `${basePrefix}/sw.js`;
      const scope = basePrefix ? `${basePrefix}/` : '/';
      navigator.serviceWorker.register(swUrl, { scope }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (planner.hydrated) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [planner.hydrated]);

  // Android hardware back returns from Stats to Today view
  useEffect(() => {
    if (activeView !== 'stats') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setActiveView('home');
      return true;
    });
    return () => sub.remove();
  }, [activeView]);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () =>
      setKeyboardVisible(true),
    );
    const hideSub = Keyboard.addListener('keyboardDidHide', () =>
      setKeyboardVisible(false),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (!planner.hydrated) return;
    let active = true;
    const loadAds = () => {
      void initializeAdsWithConsent().then((summary) => {
        if (active) {
          setAdsState(summary);
        }
      });
    };
    loadAds();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        loadAds();
      }
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [planner.hydrated]);

  const handleOpenPrivacyOptions = async () => {
    const result = await openAdPrivacyOptions();
    setAdsState((prev) => ({
      ...prev,
      canRequestAds: result.canRequestAds,
      privacyOptionsRequired: result.privacyOptionsRequired,
    }));
  };

  const openCreateTask = () => {
    setEditingTask(null);
    setDraftTaskInput(null);
    setTaskSheetVisible(true);
  };

  const openEditTask = (item: TodayTaskItem | Task) => {
    const task = 'task' in item ? item.task : item;
    setEditingTask(task);
    setDraftTaskInput(null);
    setTaskSheetVisible(true);
  };

  const handleNoticeAction = async () => {
    if (!planner.notice) return;
    if (planner.notice.actionType === 'request_permission') {
      await planner.enableNotifications();
    } else if (planner.notice.actionType === 'open_settings') {
      await planner.openSystemSettings();
    } else if (planner.notice.actionType === 'retry_reconcile') {
      await planner.retryNotificationReconcile();
    }
  };

  const horizontalPadding = windowWidth < 360 ? SPACING.lg : SPACING.xl;
  const greeting = getGreeting(planner.now.getHours());
  const dateLabel = formatHeaderDate(planner.now);

  if (!planner.hydrated) {
    return (
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: colors.background }]}
      >
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <SplashOverlay hydrated={false} colors={colors} />
      </SafeAreaView>
    );
  }

  if (planner.corruptError) {
    return (
      <SafeAreaView
        style={[styles.safeArea, { backgroundColor: colors.background }]}
      >
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.corruptContainer}>
          <View
            style={[
              styles.corruptCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="warning-outline" size={32} color={colors.error} />
            <Text style={[styles.corruptTitle, { color: colors.text }]}>
              Could not load your tasks
            </Text>
            <Text style={[styles.corruptBody, { color: colors.secondary }]}>
              {planner.corruptError.message}{' '}
              {planner.corruptError.backupSaved
                ? 'A local backup of the unreadable data was kept.'
                : ''}
            </Text>
            <View style={styles.corruptActions}>
              <Pressable
                onPress={() => void planner.retryHydrate()}
                style={[
                  styles.secondaryPill,
                  {
                    backgroundColor: colors.surfaceRaised,
                    borderColor: colors.border,
                  },
                ]}
                accessibilityRole="button"
                testID="corrupt-retry-button"
              >
                <Text style={[styles.secondaryPillText, { color: colors.text }]}>
                  Retry
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void planner.resetCorruptData()}
                style={[
                  styles.secondaryPill,
                  {
                    backgroundColor: colors.surfaceRaised,
                    borderColor: colors.error,
                  },
                ]}
                accessibilityRole="button"
                testID="corrupt-reset-button"
              >
                <Text style={[styles.secondaryPillText, { color: colors.error }]}>
                  Reset data
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={['top', 'left', 'right', 'bottom']}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {activeView === 'stats' ? (
        <StatsView
          tasks={planner.state.tasks}
          completions={planner.state.completions}
          now={planner.now}
          todayKey={planner.todayKey}
          colors={colors}
          onBack={() => setActiveView('home')}
        />
      ) : (
        <ScrollView
          ref={scrollViewRef}
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingHorizontal: horizontalPadding },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.contentColumn}>
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.headerTextWrap}>
                <Text
                  style={[styles.greeting, { color: colors.text }]}
                  accessibilityRole="header"
                  testID="home-greeting"
                >
                  {greeting}
                </Text>
                <Text
                  style={[styles.dateText, { color: colors.secondary }]}
                  testID="home-date"
                >
                  {dateLabel}
                </Text>
              </View>

              <View style={styles.headerActions}>
                <Pressable
                  onPress={() => setActiveView('stats')}
                  style={[
                    styles.settingsButton,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Productivity stats"
                  testID="open-stats-button"
                >
                  <Ionicons name="bar-chart-outline" size={21} color={colors.gold} />
                </Pressable>

                <Pressable
                  onPress={() => setSettingsVisible(true)}
                  style={[
                    styles.settingsButton,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Settings"
                  testID="open-settings-button"
                >
                  <Ionicons name="settings-outline" size={22} color={colors.text} />
                </Pressable>
              </View>
            </View>

          {/* Non-blocking first-launch notification rationale */}
          {planner.showPermissionRationale ? (
            <View
              style={[
                styles.rationaleBanner,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.gold,
                },
              ]}
              testID="permission-rationale-banner"
            >
              <View style={styles.rationaleTextRow}>
                <Ionicons
                  name="notifications-outline"
                  size={20}
                  color={colors.gold}
                />
                <Text style={[styles.rationaleText, { color: colors.text }]}>
                  Allow reminders for your tasks and morning plan
                </Text>
              </View>
              <View style={styles.rationaleActions}>
                <Pressable
                  onPress={() => void planner.dismissPermissionRationale()}
                  style={[
                    styles.rationaleBtn,
                    {
                      backgroundColor: colors.surfaceRaised,
                      borderColor: colors.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Not now"
                  testID="rationale-not-now"
                >
                  <Text style={[styles.rationaleBtnText, { color: colors.secondary }]}>
                    Not now
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => void planner.enableNotifications()}
                  style={[
                    styles.rationaleBtn,
                    {
                      backgroundColor: colors.selectedBg,
                      borderColor: colors.gold,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Enable reminders"
                  testID="rationale-enable"
                >
                  <Text style={[styles.rationaleBtnText, { color: colors.text }]}>
                    Enable
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* Actionable notice banner (confirmations, scheduling errors, budget warnings) */}
          {planner.notice ? (
            <View
              style={[
                styles.noticeBanner,
                {
                  backgroundColor: colors.surfaceRaised,
                  borderColor:
                    planner.notice.kind === 'error'
                      ? colors.error
                      : planner.notice.kind === 'warning'
                        ? colors.gold
                        : colors.border,
                },
              ]}
              testID="home-notice-banner"
            >
              <Text style={[styles.noticeText, { color: colors.text }]}>
                {planner.notice.message}
              </Text>
              <View style={styles.noticeActions}>
                {planner.notice.actionLabel ? (
                  <Pressable
                    onPress={() => void handleNoticeAction()}
                    style={styles.noticeActionBtn}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.noticeActionText, { color: colors.gold }]}>
                      {planner.notice.actionLabel}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={planner.dismissNotice}
                  style={styles.noticeDismissBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss message"
                >
                  <Ionicons name="close" size={18} color={colors.muted} />
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* Daily Inspiration Quote Card */}
          <QuoteCard
            quote={planner.activeQuote}
            isDark={isDark}
            colors={colors}
            highlighted={planner.highlightedMorningQuote}
          />

          {/* Today's Plan Section Header */}
          <View style={styles.planHeader}>
            <Text style={[styles.planTitle, { color: colors.text }]}>
              Today&apos;s plan
            </Text>
            <View
              style={[
                styles.countPill,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
              testID="today-count-pill"
            >
              <Text style={[styles.countText, { color: colors.secondary }]}>
                {planner.completedCount} of {planner.totalCount} done
              </Text>
            </View>
          </View>

          {/* Task List or Empty State */}
          {planner.todayItems.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
              testID="empty-plan-card"
            >
              <View
                style={[
                  styles.emptyIconCircle,
                  {
                    backgroundColor: colors.selectedBg,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Ionicons
                  name="calendar-outline"
                  size={26}
                  color={colors.gold}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                Your day is wide open.
              </Text>
              <Text style={[styles.emptySubtitle, { color: colors.secondary }]}>
                Tap below to plan your first task and make today feel lighter.
              </Text>
            </View>
          ) : (
            <View
              style={styles.taskList}
              testID="today-task-list"
              onLayout={(e) => {
                taskListYRef.current = e.nativeEvent.layout.y;
              }}
            >
              {planner.todayItems.map((item) => (
                <View
                  key={item.occurrenceId}
                  onLayout={(e) => {
                    taskYPositionsRef.current[item.task.id] = e.nativeEvent.layout.y;
                  }}
                >
                  <TaskRow
                    item={item}
                    colors={colors}
                    highlighted={planner.highlightedTaskId === item.task.id}
                    hasOverflowWarning={planner.overflowTaskIds.has(item.task.id)}
                    onToggleComplete={(id) => void planner.toggleCompletion(id)}
                    onPressEdit={openEditTask}
                  />
                </View>
              ))}
            </View>
          )}

          {/* Primary Add Task CTA */}
          <Pressable
            onPress={openCreateTask}
            style={styles.addButtonWrapper}
            accessibilityRole="button"
            accessibilityLabel="Add a task"
            testID="add-task-button"
          >
            <LinearGradient
              colors={[colors.buttonGradient[0], colors.buttonGradient[1]]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.addButtonGradient}
            >
              <Ionicons name="add" size={20} color={colors.buttonText} />
              <Text style={[styles.addButtonText, { color: colors.buttonText }]}>
                Add a task
              </Text>
            </LinearGradient>
          </Pressable>
        </View>
      </ScrollView>
      )}

      <AdFooter
        adsState={adsState}
        hidden={
          taskSheetVisible ||
          settingsVisible ||
          keyboardVisible ||
          planner.isLocked ||
          activeView !== 'home'
        }
        colors={colors}
      />

      <TaskSheet
        visible={taskSheetVisible}
        mode={editingTask ? 'edit' : 'create'}
        initialTask={editingTask}
        draftInput={draftTaskInput}
        now={planner.now}
        isDark={isDark}
        colors={colors}
        onClose={() => {
          setTaskSheetVisible(false);
          setEditingTask(null);
          setDraftTaskInput(null);
        }}
        onSave={async (input) => {
          if (editingTask) {
            return planner.updateTask(editingTask.id, input);
          }
          return planner.createTask(input);
        }}
        onDelete={async (taskId) => {
          await planner.deleteTask(taskId);
        }}
      />

      <SettingsSheet
        visible={settingsVisible}
        settings={planner.state.settings}
        screenLockEnabled={planner.screenLockEnabled}
        permissionStatus={planner.permissionStatus}
        pendingNotificationCount={planner.pendingNotificationCount}
        recurringTasks={planner.allRecurringTasks}
        overflowTaskIds={planner.overflowTaskIds}
        nearBudgetWarning={planner.nearBudgetWarning}
        privacyOptionsRequired={adsState.privacyOptionsRequired}
        isDark={isDark}
        colors={colors}
        onClose={() => setSettingsVisible(false)}
        onSelectTheme={planner.setTheme}
        onToggleMorning={planner.setMorningEnabled}
        onChangeWakeTime={planner.setWakeTime}
        onEnableNotifications={planner.enableNotifications}
        onOpenSystemSettings={planner.openSystemSettings}
        onOpenExactAlarmSettings={planner.openExactAlarmSettings}
        onVerifyCurrentPin={planner.verifyPin}
        onEnablePinLock={planner.enablePinLock}
        onDisablePinLock={planner.disablePinLock}
        onRunVoiceCommand={planner.runVoiceCommand}
        onOpenPrivacyOptions={handleOpenPrivacyOptions}
        onEditRecurringTask={(task) => {
          setSettingsVisible(false);
          openEditTask(task);
        }}
        onResetAllData={planner.resetAllData}
      />

      {planner.isLocked ? (
        <PinLockScreen colors={colors} onVerifyPin={planner.unlockWithPin} />
      ) : null}

      <SplashOverlay hydrated={planner.hydrated} colors={colors} />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <DayBuddyHome />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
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
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  headerTextWrap: {
    flex: 1,
    gap: 6,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  greeting: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  dateText: {
    fontSize: 15,
    lineHeight: 20,
  },
  settingsButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rationaleBanner: {
    marginTop: SPACING.lg,
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  rationaleTextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  rationaleText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  rationaleActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: SPACING.sm,
  },
  rationaleBtn: {
    minHeight: 40,
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rationaleBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
  noticeBanner: {
    marginTop: SPACING.md,
    borderRadius: RADII.field,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  noticeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  noticeActionBtn: {
    minHeight: 36,
    paddingHorizontal: SPACING.sm,
    justifyContent: 'center',
  },
  noticeActionText: {
    fontSize: 13,
    fontWeight: '700',
  },
  noticeDismissBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planHeader: {
    marginTop: SPACING.xxl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  planTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
  },
  countPill: {
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
  },
  countText: {
    fontSize: 13,
    fontWeight: '500',
  },
  emptyCard: {
    marginTop: SPACING.lg,
    borderRadius: RADII.card,
    borderWidth: 1,
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.xxl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xs,
  },
  emptyTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 320,
  },
  taskList: {
    marginTop: SPACING.lg,
    gap: SPACING.md,
  },
  addButtonWrapper: {
    marginTop: SPACING.xl,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  addButtonGradient: {
    minHeight: 56,
    borderRadius: RADII.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.xl,
  },
  addButtonText: {
    fontSize: 17,
    fontWeight: '700',
  },
  corruptContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  corruptCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.md,
  },
  corruptTitle: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
  },
  corruptBody: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  corruptActions: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: SPACING.sm,
  },
  secondaryPill: {
    minHeight: 46,
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryPillText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
