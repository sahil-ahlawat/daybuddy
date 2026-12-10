import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatDisplayTime } from '../domain/calendar';
import { formatRepeatLabel } from '../domain/recurrence';
import { TodayTaskItem } from '../domain/types';
import { RADII, SPACING, ThemeColors } from '../theme';

interface TaskRowProps {
  item: TodayTaskItem;
  colors: ThemeColors;
  highlighted?: boolean;
  hasOverflowWarning?: boolean;
  onToggleComplete: (taskId: string) => void;
  onPressEdit: (item: TodayTaskItem) => void;
}

export function TaskRow({
  item,
  colors,
  highlighted = false,
  hasOverflowWarning = false,
  onToggleComplete,
  onPressEdit,
}: TaskRowProps) {
  const displayTime = formatDisplayTime(item.task.time);
  const repeatLabel = formatRepeatLabel(item.task.repeat);
  const checkStateLabel = item.completed ? 'completed' : 'not completed';

  return (
    <View
      style={[
        styles.row,
        {
          backgroundColor: highlighted ? colors.selectedBg : colors.surface,
          borderColor: highlighted ? colors.gold : colors.border,
          borderWidth: highlighted ? 1.5 : 1,
        },
      ]}
      testID={`task-row-${item.task.id}`}
    >
      <Pressable
        onPress={() => onToggleComplete(item.task.id)}
        style={styles.checkTarget}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.completed }}
        accessibilityLabel={`${item.task.title}, ${displayTime}, ${checkStateLabel}`}
        accessibilityHint="Toggles task completion for today"
        hitSlop={4}
        testID={`task-check-${item.task.id}`}
      >
        <View
          style={[
            styles.circle,
            item.completed
              ? {
                  backgroundColor: colors.doneBg,
                  borderColor: colors.doneBg,
                }
              : {
                  backgroundColor: 'transparent',
                  borderColor: colors.border,
                },
          ]}
        >
          <Ionicons
            name="checkmark"
            size={16}
            color={item.completed ? colors.doneFg : colors.muted}
          />
        </View>
      </Pressable>

      <Pressable
        onPress={() => onPressEdit(item)}
        style={styles.bodyTarget}
        accessibilityRole="button"
        accessibilityLabel={`Edit task ${item.task.title}, ${displayTime}${
          repeatLabel ? `, ${repeatLabel}` : ''
        }`}
        accessibilityHint="Opens task editor"
        testID={`task-edit-${item.task.id}`}
      >
        <Text
          style={[
            styles.title,
            {
              color: item.completed ? colors.secondary : colors.text,
              textDecorationLine: item.completed ? 'line-through' : 'none',
            },
          ]}
        >
          {item.task.title}
        </Text>

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Ionicons name="time-outline" size={14} color={colors.muted} />
            <Text style={[styles.metaText, { color: colors.muted }]}>
              {displayTime}
            </Text>
          </View>

          {repeatLabel ? (
            <View style={styles.metaItem}>
              <Ionicons name="repeat" size={14} color={colors.muted} />
              <Text style={[styles.metaText, { color: colors.muted }]}>
                {repeatLabel}
              </Text>
            </View>
          ) : null}

          {item.isOverdue ? (
            <View style={styles.metaItem}>
              <Ionicons name="alert-circle-outline" size={14} color={colors.gold} />
              <Text style={[styles.metaText, { color: colors.gold }]}>
                Earlier today
              </Text>
            </View>
          ) : null}

          {hasOverflowWarning ? (
            <View style={styles.metaItem}>
              <Ionicons
                name="notifications-off-outline"
                size={14}
                color={colors.error}
              />
              <Text style={[styles.metaText, { color: colors.error }]}>
                Reminder limit
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    borderRadius: RADII.card,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  checkTarget: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyTarget: {
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    paddingVertical: 2,
  },
  title: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
  metaRow: {
    marginTop: 4,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: SPACING.md,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: 13,
    lineHeight: 18,
  },
});
