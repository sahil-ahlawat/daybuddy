# Release status

- **Repository / branch / commit:** `https://github.com/sahil-ahlawat/daybuddy.git` / `feat/dailybuddy-v1` (see latest commit on `feat/dailybuddy-v1`)
- **Expo owner / project URL / project ID (public metadata):** NOT LINKED (`npx eas-cli@latest whoami` returned `Not logged in`; waiting for owner Expo login / `EXPO_TOKEN` and existing project UUID confirmation)
- **SDK / Node / Android target / iOS SDK / app version:** Expo SDK `57.0.34` (React Native `0.86.3`, React `19.2.3`) / Node `v20.20.2` / app version `1.0.0` (Android compiled `targetSdkVersion` and iOS Xcode SDK to be verified in EAS cloud build logs once linked)
- **Confirmed bundle ID / package:** `com.varjiis.dailybuddy` (iOS `bundleIdentifier` and Android `package` default from `docs/EXPO_RELEASE.md`; confirm if an existing store identifier differs)
- **Unit/component tests (command/result):** `npm test -- --runInBand` — PASS (6 test suites, 43 tests passed: `calendarAndRecurrence`, `quotes`, `notificationsAndBudget`, `storageAndState`, `adsAndPrivacy`, `appComponents` with Jest mocks)
- **Typecheck/lint/doctor/export (command/result):**
  - `npm run typecheck` (`tsc --noEmit`): PASS (0 errors)
  - `npm run lint` (`eslint .`): PASS (0 errors, 0 warnings)
  - `CI=1 npx expo install --check`: PASS (`Dependencies are up to date`)
  - `npx --yes expo-doctor`: PASS (`21/21 checks passed`)
  - `npx expo config --type public` (both dev and production env): PASS
  - `npx expo export --platform android` & `--platform ios`: PASS (Hermes bundles exported cleanly)
- **Native Android tests (device/OS/build/result):** NOT RUN (T09, T11, T24) — no Android SDK, emulator, or physical Android device available on build host; requires EAS `development` APK build on real Android hardware
- **Native iOS tests (device/OS/build/result):** NOT RUN (T10, T24) — no macOS/Xcode/iPhone available on Linux build host; requires EAS `development` iOS build on registered physical iPhone
- **Notification exceptions/limits verified:** Pure planning, 60-slot pending budget reservation, overflow warning, crash recovery, and early-completion 4-occurrence exception logic verified in Jest (`__tests__/notificationsAndBudget.test.ts`); physical device delivery, reboot, Doze/battery saver, and force-stop behavior NOT RUN without hardware
- **Ads and consent test status:** Production AdMob App IDs and Banner Unit IDs configured in `eas.json` (`build.production.env`); `development` and `preview` use Google test IDs. UMP consent gating, `MaxAdContentRating.G`, `publisherPrivacyPersonalizationState: 'disabled'`, `requestNonPersonalizedAdsOnly: true`, fail-closed offline handling, and `AdFooter` collapse/modal/keyboard hiding verified in Jest (`__tests__/adsAndPrivacy.test.ts`, `__tests__/appComponents.test.tsx`); native AdMob test banner and UMP debug geography flows NOT RUN without native dev client. Note: `https://varjiis.com/app-ads.txt` currently returns HTTP 404 — host your exact AdMob authorized seller line there once stores are linked.
- **Privacy policy URL verified (no secrets):** VERIFIED `HTTP/1.1 200 OK` at `https://varjiis.com/privacy-policy-dailybuddy/`
- **Android build ID / URL / AAB:** NOT RUN — blocked on Expo account authentication, project link, and Google Play signing setup
- **iOS build ID / URL / IPA:** NOT RUN — blocked on Expo account authentication, project link, and Apple Developer signing setup
- **Store upload status (draft/internal/TestFlight/none):** NONE
- **Actual screenshot paths:** NOT CAPTURED (T26) — no running Android/iOS simulator or physical device available on Linux build host. Static store graphics exist at `store/google-play/app-icon-512.png`, `store/google-play/feature-graphic-1024x500.png`, and `store/apple/app-icon-1024.png` (do not submit `store/drafts/`).
- **Pending owner actions / blockers:**
  1. Authenticate EAS CLI (`npx eas-cli@latest login` or scoped `EXPO_TOKEN`) and link existing Expo project (`npx eas-cli@latest init --id <OWNER_PROJECT_UUID>`).
  2. Supply/authorize Apple Developer signing + App Store Connect app record and Google Play Console signing/upload key (service account JSON kept outside Git).
  3. Optionally supply Support URL/email (`EXPO_PUBLIC_SUPPORT_URL`) and host `https://varjiis.com/app-ads.txt`.
  4. Run native `development` builds on physical Android and iOS devices to verify T09–T11, T20–T21, T24, capture the 5 real store screenshots per `store/README.md`, and run `production` EAS builds for AAB/IPA.
- **Public release approval:** NOT GRANTED by default.
