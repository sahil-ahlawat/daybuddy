import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, {
  DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  formatDisplayTime,
  formatTimeHHMM,
  getDefaultNewTaskTime,
  MON_FIRST_WEEKDAYS,
  parseTimeHHMM,
  WEEKDAY_FULL_NAMES,
  WEEKDAY_SHORT_NAMES,
} from '../domain/calendar';
import {
  isRepeatValid,
  MAX_TASK_TITLE_LENGTH,
  normalizeCustomDays,
  validateTaskTitle,
} from '../domain/recurrence';
import { Repeat, Task } from '../domain/types';
import { RADII, SPACING, ThemeColors } from '../theme';

export interface TaskDraftInput {
  title: string;
  time: string;
  repeat: Repeat;
}

interface TaskSheetProps {
  visible: boolean;
  mode: 'create' | 'edit';
  initialTask: Task | null;
  draftInput?: TaskDraftInput | null;
  now: Date;
  isDark: boolean;
  colors: ThemeColors;
  onClose: () => void;
  onSave: (input: {
    title: string;
    time: string;
    repeat: Repeat;
  }) => Promise<{ ok: boolean; error?: string }>;
  onDelete?: (taskId: string) => Promise<void>;
}

type RepeatOptionKind = Repeat['kind'];

const REPEAT_OPTIONS: readonly { kind: RepeatOptionKind; label: string }[] = [
  { kind: 'never', label: 'Never' },
  { kind: 'daily', label: 'Every day' },
  { kind: 'weekdays', label: 'Weekdays' },
  { kind: 'weekends', label: 'Weekends' },
  { kind: 'weekly', label: 'Every week' },
  { kind: 'custom', label: 'Custom' },
];

function serializeRepeat(repeat: Repeat): string {
  if (repeat.kind === 'weekly') return `weekly:${repeat.day}`;
  if (repeat.kind === 'custom') {
    return `custom:${normalizeCustomDays(repeat.days).join(',')}`;
  }
  return repeat.kind;
}

function buildTimePickerDate(hhmm: string): Date {
  const parsed = parseTimeHHMM(hhmm) ?? { hour: 9, minute: 0 };
  const d = new Date();
  d.setHours(parsed.hour, parsed.minute, 0, 0);
  return d;
}

function computeInitialValues(
  mode: 'create' | 'edit',
  initialTask: Task | null,
  draftInput: TaskDraftInput | null | undefined,
  now: Date,
) {
  const todayWd = now.getDay();
  if (mode === 'edit' && initialTask) {
    return {
      title: initialTask.title,
      time: initialTask.time,
      repeatKind: initialTask.repeat.kind as RepeatOptionKind,
      weeklyDay:
        initialTask.repeat.kind === 'weekly' ? initialTask.repeat.day : todayWd,
      customDays:
        initialTask.repeat.kind === 'custom'
          ? normalizeCustomDays(initialTask.repeat.days)
          : [todayWd],
      repeatSerialized: serializeRepeat(initialTask.repeat),
    };
  }
  if (mode === 'create' && draftInput) {
    const normalized = draftInput.repeat;
    return {
      title: draftInput.title,
      time: draftInput.time,
      repeatKind: normalized.kind as RepeatOptionKind,
      weeklyDay: normalized.kind === 'weekly' ? normalized.day : todayWd,
      customDays:
        normalized.kind === 'custom'
          ? normalizeCustomDays(normalized.days)
          : [todayWd],
      repeatSerialized: serializeRepeat(normalized),
    };
  }
  return {
    title: '',
    time: getDefaultNewTaskTime(now),
    repeatKind: 'never' as RepeatOptionKind,
    weeklyDay: todayWd,
    customDays: [todayWd],
    repeatSerialized: 'never',
  };
}

