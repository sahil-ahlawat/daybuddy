import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CORRUPT_BACKUP_KEY,
  createInitialState,
  loadPersistedState,
  resetPersistedState,
  savePersistedState,
  STORAGE_KEY,
} from '../src/services/storage';

describe('persistent versioned storage & error recovery (T01, T07)', () => {
  test('fresh install returns default system theme, 07:00 morning enabled, zero sample tasks', async () => {
    const res = await loadPersistedState(new Date(2026, 11, 4, 9, 0, 0));
    expect(res.status).toBe('fresh');
    if (res.status === 'fresh') {
      expect(res.state.schemaVersion).toBe(1);
      expect(res.state.settings).toEqual({
        theme: 'system',
        morningEnabled: true,
        wakeTime: '07:00',
      });
      expect(res.state.tasks).toEqual([]);
      expect(res.state.completions).toEqual([]);
    }
  });

  test('serializes rapid writes in order without losing last write', async () => {
    const now = new Date(2026, 11, 4, 9, 0, 0);
    const s1 = createInitialState(now);
    const s2 = {
      ...s1,
      tasks: [
        {
          id: 't1',
          title: 'First',
          time: '10:00',
          startDate: '2026-12-04',
          repeat: { kind: 'never' as const },
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        },
      ],
    };
    const s3 = {
      ...s2,
      tasks: [
        ...s2.tasks,
        {
          id: 't2',
          title: 'Second',
          time: '11:00',
          startDate: '2026-12-04',
          repeat: { kind: 'daily' as const },
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        },
      ],
    };

    await Promise.all([
      savePersistedState(s1),
      savePersistedState(s2),
      savePersistedState(s3),
    ]);

    const loaded = await loadPersistedState(now);
    expect(loaded.status).toBe('loaded');
    if (loaded.status === 'loaded') {
      expect(loaded.state.tasks.map((t) => t.id)).toEqual(['t1', 't2']);
    }
  });

  test('preserves raw backup and surfaces corrupt status instead of silent wipe', async () => {
    const rawCorrupt = '{not valid json';
    await AsyncStorage.setItem(STORAGE_KEY, rawCorrupt);

    const res = await loadPersistedState(new Date(2026, 11, 4, 9, 0, 0));
    expect(res.status).toBe('corrupt');
    if (res.status === 'corrupt') {
      expect(res.backupSaved).toBe(true);
    }
    const backup = await AsyncStorage.getItem(CORRUPT_BACKUP_KEY);
    expect(backup).toBe(rawCorrupt);

    // Explicit reset restores clean state
    const fresh = await resetPersistedState(new Date(2026, 11, 4, 9, 0, 0));
    expect(fresh.tasks).toEqual([]);
  });
});
