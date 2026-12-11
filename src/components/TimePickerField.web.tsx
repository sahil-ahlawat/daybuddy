import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { TimePickerFieldProps } from './TimePickerField';

export function TimePickerField({
  valueHHMM,
  isDark,
  onChangeHHMM,
  testID,
}: TimePickerFieldProps) {
  return (
    <View style={styles.wrap} testID={testID}>
      {React.createElement('input', {
        type: 'time',
        value: valueHHMM,
        'aria-label': 'Select time',
        onChange: (event: { target: { value?: string } }) => {
          const next = event?.target?.value;
          if (typeof next === 'string' && /^\d{2}:\d{2}$/.test(next)) {
            onChangeHHMM(next);
          }
        },
        style: {
          width: '100%',
          minHeight: 44,
          padding: '10px 12px',
          borderRadius: 12,
          border: `1px solid ${isDark ? '#33302A' : '#DDD6C7'}`,
          backgroundColor: isDark ? '#1D1B17' : '#F3EDE0',
          color: isDark ? '#F7F4ED' : '#191815',
          fontSize: 16,
          fontFamily: 'inherit',
          colorScheme: isDark ? 'dark' : 'light',
          boxSizing: 'border-box',
        },
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    marginTop: 8,
  },
});
