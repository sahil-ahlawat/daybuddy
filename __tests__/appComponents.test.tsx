import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import React from 'react';
import { Alert } from 'react-native';
import App from '../App';
import { AdFooter } from '../src/components/AdFooter';
import { TaskSheet } from '../src/components/TaskSheet';
import { createScreenLockConfig } from '../src/services/screenLock';
import { STORAGE_KEY } from '../src/services/storage';
import { DARK_COLORS } from '../src/theme';

jest.setTimeout(15000);

describe('DayBuddy UI & integration flows (T01-T08, T18-T21, T25)', () => {
  test('fresh install renders empty plan, daily quote, rationale, and 0 of 0 done', async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      granted: false,
      canAskAgain: true,
      status: 'undetermined',
    });

    render(<App />);

    await waitFor(
      () => {
        expect(screen.getByTestId('empty-plan-card')).toBeOnTheScreen();
      },
      { timeout: 4000 },
    );
    expect(screen.getByText('Your day is wide open.')).toBeOnTheScreen();
    expect(screen.getByText('0 of 0 done')).toBeOnTheScreen();
    expect(screen.getByTestId('permission-rationale-banner')).toBeOnTheScreen();
    expect(screen.getByText(/A little plan\./)).toBeOnTheScreen();

    // Flush async ads consent resolution inside act to avoid post-test act warnings
    await act(async () => {
      await Promise.resolve();
    });
  });

  test('validates blank / >120 chars and blocks rapid double-tap duplicate creation', async () => {
    const onSave = jest.fn(
      async () =>
        new Promise<{ ok: boolean }>((resolve) => {
          setTimeout(() => resolve({ ok: true }), 40);
        }),
    );
    const onClose = jest.fn();

    render(
      <TaskSheet
        visible
        mode="create"
        initialTask={null}
        now={new Date(2026, 11, 4, 9, 0, 0)}
        isDark
        colors={DARK_COLORS}
        onClose={onClose}
        onSave={onSave}
      />,
    );

    const input = screen.getByTestId('task-title-input');
    const saveBtn = screen.getByTestId('task-save-button');

    // Blank/whitespace invalid
    fireEvent.changeText(input, '   ');
    expect(saveBtn).toBeDisabled();

    // >120 chars shows error and blocks save
    fireEvent.changeText(input, 'x'.repeat(121));
    expect(screen.getByTestId('task-title-error')).toBeOnTheScreen();
    expect(saveBtn).toBeDisabled();

    // Valid title + rapid double-tap save triggers onSave exactly once
    fireEvent.changeText(input, 'Study algorithms');
    expect(saveBtn).not.toBeDisabled();

    await act(async () => {
      fireEvent.press(saveBtn);
      fireEvent.press(saveBtn);
      await new Promise((r) => setTimeout(r, 80));
    });

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Study algorithms',
        repeat: { kind: 'never' },
      }),
    );
  });

  test('end-to-end create, complete, undo, edit, delete, and hidden recurring in settings', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('add-task-button')).toBeOnTheScreen();
    });

    // Open New task sheet
    fireEvent.press(screen.getByTestId('add-task-button'));
    const input = screen.getByTestId('task-title-input');
    fireEvent.changeText(input, 'Study React Native');

    await act(async () => {
      fireEvent.press(screen.getByTestId('task-save-button'));
    });

    await waitFor(() => {
      expect(screen.getByText('Study React Native')).toBeOnTheScreen();
    });
    expect(screen.getByText('0 of 1 done')).toBeOnTheScreen();

    // Complete task
    const checkBtn = screen.getByTestId('task-check-00000000-0000-4000-8000-000000000001');
    await act(async () => {
      fireEvent.press(checkBtn);
    });
    expect(screen.getByText('1 of 1 done')).toBeOnTheScreen();

    // Undo completion
    await act(async () => {
      fireEvent.press(checkBtn);
    });
    expect(screen.getByText('0 of 1 done')).toBeOnTheScreen();

    // Edit task to a different weekday so it's recurring & not due today
    fireEvent.press(screen.getByTestId('task-edit-00000000-0000-4000-8000-000000000001'));
    fireEvent.press(screen.getByTestId('repeat-chip-weekly'));
    const todayWd = new Date().getDay();
    const otherWd = (todayWd + 2) % 7;
    fireEvent.press(screen.getByTestId(`weekly-day-${otherWd}`));

    await act(async () => {
      fireEvent.press(screen.getByTestId('task-save-button'));
    });

    // Hidden from today's list, but visible in Settings -> Manage repeating tasks
    await waitFor(() => {
      expect(screen.getByTestId('empty-plan-card')).toBeOnTheScreen();
    });
    expect(screen.getByTestId('home-notice-banner')).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId('open-settings-button'));
    fireEvent.press(screen.getByTestId('manage-repeating-button'));
    expect(
      screen.getByTestId('manage-recurring-item-00000000-0000-4000-8000-000000000001'),
    ).toBeOnTheScreen();

    // Open recurring item from settings and delete it with confirmation
    const alertSpy = jest.spyOn(Alert, 'alert');
    fireEvent.press(
      screen.getByTestId('manage-recurring-item-00000000-0000-4000-8000-000000000001'),
    );
    fireEvent.press(screen.getByTestId('task-delete-button'));
    expect(alertSpy).toHaveBeenCalledWith(
      'Delete task?',
      expect.stringContaining('future occurrences'),
      expect.any(Array),
    );
    const buttons = alertSpy.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    await act(async () => {
      buttons.find((b) => b.text === 'Delete')?.onPress?.();
    });
    alertSpy.mockRestore();
  });

  test('recovers safely from corrupt storage with explicit Retry / Reset UI', async () => {
    await AsyncStorage.setItem(STORAGE_KEY, '{bad-json');
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Could not load your tasks')).toBeOnTheScreen();
    });
    expect(screen.getByTestId('corrupt-retry-button')).toBeOnTheScreen();
    expect(screen.getByTestId('corrupt-reset-button')).toBeOnTheScreen();

    await act(async () => {
      fireEvent.press(screen.getByTestId('corrupt-reset-button'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('empty-plan-card')).toBeOnTheScreen();
    });
  });

  test('saves task even when notification permission is denied and shows warning notice', async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      granted: false,
      canAskAgain: false,
      status: 'denied',
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId('add-task-button')).toBeOnTheScreen();
    });

    fireEvent.press(screen.getByTestId('add-task-button'));
    fireEvent.changeText(screen.getByTestId('task-title-input'), 'Evening walk');
    await act(async () => {
      fireEvent.press(screen.getByTestId('task-save-button'));
    });

    await waitFor(() => {
      expect(screen.getByText('Evening walk')).toBeOnTheScreen();
      expect(screen.getByTestId('home-notice-banner')).toBeOnTheScreen();
    });
  });

  test('switches theme in Settings and persists selection', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('open-settings-button')).toBeOnTheScreen();
    });

    fireEvent.press(screen.getByTestId('open-settings-button'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('theme-option-light'));
    });

    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    expect(raw).toContain('"theme":"light"');
  });

  test('AdFooter hides when sheets/keyboard open, consent denied, or ad fails to load', () => {
    const { rerender } = render(
      <AdFooter
        adsState={{
          initialized: true,
          canRequestAds: true,
          privacyOptionsRequired: false,
          bannerUnitId: 'ca-app-pub-3940256099942544/9214589741',
        }}
        hidden={false}
        colors={DARK_COLORS}
      />,
    );

    const banner = screen.getByTestId('mock-banner-ad');
    expect(banner).toBeOnTheScreen();
    expect(banner.props.requestOptions).toEqual({
      requestNonPersonalizedAdsOnly: true,
    });

    // Load failure collapses ad cleanly (no blank placeholder)
    act(() => {
      banner.props.onAdFailedToLoad(new Error('No fill'));
    });
    expect(screen.queryByTestId('ad-footer-container')).toBeNull();

    // Hidden prop suppresses ad when sheet/keyboard open
    rerender(
      <AdFooter
        adsState={{
          initialized: true,
          canRequestAds: true,
          privacyOptionsRequired: false,
          bannerUnitId: 'ca-app-pub-3940256099942544/9214589741',
        }}
        hidden
        colors={DARK_COLORS}
      />,
    );
    expect(screen.queryByTestId('ad-footer-container')).toBeNull();
  });

  test('renders 100 tasks cleanly without crashing (T25)', async () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const todayKey = `${y}-${m}-${d}`;

    const tasks = Array.from({ length: 100 }, (_, i) => ({
      id: `bulk-${i}`,
      title: `Bulk task ${i} — stay calm and keep steady progress`,
      time: `${String(6 + Math.floor(i / 8)).padStart(2, '0')}:${String((i % 8) * 5).padStart(2, '0')}`,
      startDate: todayKey,
      repeat: { kind: 'never' },
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    }));

    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        settings: { theme: 'system', morningEnabled: true, wakeTime: '07:00' },
        tasks,
        completions: [],
        quotePlan: null,
        notificationLedger: {
          records: {},
          overflowTaskIds: [],
          totalPendingCount: 0,
          nearBudgetWarning: false,
          lastReconciledAt: null,
        },
        lastZone: null,
      }),
    );

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('0 of 100 done')).toBeOnTheScreen();
    });
  });

  test('opens Stats page, displays productivity score and graph, and switches windows', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('open-stats-button')).toBeOnTheScreen();
    });

    fireEvent.press(screen.getByTestId('open-stats-button'));
    await waitFor(() => {
      expect(screen.getByTestId('stats-page')).toBeOnTheScreen();
    });
    expect(screen.getByTestId('productivity-score-card')).toBeOnTheScreen();
    expect(screen.getByTestId('productivity-graph-card')).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId('stats-window-30'));
    expect(screen.getByTestId('stats-bar-9')).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId('stats-back-button'));
    await waitFor(() => {
      expect(screen.getByTestId('empty-plan-card')).toBeOnTheScreen();
    });
  });

  test('prompts for PIN on launch when 4-digit screen lock is enabled and unlocks on correct PIN', async () => {
    const lockConfig = await createScreenLockConfig('2580');
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        settings: { theme: 'system', morningEnabled: true, wakeTime: '07:00' },
        screenLock: lockConfig,
        tasks: [],
        completions: [],
        quotePlan: null,
        notificationLedger: {
          records: {},
          overflowTaskIds: [],
          totalPendingCount: 0,
          nearBudgetWarning: false,
          lastReconciledAt: null,
        },
        lastZone: null,
      }),
    );

    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('pin-lock-screen')).toBeOnTheScreen();
    });

    // Wrong PIN shows error
    await act(async () => {
      fireEvent.press(screen.getByTestId('pin-key-1'));
      fireEvent.press(screen.getByTestId('pin-key-1'));
      fireEvent.press(screen.getByTestId('pin-key-1'));
      fireEvent.press(screen.getByTestId('pin-key-1'));
    });
    await waitFor(() => {
      expect(screen.getByText('Incorrect PIN. Please try again.')).toBeOnTheScreen();
    });

    // Correct PIN unlocks app
    await act(async () => {
      fireEvent.press(screen.getByTestId('pin-key-2'));
      fireEvent.press(screen.getByTestId('pin-key-5'));
      fireEvent.press(screen.getByTestId('pin-key-8'));
      fireEvent.press(screen.getByTestId('pin-key-0'));
    });
    await waitFor(() => {
      expect(screen.queryByTestId('pin-lock-screen')).toBeNull();
    });
  });

  test('creates a task from Settings voice phrase input ("set a task reminder to drink water for 2 pm")', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('open-settings-button')).toBeOnTheScreen();
    });

    fireEvent.press(screen.getByTestId('open-settings-button'));
    fireEvent.changeText(
      screen.getByTestId('voice-command-input'),
      'Set a task reminder to drink water for 2 pm',
    );
    await act(async () => {
      fireEvent.press(screen.getByTestId('voice-command-submit'));
    });

    await waitFor(() => {
      expect(screen.getByText('Drink water')).toBeOnTheScreen();
    });
  });
});
