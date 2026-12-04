import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, {
  DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import Constants from 'expo-constants';
import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  formatDisplayTime,
  formatTimeHHMM,
  parseTimeHHMM,
} from '../domain/calendar';
import { formatRepeatLabel } from '../domain/recurrence';
import { Settings, Task, ThemePreference } from '../domain/types';
import { getPrivacyPolicyUrl, getSupportUrl, openExternalUrl } from '../services/links';
import {
  PermissionStatusKind,
  scheduleDevTestNotification,
} from '../services/notifications';
import { RADII, SPACING, ThemeColors } from '../theme';

interface SettingsSheetProps {
  visible: boolean;
  settings: Settings;
  permissionStatus: PermissionStatusKind;
  recurringTasks: Task[];
  overflowTaskIds: Set<string>;
  nearBudgetWarning: boolean;
  privacyOptionsRequired: boolean;
  isDark: boolean;
  colors: ThemeColors;
  onClose: () => void;
  onSelectTheme: (theme: ThemePreference) => Promise<void>;
  onToggleMorning: (enabled: boolean) => Promise<void>;
  onChangeWakeTime: (hhmm: string) => Promise<void>;
  onEnableNotifications: () => Promise<PermissionStatusKind>;
  onOpenSystemSettings: () => Promise<void>;
  onOpenPrivacyOptions: () => Promise<void>;
  onEditRecurringTask: (task: Task) => void;
  onResetAllData: () => Promise<void>;
}

const THEME_OPTIONS: readonly {
  value: ThemePreference;
  label: string;
  icon: 'sunny-outline' | 'moon-outline' | 'phone-portrait-outline';
}[] = [
  { value: 'light', label: 'Light', icon: 'sunny-outline' },
  { value: 'dark', label: 'Dark', icon: 'moon-outline' },
  { value: 'system', label: 'Follow device', icon: 'phone-portrait-outline' },
];

function buildWakeDate(hhmm: string): Date {
  const parsed = parseTimeHHMM(hhmm) ?? { hour: 7, minute: 0 };
  const d = new Date();
  d.setHours(parsed.hour, parsed.minute, 0, 0);
  return d;
}

