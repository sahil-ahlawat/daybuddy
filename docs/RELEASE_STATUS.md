# Release status

- **Repository / branch / commit:** `https://github.com/sahil-ahlawat/daybuddy.git` / `feat/dailybuddy-v1` (pending final commit SHA; see commit output)
- **Expo owner / project URL / project ID (public metadata):** NOT LINKED (`npx eas-cli@latest whoami` returned `Not logged in`; waiting for owner Expo login / `EXPO_TOKEN` and existing project UUID confirmation)
- **SDK / Node / Android target / iOS SDK / app version:** Expo SDK `57.0.34` (React Native `0.86.3`, React `19.2.3`) / Node `v20.20.2` / app version `1.0.0` (Android compiled `targetSdkVersion` and iOS Xcode SDK to be verified in EAS cloud build logs once linked)
- **Confirmed bundle ID / package:** Defaulting to `com.varjiis.dailybuddy` (iOS `bundleIdentifier` and Android `package`) per `docs/EXPO_RELEASE.md` until owner confirms existing or final store identifier
- **Unit/component tests (command/result):** `npm test -- --runInBand` — PASS (6 test suites, 42 tests passed: `calendarAndRecurrence`, `quotes`, `notificationsAndBudget`, `storageAndState`, `adsAndPrivacy`, `appComponents` with Jest mocks)
- **Typecheck/lint/doctor/export (command/result):**
  - `npm run typecheck` (`tsc --noEmit`): PASS (0 errors)
  - `npm run lint` (`eslint .`): PASS (0 errors, 0 warnings)
  - `CI=1 npx expo install --check`: PASS (`Dependencies are up to date`)
  - `npx --yes expo-doctor`: PASS (`21/21 checks passed`)
  - `npx expo export --platform android` & `--platform ios`: PASS (Hermes bundles exported cleanly)
- **Native Android tests (device/OS/build/result):** NOT RUN (T09, T11, T24) — no Android SDK, emulator, or physical Android device available on build host; requires EAS `development` APK build on real Android hardware
- **Native iOS tests (device/OS/build/result):** NOT RUN (T10, T24) — no macOS/Xcode/iPhone available on Linux build host; requires EAS `development` iOS build on registered physical iPhone
- **Notification exceptions/limits verified:** Pure planning, 60-slot pending budget reservation, overflow warning, crash recovery, and early-completion 4-occurrence exception logic verified in Jest (`__tests__/notificationsAndBudget.test.ts`); physical device delivery, reboot, Doze/battery saver, and force-stop behavior NOT RUN without hardware
- **Ads and consent test status:** UMP consent gating, `MaxAdContentRating.G`, `publisherPrivacyPersonalizationState: 'disabled'`, `requestNonPersonalizedAdsOnly: true`, fail-closed offline handling, and `AdFooter` collapse/modal/keyboard hiding verified in Jest (`__tests__/adsAndPrivacy.test.ts`, `__tests__/appComponents.test.tsx`); native AdMob test banner and UMP debug geography flows NOT RUN without native dev client
- **Privacy policy URL verified (no secrets):** BLOCKED / MISSING — `EXPO_PUBLIC_PRIVACY_POLICY_URL` is unset; production build in `app.config.ts` intentionally blocks until owner supplies confirmed HTTPS URL
- **Android build ID / URL / AAB:** NOT RUN — blocked on Expo account authentication, project link, and owner AdMob/Privacy/signing inputs
- **iOS build ID / URL / IPA:** NOT RUN — blocked on Expo account authentication, project link, Apple Developer account/signing credentials, and owner AdMob/Privacy inputs
- **Store upload status (draft/internal/TestFlight/none):** NONE
- **Actual screenshot paths:** NOT CAPTURED (T26) — no running Android/iOS simulator or physical device available on Linux build host. Static store graphics exist at `store/google-play/app-icon-512.png`, `store/google-play/feature-graphic-1024x500.png`, and `store/apple/app-icon-1024.png` (do not submit `store/drafts/`).
- **Pending owner actions / blockers:**
  1. Authenticate EAS CLI (`npx eas-cli login` or scoped `EXPO_TOKEN`) and supply/confirm existing Expo project UUID (`EXPO_PUBLIC_EXPO_PROJECT_ID`).
  2. Confirm final iOS `bundleIdentifier` and Android `package` (`com.varjiis.dailybuddy` or existing).
  3. Supply production AdMob Android/iOS App IDs (`~`) and Banner Ad Unit IDs (`/`), plus host `app-ads.txt` on the developer website.
  4. Supply live HTTPS Privacy Policy URL (`EXPO_PUBLIC_PRIVACY_POLICY_URL`) and Support URL/email (`EXPO_PUBLIC_SUPPORT_URL`).
  5. Supply/authorize Apple Developer signing + App Store Connect app record and Google Play Console signing/upload key (service account JSON kept outside Git).
  6. Run native `development` builds on physical Android and iOS devices to verify T09–T11, T20–T21, T24 and capture the 5 real store screenshots per `store/README.md`.
- **Public release approval:** NOT GRANTED by default.
