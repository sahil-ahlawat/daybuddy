# DayBuddy

A clean, offline-first daily task planner built with React Native, Expo (SDK 57), and TypeScript.

> **Tagline:** A little plan. A better day.

## Features
- **Offline-first local storage:** All tasks, completions, settings, quote state, PIN lock config, and notification ledger live locally on the device under a single versioned `AsyncStorage` envelope (`daybuddy:v1`, automatically migrating any legacy `dailybuddy:v1` data), with serialized writes and corrupt-data backup/recovery. No backend, accounts, or external database.
- **Today's plan:** Greeting based on device local hour, localized date, daily quote card, `N of M done` progress pill computed from today's occurrences, time-sorted incomplete tasks above completed tasks, overdue indicators, and accessible completion/editing controls.
- **Productivity Stats:** Dedicated Stats page showing a 0–100 Productivity Score, period-over-period delta, current streak, and an interactive progress graph over time (7D / 30D / 90D) computed from historical daily set tasks.
- **Optional 4-digit PIN screen lock:** Optional SHA-256 salted 4-digit PIN lock configured in Settings, automatically locking on launch and background return.
- **Siri & Google Assistant task reminders:** Natural-language parser and deep links (`daybuddy://add-task`) plus native iOS AppIntents (`DayBuddyAppIntents.swift`) and Android App Actions (`shortcuts.xml`) for hands-free task creation (e.g. `"Set a task reminder for 2 pm"`).
- **Recurrence options:** One-time (`Never`), `Every day`, `Weekdays`, `Weekends`, `Every week` (selectable weekday), and `Custom` (Mon–Sun multi-select). One-time tasks do not roll over to tomorrow; repeating tasks appear on matching local dates on or after their start date and are manageable in **Settings → Manage repeating tasks**.
- **Local notifications & deep linking:** OS-scheduled local reminders via `expo-notifications` (`daybuddy-tasks` and `daybuddy-morning` HIGH-importance Android channels + `SCHEDULE_EXACT_ALARM`), 60-slot OS pending budget with nearest-due priority, crash-resilient ledger reconciliation, early-completion exception handling, and scroll-to-target notification deep linking.
- **Daily inspiration & morning plan:** Configurable morning planning reminder (07:00 default) backed by 7 weekly slots rotating deterministically through all 100 entries in `assets/data/quotes.json` (50 Bhagavad Gita-inspired paraphrases and 50 original motivational quotes).
- **Themes & Splash:** Light, Dark, and Follow device (`system`), plus a smooth branded DayBuddy splash screen reveal.
- **Privacy-respecting footer ad:** One anchored adaptive banner (`react-native-google-mobile-ads`) on Home only, hidden when sheets, lock screen, Stats, or keyboard are open, gated by Google UMP consent, non-personalized by default, and collapsed cleanly when offline or failed.

## Project Structure
- `App.tsx` — Root safe-area container, Home/Stats views, PIN lock & splash orchestration, and notification/URL deep-link routing.
- `src/domain/` — Pure TypeScript logic (`types.ts`, `calendar.ts`, `recurrence.ts`, `quotes.ts`, `notificationPlanner.ts`, `stats.ts`, `voiceCommand.ts`).
- `src/services/` — Persistence (`storage.ts`), OS notifications (`notifications.ts`), PIN hashing (`screenLock.ts`), AdMob/UMP (`ads.ts`), and external URLs (`links.ts`).
- `src/hooks/usePlanner.ts` — Planner state, AppState/midnight/timezone sync, screen lock, voice deep links, and notification tap handling.
- `src/components/` — `QuoteCard.tsx`, `TaskRow.tsx`, `TaskSheet.tsx`, `SettingsSheet.tsx`, `StatsView.tsx`, `PinLockScreen.tsx`, `SplashOverlay.tsx`, `AdFooter.tsx`.
- `plugins/withVoiceAssistant.js` — Expo config plugin generating iOS Siri `AppIntents` and Android Google Assistant `shortcuts.xml`.
- `src/theme.ts` — Verified light/dark color tokens, spacing, and radii.
- `assets/brand/` & `assets/data/quotes.json` — Brand artwork and unmodified 100-quote dataset.
- `app.config.js` & `eas.json` — Managed Expo CNG configuration and EAS Free build/submit profiles.
- `__tests__/` — Unit and React Native Testing Library suites.

## Prerequisites & Setup
- Node.js 20 LTS (or 22 LTS) and npm 10+
- Expo account & EAS CLI (`npx eas-cli@latest`) for native development/production builds

```bash
cp .env.example .env.local
npm ci
```

## Available Scripts
- `npm start` — Start Expo dev server (`npx expo start --dev-client` for native dev builds)
- `npm run typecheck` — Run strict TypeScript check (`tsc --noEmit`)
- `npm run lint` — Run ESLint (`eslint .`)
- `npm test -- --runInBand` — Run Jest unit and component test suites
- `npx expo install --check` — Verify Expo SDK dependency compatibility
- `npx expo-doctor` — Run Expo project health checks

## Offline & Scheduling Limitations
- **No cloud sync or backup:** Tasks and completion history are stored locally on the device (subject only to OS device backups if enabled by the user). Uninstalling or resetting data removes local planner data.
- **OS notification limits:** Notifications are scheduled locally using up to 60 pending OS slots (including 7 morning slots when enabled). Delivery depends on device permissions, battery optimization/Doze, Focus/DND, and OEM background rules. Force-stopping the app on Android clears pending OS alarms until reopened.
- **Early completion of recurring tasks:** Completing a recurring task before its scheduled time today suppresses today's reminder by temporarily replacing that weekday slot with up to 4 future one-shot dates. Reopening the app on a later day restores the normal repeating trigger.
- **Morning quotes while closed:** Because local OS weekly notifications carry static payloads, if the app stays unopened for multiple weeks, those 7 weekday slots repeat their current 7 quotes until the app is opened again to rotate further through the 100-quote cycle.

## Build & Release Workflow
1. Authenticate and link the owner's Expo account:
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest init --id <OWNER_PROJECT_UUID>
   ```
2. Build native development clients (uses Google sample AdMob IDs and `TestIds.BANNER`):
   ```bash
   npx eas-cli@latest build --platform android --profile development
   npx eas-cli@latest build --platform ios --profile development
   ```
3. Configure production EAS environment variables (`EXPO_PUBLIC_ADMOB_ANDROID_APP_ID`, `EXPO_PUBLIC_ADMOB_IOS_APP_ID`, `EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID`, `EXPO_PUBLIC_ADMOB_IOS_BANNER_ID`, `EXPO_PUBLIC_PRIVACY_POLICY_URL`, `EXPO_PUBLIC_SUPPORT_URL`, `EXPO_PUBLIC_EXPO_PROJECT_ID`, and confirmed identifiers). `app.config.js` refuses production builds if any required AdMob ID or Privacy Policy URL is missing.
4. Prepare signed production AAB and IPA builds on the Expo Free plan:
   ```bash
   npx eas-cli@latest build --platform android --profile production
   npx eas-cli@latest build --platform ios --profile production
   ```

See [docs/RELEASE_STATUS.md](docs/RELEASE_STATUS.md) and [docs/EXPO_RELEASE.md](docs/EXPO_RELEASE.md) for current verification results and remaining owner release items.