export function SettingsSheet({
  visible,
  settings,
  permissionStatus,
  recurringTasks,
  overflowTaskIds,
  nearBudgetWarning,
  privacyOptionsRequired,
  isDark,
  colors,
  onClose,
  onSelectTheme,
  onToggleMorning,
  onChangeWakeTime,
  onEnableNotifications,
  onOpenSystemSettings,
  onOpenPrivacyOptions,
  onEditRecurringTask,
  onResetAllData,
}: SettingsSheetProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const [subView, setSubView] = useState<'main' | 'recurring'>('main');
  const [showWakePicker, setShowWakePicker] = useState(false);

  const handleClose = () => {
    setSubView('main');
    setShowWakePicker(false);
    onClose();
  };

  const handleSelectRecurringTask = (task: Task) => {
    setSubView('main');
    setShowWakePicker(false);
    onEditRecurringTask(task);
  };

  const privacyUrl = getPrivacyPolicyUrl();
  const supportUrl = getSupportUrl();
  const appVersion = Constants.expoConfig?.version ?? '1.0.0';

  const handleWakeTimeChange = (
    event: DateTimePickerEvent,
    selectedDate?: Date,
  ) => {
    if (Platform.OS === 'android') {
      setShowWakePicker(false);
    }
    if (event.type === 'dismissed' || !selectedDate) return;
    void onChangeWakeTime(
      formatTimeHHMM(selectedDate.getHours(), selectedDate.getMinutes()),
    );
  };

  const handleOpenPrivacyPolicy = async () => {
    if (!privacyUrl) {
      Alert.alert(
        'Privacy Policy',
        'Privacy Policy URL has not been configured for this build.',
      );
      return;
    }
    const opened = await openExternalUrl(privacyUrl);
    if (!opened) {
      Alert.alert(
        'Could not open link',
        'Check your internet connection or visit the privacy policy URL in your browser.',
      );
    }
  };

  const handleOpenSupport = async () => {
    if (!supportUrl) return;
    const opened = await openExternalUrl(supportUrl);
    if (!opened) {
      Alert.alert('Could not open support link', 'Please try again later.');
    }
  };

  const handleResetConfirm = () => {
    Alert.alert(
      'Reset all data?',
      'This deletes all tasks, completions, and scheduled DailyBuddy reminders on this device. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset all data',
          style: 'destructive',
          onPress: () => {
            void onResetAllData().then(handleClose);
          },
        },
      ],
    );
  };

  const handleDevTestNotification = async () => {
    const ok = await scheduleDevTestNotification();
    if (!ok) {
      Alert.alert(
        'Notifications disabled',
        'Allow notifications first to send a test reminder.',
      );
    } else {
      Alert.alert('Test scheduled', 'A test reminder will arrive in ~5 seconds.');
    }
  };

  const permissionStatusText =
    permissionStatus === 'granted'
      ? 'Allowed'
      : permissionStatus === 'denied'
        ? 'Off in system settings'
        : 'Not enabled yet';

  const sheetMaxHeight = Math.max(380, Math.round(windowHeight * 0.9));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (subView === 'recurring') {
          setSubView('main');
        } else {
          handleClose();
        }
      }}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <Pressable
          style={[styles.scrim, { backgroundColor: colors.scrim }]}
          onPress={handleClose}
          accessibilityLabel="Close settings"
        />

        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              maxHeight: sheetMaxHeight,
              paddingBottom: Math.max(insets.bottom, SPACING.lg) + SPACING.md,
            },
          ]}
        >
          <View
            style={[styles.dragHandle, { backgroundColor: colors.border }]}
            accessible={false}
          />

          <View style={styles.headerRow}>
            {subView === 'recurring' ? (
              <Pressable
                onPress={() => setSubView('main')}
                style={styles.backButton}
                accessibilityRole="button"
                accessibilityLabel="Back to settings"
              >
                <Ionicons name="chevron-back" size={22} color={colors.text} />
                <Text style={[styles.headerTitle, { color: colors.text }]}>
                  Repeating tasks
                </Text>
              </Pressable>
            ) : (
              <Text
                style={[styles.headerTitle, { color: colors.text }]}
                accessibilityRole="header"
              >
                Settings
              </Text>
            )}

            <Pressable
              onPress={handleClose}
              style={styles.closeButton}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={6}
            >
              <Ionicons name="close" size={22} color={colors.secondary} />
            </Pressable>
          </View>

          {subView === 'recurring' ? (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
            >
              {recurringTasks.length === 0 ? (
                <View
                  style={[
                    styles.cardRow,
                    {
                      backgroundColor: colors.surfaceRaised,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.helperText, { color: colors.secondary }]}>
                    No repeating tasks yet. Choose Every day, Weekdays, Weekends,
                    Every week, or Custom when creating a task.
                  </Text>
                </View>
              ) : (
                recurringTasks.map((task) => {
                  const hasOverflow = overflowTaskIds.has(task.id);
                  return (
                    <Pressable
                      key={task.id}
                      onPress={() => handleSelectRecurringTask(task)}
                      style={[
                        styles.recurringRow,
                        {
                          backgroundColor: colors.surfaceRaised,
                          borderColor: colors.border,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${task.title}, ${formatDisplayTime(task.time)}, ${formatRepeatLabel(task.repeat)}`}
                      testID={`manage-recurring-item-${task.id}`}
                    >
                      <View style={styles.recurringBody}>
                        <Text style={[styles.rowTitle, { color: colors.text }]}>
                          {task.title}
                        </Text>
                        <Text style={[styles.rowSub, { color: colors.muted }]}>
                          {formatDisplayTime(task.time)} ·{' '}
                          {formatRepeatLabel(task.repeat)}
                        </Text>
                        {hasOverflow ? (
                          <Text style={[styles.rowSub, { color: colors.error }]}>
                            Reminder paused (60-slot OS limit)
                          </Text>
                        ) : null}
                      </View>
                      <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={colors.muted}
                      />
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.scrollContent}
            >
              <View style={styles.section}>
                <Text style={[styles.sectionLabel, { color: colors.secondary }]}>
                  APPEARANCE
                </Text>
                {THEME_OPTIONS.map((option) => {
                  const selected = settings.theme === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      onPress={() => void onSelectTheme(option.value)}
                      style={[
                        styles.themeRow,
                        {
                          backgroundColor: selected
                            ? colors.selectedBg
                            : colors.surfaceRaised,
                          borderColor: selected ? colors.gold : colors.border,
                        },
                      ]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      accessibilityLabel={`Theme ${option.label}`}
                      testID={`theme-option-${option.value}`}
                    >
                      <View style={styles.rowLeft}>
                        <Ionicons
                          name={option.icon}
                          size={20}
                          color={selected ? colors.gold : colors.muted}
                        />
                        <Text style={[styles.rowTitle, { color: colors.text }]}>
                          {option.label}
                        </Text>
                      </View>
                      {selected ? (
                        <View
                          style={[
                            styles.selectedCheck,
                            { backgroundColor: colors.gold },
                          ]}
                        >
                          <Ionicons
                            name="checkmark"
                            size={15}
                            color={colors.buttonText}
                          />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.section}>
                <Text style={[styles.sectionLabel, { color: colors.secondary }]}>
                  MORNING PLANNING
                </Text>

                <View
                  style={[
                    styles.morningCard,
                    {
                      backgroundColor: colors.surfaceRaised,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View style={styles.morningTopRow}>
                    <View style={styles.rowLeft}>
                      <Ionicons
                        name="notifications-outline"
                        size={20}
                        color={colors.gold}
                      />
                      <Text style={[styles.rowTitle, { color: colors.text }]}>
                        Daily morning reminder
                      </Text>
                    </View>
                    <Switch
                      value={settings.morningEnabled}
                      onValueChange={(val) => void onToggleMorning(val)}
                      accessibilityLabel="Toggle daily morning reminder"
                      testID="morning-toggle"
                    />
                  </View>

                  <Pressable
                    onPress={() => setShowWakePicker((prev) => !prev)}
                    style={[
                      styles.wakeTimeRow,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Morning wake time ${formatDisplayTime(settings.wakeTime)}`}
                    testID="wake-time-button"
                  >
                    <Text style={[styles.wakeTimeText, { color: colors.text }]}>
                      {formatDisplayTime(settings.wakeTime)}
                    </Text>
                    <Ionicons
                      name="time-outline"
                      size={18}
                      color={colors.muted}
                    />
                  </Pressable>

                  {showWakePicker ? (
                    <DateTimePicker
                      value={buildWakeDate(settings.wakeTime)}
                      mode="time"
                      display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                      themeVariant={isDark ? 'dark' : 'light'}
                      onChange={handleWakeTimeChange}
                      testID="wake-time-picker"
                    />
                  ) : null}
                </View>

                <Text style={[styles.helperText, { color: colors.muted }]}>
                  We&apos;ll gently remind you every morning to take a minute and
                  plan your day. You can change this time anytime.
                </Text>
              </View>

              <View style={styles.section}>
                <Text style={[styles.sectionLabel, { color: colors.secondary }]}>
                  NOTIFICATIONS
                </Text>

                <View
                  style={[
                    styles.cardRow,
                    {
                      backgroundColor: colors.surfaceRaised,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <View style={styles.statusHeader}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>
                      Status: {permissionStatusText}
                    </Text>
                    {permissionStatus === 'undetermined' ? (
                      <Pressable
                        onPress={() => void onEnableNotifications()}
                        style={[
                          styles.smallActionBtn,
                          { borderColor: colors.gold, backgroundColor: colors.selectedBg },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Enable notifications"
                        testID="settings-enable-notifications"
                      >
                        <Text style={[styles.smallActionText, { color: colors.text }]}>
                          Enable
                        </Text>
                      </Pressable>
                    ) : null}

                    {permissionStatus === 'denied' ? (
                      <Pressable
                        onPress={() => void onOpenSystemSettings()}
                        style={[
                          styles.smallActionBtn,
                          { borderColor: colors.gold, backgroundColor: colors.selectedBg },
                        ]}
                        accessibilityRole="button"
                        accessibilityLabel="Open system settings"
                        testID="settings-open-system-settings"
                      >
                        <Text style={[styles.smallActionText, { color: colors.text }]}>
                          Open system settings
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {nearBudgetWarning ? (
                    <Text style={[styles.helperText, { color: colors.gold }]}>
                      Approaching the 60-slot local reminder limit on this device.
                    </Text>
                  ) : null}

                  <Text style={[styles.helperText, { color: colors.muted }]}>
                    Reminders are scheduled locally on your device without a
                    server. Battery saver, Focus/DND, force-stop, or up to 60 OS
                    pending slots may limit delivery.
                  </Text>

                  {__DEV__ ? (
                    <Pressable
                      onPress={() => void handleDevTestNotification()}
                      style={[
                        styles.devButton,
                        { borderColor: colors.border },
                      ]}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.rowSub, { color: colors.secondary }]}>
                        Send dev test notification (5s)
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>

              <View style={styles.section}>
                <Text style={[styles.sectionLabel, { color: colors.secondary }]}>
                  TASKS
                </Text>

                <Pressable
                  onPress={() => setSubView('recurring')}
                  style={[
                    styles.linkRow,
                    {
                      backgroundColor: colors.surfaceRaised,
                      borderColor: colors.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Manage repeating tasks"
                  testID="manage-repeating-button"
                >
                  <View style={styles.rowLeft}>
                    <Ionicons name="repeat" size={20} color={colors.gold} />
                    <Text style={[styles.rowTitle, { color: colors.text }]}>
                      Manage repeating tasks
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <Text style={[styles.rowSub, { color: colors.muted }]}>
                      {recurringTasks.length}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={colors.muted}
                    />
                  </View>
                </Pressable>
              </View>

              <View style={styles.section}>
                <Text style={[styles.sectionLabel, { color: colors.secondary }]}>
                  PRIVACY
                </Text>

                <Pressable
                  onPress={() => void handleOpenPrivacyPolicy()}
                  style={[
                    styles.linkRow,
                    {
                      backgroundColor: colors.surfaceRaised,
                      borderColor: colors.border,
                    },
                  ]}
                  accessibilityRole="link"
                  accessibilityLabel="Privacy Policy"
                  testID="privacy-policy-button"
                >
                  <View style={styles.rowLeft}>
                    <Ionicons
                      name="open-outline"
                      size={20}
                      color={colors.muted}
                    />
                    <Text style={[styles.rowTitle, { color: colors.text }]}>
                      Privacy Policy
                    </Text>
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={colors.muted}
                  />
                </Pressable>

                {privacyOptionsRequired ? (
                  <Pressable
                    onPress={() => void onOpenPrivacyOptions()}
                    style={[
                      styles.linkRow,
                      {
                        backgroundColor: colors.surfaceRaised,
                        borderColor: colors.border,
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Privacy choices"
                    testID="privacy-choices-button"
                  >
                    <View style={styles.rowLeft}>
                      <Ionicons
                        name="shield-checkmark-outline"
                        size={20}
                        color={colors.muted}
                      />
                      <Text style={[styles.rowTitle, { color: colors.text }]}>
                        Privacy choices
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={colors.muted}
                    />
                  </Pressable>
                ) : null}

                {supportUrl ? (
                  <Pressable
                    onPress={() => void handleOpenSupport()}
                    style={[
                      styles.linkRow,
                      {
                        backgroundColor: colors.surfaceRaised,
                        borderColor: colors.border,
                      },
                    ]}
                    accessibilityRole="link"
                    accessibilityLabel="Support"
                  >
                    <View style={styles.rowLeft}>
                      <Ionicons
                        name="help-circle-outline"
                        size={20}
                        color={colors.muted}
                      />
                      <Text style={[styles.rowTitle, { color: colors.text }]}>
                        Support
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={colors.muted}
                    />
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={handleResetConfirm}
                  style={[
                    styles.linkRow,
                    {
                      backgroundColor: colors.surfaceRaised,
                      borderColor: colors.border,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Reset all data"
                  testID="reset-all-data-button"
                >
                  <View style={styles.rowLeft}>
                    <Ionicons
                      name="trash-outline"
                      size={20}
                      color={colors.error}
                    />
                    <Text style={[styles.rowTitle, { color: colors.error }]}>
                      Reset all data
                    </Text>
                  </View>
                </Pressable>
              </View>

              <View style={styles.footer}>
                <Text style={[styles.footerText, { color: colors.muted }]}>
                  DailyBuddy v{appVersion} · Offline local planner
                </Text>
                <Text style={[styles.footerText, { color: colors.muted }]}>
                  A little plan. A better day.
                </Text>
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  scrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  sheet: {
    width: '100%',
    maxWidth: 560,
    borderTopLeftRadius: RADII.sheetTop,
    borderTopRightRadius: RADII.sheetTop,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: SPACING.xl,
    paddingTop: SPACING.md,
  },
  dragHandle: {
    width: 44,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: SPACING.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
  },
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    minHeight: 44,
  },
  headerTitle: {
    fontSize: 23,
    lineHeight: 28,
    fontWeight: '700',
  },
  closeButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    gap: SPACING.xl,
    paddingBottom: SPACING.lg,
  },
  section: {
    gap: SPACING.sm,
  },
  sectionLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  themeRow: {
    minHeight: 54,
    borderRadius: RADII.field,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    flexShrink: 1,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  rowTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
  },
  rowSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  selectedCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  morningCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  morningTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  wakeTimeRow: {
    minHeight: 48,
    borderRadius: RADII.field,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  wakeTimeText: {
    fontSize: 16,
    fontWeight: '500',
  },
  helperText: {
    fontSize: 13,
    lineHeight: 19,
  },
  cardRow: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  statusHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  smallActionBtn: {
    minHeight: 38,
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallActionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  devButton: {
    marginTop: SPACING.xs,
    borderRadius: RADII.field,
    borderWidth: 1,
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    alignSelf: 'flex-start',
  },
  linkRow: {
    minHeight: 54,
    borderRadius: RADII.field,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recurringRow: {
    minHeight: 64,
    borderRadius: RADII.field,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
  recurringBody: {
    flex: 1,
    gap: 2,
  },
  footer: {
    alignItems: 'center',
    gap: 4,
    paddingTop: SPACING.sm,
  },
  footerText: {
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
});
