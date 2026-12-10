import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createScreenLockConfig,
  isValidPin,
  verifyScreenLockPin,
} from '../src/services/screenLock';
import {
  LEGACY_STORAGE_KEY,
  loadPersistedState,
  STORAGE_KEY,
} from '../src/services/storage';

describe('4-digit PIN screen lock & legacy storage migration', () => {
  test('validates 4-digit PINs and hashes/verifies securely', async () => {
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('0000')).toBe(true);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('12345')).toBe(false);
    expect(isValidPin('12ab')).toBe(false);

    const cfg = await createScreenLockConfig('2580');
    expect(cfg.enabled).toBe(true);
    expect(cfg.pinHash).toBeTruthy();
    expect(cfg.pinHash).not.toContain('2580');
    expect(cfg.salt).toBeTruthy();

    expect(await verifyScreenLockPin('2580', cfg)).toBe(true);
    expect(await verifyScreenLockPin('9999', cfg)).toBe(false);
    expect(await verifyScreenLockPin('2580', { ...cfg, enabled: false })).toBe(false);
  });

  test('migrates legacy dailybuddy:v1 data into daybuddy:v1 without data loss', async () => {
    const now = new Date(2026, 11, 10, 9, 0, 0);
    await AsyncStorage.setItem(
      LEGACY_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        settings: { theme: 'dark', morningEnabled: true, wakeTime: '06:30' },
        tasks: [
          {
            id: 'legacy-1',
            title: 'Legacy task',
            time: '14:00',
            startDate: '2026-12-10',
            repeat: { kind: 'never' },
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
          },
        ],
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

    const res = await loadPersistedState(now);
    expect(res.status).toBe('loaded');
    if (res.status === 'loaded') {
      expect(res.state.settings.wakeTime).toBe('06:30');
      expect(res.state.tasks.map((t) => t.title)).toEqual(['Legacy task']);
      expect(res.state.screenLock?.enabled).toBe(false);
    }

    const migratedRaw = await AsyncStorage.getItem(STORAGE_KEY);
    expect(migratedRaw).toContain('Legacy task');
  });
});
