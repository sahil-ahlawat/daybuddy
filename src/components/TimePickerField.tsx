import DateTimePicker, {
  DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import React from 'react';
import { Platform } from 'react-native';
import { formatTimeHHMM, parseTimeHHMM } from '../domain/calendar';

export interface TimePickerFieldProps {
  valueHHMM: string;
  isDark: boolean;
  onChangeHHMM: (hhmm: string) => void;
  onDismissAndroid?: () => void;
  testID?: string;
}

function buildDateFromHHMM(hhmm: string): Date {
  const parsed = parseTimeHHMM(hhmm) ?? { hour: 9, minute: 0 };
  const date = new Date();
  date.setHours(parsed.hour, parsed.minute, 0, 0);
  return date;
}

export function TimePickerField({
  valueHHMM,
  isDark,
  onChangeHHMM,
  onDismissAndroid,
  testID,
}: TimePickerFieldProps) {
  const handleChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (Platform.OS === 'android') {
      onDismissAndroid?.();
    }
    if (event.type === 'dismissed' || !selectedDate) return;
    onChangeHHMM(formatTimeHHMM(selectedDate.getHours(), selectedDate.getMinutes()));
  };

  return (
    <DateTimePicker
      value={buildDateFromHHMM(valueHHMM)}
      mode="time"
      display={Platform.OS === 'ios' ? 'spinner' : 'default'}
      themeVariant={isDark ? 'dark' : 'light'}
      onChange={handleChange}
      testID={testID}
    />
  );
}