function TaskSheetBody({
  mode,
  initialTask,
  draftInput,
  now,
  isDark,
  colors,
  onClose,
  onSave,
  onDelete,
  closeHandlerRef,
}: Omit<TaskSheetProps, 'visible'> & {
  closeHandlerRef: React.MutableRefObject<(() => void) | null>;
}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const initial = useMemo(
    () => computeInitialValues(mode, initialTask, draftInput, now),
    // Snapshot once per mount when the sheet opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [title, setTitle] = useState(initial.title);
  const [time, setTime] = useState(initial.time);
  const [repeatKind, setRepeatKind] = useState<RepeatOptionKind>(initial.repeatKind);
  const [weeklyDay, setWeeklyDay] = useState<number>(initial.weeklyDay);
  const [customDays, setCustomDays] = useState<number[]>(initial.customDays);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const saveLockRef = useRef(false);

  const currentRepeat: Repeat = useMemo(() => {
    switch (repeatKind) {
      case 'never':
        return { kind: 'never' };
      case 'daily':
        return { kind: 'daily' };
      case 'weekdays':
        return { kind: 'weekdays' };
      case 'weekends':
        return { kind: 'weekends' };
      case 'weekly':
        return { kind: 'weekly', day: weeklyDay };
      case 'custom':
        return { kind: 'custom', days: normalizeCustomDays(customDays) };
    }
  }, [customDays, repeatKind, weeklyDay]);

  const titleValidation = useMemo(() => validateTaskTitle(title), [title]);
  const repeatValid = useMemo(() => isRepeatValid(currentRepeat), [currentRepeat]);

  const titleError =
    titleValidation.length > MAX_TASK_TITLE_LENGTH
      ? titleValidation.error
      : submitted && !titleValidation.valid
        ? titleValidation.error
        : undefined;

  const repeatError =
    submitted && !repeatValid ? 'Select at least one repeat day.' : undefined;

  const isFormValid = titleValidation.valid && repeatValid;

  const isDirty =
    title !== initial.title ||
    time !== initial.time ||
    serializeRepeat(currentRepeat) !== initial.repeatSerialized;

  const handleRequestClose = () => {
    if (saving) return;
    if (!isDirty) {
      onClose();
      return;
    }
    Alert.alert('Discard changes?', 'Your edits have not been saved yet.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onClose },
    ]);
  };

  useEffect(() => {
    closeHandlerRef.current = handleRequestClose;
    return () => {
      closeHandlerRef.current = null;
    };
  });

  const handleTimeChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS === 'android') {
      setShowTimePicker(false);
    }
    if (event.type === 'dismissed' || !selectedDate) return;
    setTime(formatTimeHHMM(selectedDate.getHours(), selectedDate.getMinutes()));
  };

  const toggleCustomDay = (day: number) => {
    setCustomDays((prev) => {
      if (prev.includes(day)) {
        return prev.filter((d) => d !== day);
      }
      return normalizeCustomDays([...prev, day]);
    });
  };

  const handleSavePress = async () => {
    setSubmitted(true);
    setServerError(null);
    if (!isFormValid || saveLockRef.current) return;

    saveLockRef.current = true;
    setSaving(true);
    try {
      const result = await onSave({
        title: titleValidation.trimmed,
        time,
        repeat: currentRepeat,
      });
      if (!result.ok) {
        setServerError(result.error ?? 'Could not save task.');
        return;
      }
      onClose();
    } finally {
      saveLockRef.current = false;
      setSaving(false);
    }
  };

  const handleDeletePress = () => {
    if (!initialTask || !onDelete || saving) return;
    const isRecurring = initialTask.repeat.kind !== 'never';
    Alert.alert(
      'Delete task?',
      isRecurring
        ? 'This repeating task and all of its future occurrences and reminders will also be deleted.'
        : 'This task and its scheduled reminder will be deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void onDelete(initialTask.id).then(onClose);
          },
        },
      ],
    );
  };

  const sheetMaxHeight = Math.max(360, Math.round(windowHeight * 0.9));

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.overlay}
    >
      <Pressable
        style={[styles.scrim, { backgroundColor: colors.scrim }]}
        onPress={handleRequestClose}
        accessibilityLabel="Close task editor"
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
          <Text
            style={[styles.headerTitle, { color: colors.text }]}
            accessibilityRole="header"
          >
            {mode === 'edit' ? 'Edit task' : 'New task'}
          </Text>

          <Pressable
            onPress={handleRequestClose}
            style={styles.closeButton}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={6}
          >
            <Ionicons name="close" size={22} color={colors.secondary} />
          </Pressable>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
                TASK NAME
              </Text>
              <Text style={[styles.charCount, { color: colors.muted }]}>
                {titleValidation.length}/{MAX_TASK_TITLE_LENGTH}
              </Text>
            </View>

            <TextInput
              value={title}
              onChangeText={(text) => {
                setTitle(text);
                if (serverError) setServerError(null);
              }}
              placeholder="What needs to be done?"
              placeholderTextColor={colors.muted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.surfaceRaised,
                  borderColor: titleError ? colors.error : colors.border,
                  color: colors.text,
                },
              ]}
              autoFocus={mode === 'create'}
              returnKeyType="done"
              accessibilityLabel="Task name"
              testID="task-title-input"
            />
            {titleError ? (
              <Text
                style={[styles.errorText, { color: colors.error }]}
                testID="task-title-error"
              >
                {titleError}
              </Text>
            ) : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
              TIME
            </Text>
            <Pressable
              onPress={() => setShowTimePicker((prev) => !prev)}
              style={[
                styles.timeButton,
                {
                  backgroundColor: colors.surfaceRaised,
                  borderColor: colors.border,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Reminder time ${formatDisplayTime(time)}`}
              accessibilityHint="Opens time picker"
              testID="task-time-button"
            >
              <Text style={[styles.timeValue, { color: colors.text }]}>
                {formatDisplayTime(time)}
              </Text>
              <Ionicons name="time-outline" size={20} color={colors.gold} />
            </Pressable>

            {showTimePicker ? (
              <View style={styles.pickerContainer}>
                <DateTimePicker
                  value={buildTimePickerDate(time)}
                  mode="time"
                  display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                  themeVariant={isDark ? 'dark' : 'light'}
                  onChange={handleTimeChange}
                  testID="task-time-picker"
                />
              </View>
            ) : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={[styles.fieldLabel, { color: colors.secondary }]}>
              REPEAT
            </Text>
            <View style={styles.chipsWrap}>
              {REPEAT_OPTIONS.map((option) => {
                const selected = repeatKind === option.kind;
                return (
                  <Pressable
                    key={option.kind}
                    onPress={() => setRepeatKind(option.kind)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected
                          ? colors.selectedBg
                          : colors.surfaceRaised,
                        borderColor: selected ? colors.gold : colors.border,
                      },
                    ]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`Repeat ${option.label}`}
                    testID={`repeat-chip-${option.kind}`}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: selected ? colors.text : colors.secondary,
                          fontWeight: selected ? '600' : '500',
                        },
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {repeatKind === 'weekly' ? (
              <View style={styles.subDaySection}>
                <Text style={[styles.subLabel, { color: colors.muted }]}>
                  Every {WEEKDAY_FULL_NAMES[weeklyDay]}
                </Text>
                <View style={styles.chipsWrap}>
                  {MON_FIRST_WEEKDAYS.map((day) => {
                    const selected = weeklyDay === day;
                    return (
                      <Pressable
                        key={day}
                        onPress={() => setWeeklyDay(day)}
                        style={[
                          styles.dayChip,
                          {
                            backgroundColor: selected
                              ? colors.selectedBg
                              : colors.surfaceRaised,
                            borderColor: selected ? colors.gold : colors.border,
                          },
                        ]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={WEEKDAY_FULL_NAMES[day]}
                        testID={`weekly-day-${day}`}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color: selected ? colors.text : colors.secondary,
                              fontWeight: selected ? '600' : '500',
                            },
                          ]}
                        >
                          {WEEKDAY_SHORT_NAMES[day]}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {repeatKind === 'custom' ? (
              <View style={styles.subDaySection}>
                <Text style={[styles.subLabel, { color: colors.muted }]}>
                  Choose days
                </Text>
                <View style={styles.chipsWrap}>
                  {MON_FIRST_WEEKDAYS.map((day) => {
                    const selected = customDays.includes(day);
                    return (
                      <Pressable
                        key={day}
                        onPress={() => toggleCustomDay(day)}
                        style={[
                          styles.dayChip,
                          {
                            backgroundColor: selected
                              ? colors.selectedBg
                              : colors.surfaceRaised,
                            borderColor: selected ? colors.gold : colors.border,
                          },
                        ]}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: selected }}
                        accessibilityLabel={WEEKDAY_FULL_NAMES[day]}
                        testID={`custom-day-${day}`}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            {
                              color: selected ? colors.text : colors.secondary,
                              fontWeight: selected ? '600' : '500',
                            },
                          ]}
                        >
                          {WEEKDAY_SHORT_NAMES[day]}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {repeatError ? (
                  <Text style={[styles.errorText, { color: colors.error }]}>
                    {repeatError}
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>

          {serverError ? (
            <Text style={[styles.errorText, { color: colors.error }]}>
              {serverError}
            </Text>
          ) : null}

          <View style={styles.actionRow}>
            <Pressable
              onPress={handleRequestClose}
              style={[
                styles.cancelButton,
                {
                  backgroundColor: colors.surfaceRaised,
                  borderColor: colors.border,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              testID="task-cancel-button"
            >
              <Text style={[styles.cancelText, { color: colors.text }]}>
                Cancel
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void handleSavePress()}
              disabled={saving || !isFormValid}
              style={[
                styles.saveButtonWrapper,
                (saving || !isFormValid) && styles.saveButtonDisabled,
              ]}
              accessibilityRole="button"
              accessibilityState={{ disabled: saving || !isFormValid }}
              accessibilityLabel={mode === 'edit' ? 'Save changes' : 'Add task'}
              testID="task-save-button"
            >
              <LinearGradient
                colors={[colors.buttonGradient[0], colors.buttonGradient[1]]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.saveButtonGradient}
              >
                <Text style={[styles.saveText, { color: colors.buttonText }]}>
                  {saving
                    ? 'Saving…'
                    : mode === 'edit'
                      ? 'Save changes'
                      : 'Add task'}
                </Text>
              </LinearGradient>
            </Pressable>
          </View>

          {mode === 'edit' && initialTask && onDelete ? (
            <Pressable
              onPress={handleDeletePress}
              style={[styles.deleteButton, { borderColor: colors.border }]}
              accessibilityRole="button"
              accessibilityLabel="Delete task"
              testID="task-delete-button"
            >
              <Ionicons name="trash-outline" size={18} color={colors.error} />
              <Text style={[styles.deleteText, { color: colors.error }]}>
                Delete task
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

export function TaskSheet({ visible, ...rest }: TaskSheetProps) {
  const closeHandlerRef = useRef<(() => void) | null>(null);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        if (closeHandlerRef.current) {
          closeHandlerRef.current();
        } else {
          rest.onClose();
        }
      }}
      statusBarTranslucent
    >
      {visible ? (
        <TaskSheetBody
          key={`${rest.mode}-${rest.initialTask?.id ?? 'new'}-${rest.draftInput?.time ?? ''}-${rest.draftInput?.title ?? ''}`}
          closeHandlerRef={closeHandlerRef}
          {...rest}
        />
      ) : null}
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
    paddingBottom: SPACING.md,
    gap: SPACING.lg,
  },
  fieldGroup: {
    gap: SPACING.sm,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: 0.8,
  },
  charCount: {
    fontSize: 12,
  },
  input: {
    minHeight: 52,
    borderRadius: RADII.field,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    fontSize: 16,
    lineHeight: 22,
  },
  timeButton: {
    minHeight: 52,
    borderRadius: RADII.field,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  timeValue: {
    fontSize: 16,
    fontWeight: '500',
  },
  pickerContainer: {
    marginTop: SPACING.xs,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  chip: {
    minHeight: 44,
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayChip: {
    minHeight: 44,
    minWidth: 52,
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    fontSize: 14,
  },
  subDaySection: {
    marginTop: SPACING.sm,
    gap: SPACING.sm,
  },
  subLabel: {
    fontSize: 13,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
    marginTop: SPACING.sm,
  },
  cancelButton: {
    minHeight: 52,
    minWidth: 104,
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 16,
    fontWeight: '600',
  },
  saveButtonWrapper: {
    flex: 1,
    minWidth: 160,
    minHeight: 52,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  saveButtonDisabled: {
    opacity: 0.45,
  },
  saveButtonGradient: {
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
  },
  saveText: {
    fontSize: 16,
    fontWeight: '700',
  },
  deleteButton: {
    minHeight: 48,
    borderRadius: RADII.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  deleteText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
