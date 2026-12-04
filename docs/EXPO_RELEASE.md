# Account connection, Expo free builds and release runbook
Checked against official documentation 2026-12-04. Recheck requirements before release; no paid Expo plan unless owner explicitly approves. Free plan listed 15 Android + 15 iOS builds per month, low priority, store submission included, updates to 1K MAU (optional, not needed). Apple Developer Program USD 99/year (local pricing may vary), Google Play Console USD 25 one-time. Expo free does not waive store fees. No Mac required for EAS cloud iOS build, but iPhone or Mac simulator needed for meaningful iOS QA.

## Owner inputs (do not invent or overwrite)
1. Existing Expo account username/org and project ID if already linked, Git remote/branch if not obvious, authorized access. Owner logs in with credentials/MFA locally or creates scoped Expo token using account settings for CI; never paste into chat/Git/agent output. Account ownership must remain owner. Existing app bundle ID/package names must be preserved. For a new app proposed `com.varjiis.dailybuddy` for both only if owner confirms and unused. Slug `dailybuddy`, name `DailyBuddy`, scheme `dailybuddy`, version 1.0.0 unless existing version higher. iPhone first (`supportsTablet:false` if new), Android phone UI responsive on large screens. Confirm Apple/Google developer accounts and signing authority.
2. Existing AdMob App ID Android/iOS (contains `~`) and banner ad unit ID Android/iOS (contains `/`), existing privacy policy HTTPS exact URL and support URL/email, developer website (e.g. owner domain, verify). No need for own backend. App IDs are public build configuration, not secret credentials. Privacy policy must reflect advertising data, no task data sent, no login, local storage, retention/reset/uninstall, consent, support contact. Owner verifies URL publicly accessible without login, actual policy content matches. If not ready, release blocked. No made-up URL or publisher ID. General audience, not Kids Category unless owner decides and meets additional restrictions.
3. Apple Developer account + App Store Connect app record with matching bundle ID, App Store Connect API key if needed, signing certificates/profiles (EAS-managed if owner consents). Google Play app record, Play App Signing and upload key (EAS-managed if first app); existing key must be reused. Google service account JSON with minimum required release role if EAS Submit is used. Keep .p8, .json, passwords, tokens/keystore outside Git. User handles MFA. If credentials absent, build/test what possible, record exact blocked steps. Never create new app under agent's personal account.

## 1. Login and link
From existing repo, inspect config first. For new setup or existing unlinked app:
```
node --version
npm --version
npm ci  # if package-lock already exists; otherwise npm install then commit lockfile
npx expo-doctor
npx eas-cli@latest login
npx eas-cli@latest whoami
npx eas-cli@latest project:info
# only when not already linked:
npx eas-cli@latest init
# or use existing project ID: npx eas-cli@latest init --id <OWNER_PROJECT_UUID>
npx eas-cli@latest build:configure
npx expo config --type public
```
For CLI authentication use interactive login or securely injected EXPO_TOKEN, never include token in command history, do not log env. `eas init` creates/links existing project under owner and writes extra.eas.projectId; verify slug/owner/project UUID on expo.dev. Don't use `--force`, don't reinit if linked. Dynamic app.config.ts may need manual merge of project ID; preserve config. `eas build:configure` merge profiles rather than overwrite. Commit approved public project metadata and config. GitHub integration optional, CLI uses local checkout; no GitHub-to-Expo integration required. Owner can optionally link repo via Expo dashboard later, not needed for free builds.

## 2. Config and environments
Use templates as reference, not blindly copy over existing files. Current Google Play new apps/updates target API 36+ as of Dec 2026. iOS builds need Xcode 26+ and iOS 26 SDK+ (build SDK not minimum supported runtime). Choose stable Expo SDK and EAS image that satisfy both; check `eas build` logs and actual native manifest, do not fake target by changing label. If Expo defaults not adequate, use supported expo-build-properties plugin only after verifying compatibility. Check 16KB page-size support for all Android native libs and current Google Play policy. Use `version` semantic user version; production appVersionSource remote + autoIncrement if compatible with existing versioning. Set Android versionCode/iOS buildNumber monotonically; no duplicate upload. Avoid EAS Update unless owner opts in; not needed for offline app. Native dependency, plugin, permission or icon changes need new binary. For new app use light/dark system setting, app name/slug, supported orientation portrait, config plugin splash/notifications/google-mobile-ads, adaptive icon, iOS privacy manifest as required by actual dependencies. Use correct Android notification permissions generated by plugin; check merged manifest for unnecessary location, contacts, storage etc. No remote push credentials required for local scheduling. Test `npx expo config --type public` with environment, no placeholders in production. Set up EAS env variables per environment (dashboard or CLI); for production explicitly refuse to build if IDs/URL missing. Development and preview use Google sample app IDs + TestIds.BANNER only. Production builds must use real IDs, no test ad labels. Add `EXPO_PUBLIC_` only for values required in JS; all public values are shipped, never secrets. EAS configuration variables available at app config evaluation; avoid sensitive/secret visibility for required app config IDs that need local resolution, they are not secrets. See `.env.example`.

## 3. Ads implementation checklist
`npx expo install react-native-google-mobile-ads`; use current Invertase docs to confirm config plugin fields `androidAppId`, `iosAppId`, optional tracking usage string only if required. Native dev client required (Expo Go cannot load native module). SDK can be delayed until consent using supported plugin/SDK option; implement UMP `AdsConsent.gatherConsent()` or equivalent current API, evaluate canRequestAds; show privacy options form when required. Fail closed when no consent/SDK/network. Initialize once after permitted; no personalized ads request (NPA option supported by version), do not assume that removes all consent obligations. No IDFA tracking by design; verify SDK collection/ATT behavior on iOS, configure if needed, truthful labels. Use current `BannerAd`, `BannerAdSize.ANCHORED_ADAPTIVE_BANNER`, `TestIds.BANNER` in dev/preview; size dynamically with device width; use default provider refresh policy, no manual rapid refresh; no live clicks. Don't send task data to ads. Verify AdMob account Privacy & messaging configured for applicable regions (EEA/UK/CH etc.), UMP consent debug mode only in dev. No ads on form/settings, no overlay, no adjacency to controls. Offline always usable.
AdMob: confirm both apps already registered, link published listing per platform once available, owner copies exact authorized seller line from account to `https://<developer-domain>/app-ads.txt` root, public 200, no authentication; store developer website must match. AdMob dashboard verify app-ads.txt, app readiness review. New apps subject to verification and review; full serving may be delayed. No need for running app backend; static policy and app-ads.txt suffice. Do not create fake publisher line. Confirm content rating, age policy and ad declarations.

## 4. Test builds (save free quota)
```
npm run typecheck
npm run lint
npm test -- --runInBand
npx expo install --check
npx expo-doctor
npx expo export --platform android --output-dir /tmp/dailybuddy-android-js
npx expo export --platform ios --output-dir /tmp/dailybuddy-ios-js
npx eas-cli@latest build --platform android --profile development
npx eas-cli@latest device:create  # iOS ad hoc device registration, when needed
npx eas-cli@latest build --platform ios --profile development
npx expo start --dev-client
```
Install Android APK from build link; install iOS dev client on registered physical device (requires Apple membership/signing); iOS simulator profile optional only on Mac. Use actual native builds for ads, permission, closed-app notifications; local Metro reloads JS without consuming builds; use Android SDK locally if available. Production-like preview profile (APK/ad hoc, no Metro) with test IDs; rerun smoke tests offline. EAS free quota check before builds; stop if no free quota, never upgrade without approval. Do not create redundant builds. iOS TestFlight may be better for unregistered tester devices after signed production build.

## 5. Signed store builds and upload (owner authorization)
```
npx eas-cli@latest credentials --platform android
npx eas-cli@latest credentials --platform ios
npx eas-cli@latest build --platform android --profile production
npx eas-cli@latest build --platform ios --profile production
# use exact reviewed build IDs, avoid latest if multiple concurrent builds:
npx eas-cli@latest submit --platform android --profile production --id <ANDROID_BUILD_ID>
npx eas-cli@latest submit --platform ios --profile production --id <IOS_BUILD_ID>
```
Production Android output AAB, iOS IPA. Sign with owner keys, record build IDs/SHA; download/store securely, not Git. EAS Submit uploads; it does not complete review or public release. For Android first release if API cannot create initial app/release, upload AAB manually to Play Console internal testing, then configure service account/EAS submit for future. Set submit Android track internal, releaseStatus draft; inspect console and explicitly roll out to tester group when owner authorizes. iOS submit to App Store Connect/TestFlight, complete export compliance truthful answers, testing group/review where applicable. Never choose public automatic release without approval. `templates/eas.example.json` shows profiles; replace environment settings with confirmed ones.

## 6. Store setup
Apple: create explicit bundle ID + app record (unique SKU), category Productivity, price free, support/privacy URLs, screenshots, subtitle, description, keywords, age rating questionnaire, App Privacy details incl. Google Mobile Ads SDK (check actual data), ATT only if tracking, privacy manifests/required reason APIs and SDK signatures, export compliance, app review notes (no login; notification permission optional; banner only), contact info. iPhone 6.9-inch screenshot 1320×2868 is accepted; verify latest list. If supporting iPad, capture required 13-inch set separately. TestFlight internal testers then select build, manual release option, submit for review only after owner says so.
Google: create app with confirmed package, default language English, free, app category Productivity, icon 512, feature graphic 1024×500, phone screenshots, developer contact and website, privacy URL. Complete Ads declaration Yes, Data Safety with actual SDK data, app access all functionality available without login, content rating, target audience, policy declarations, exact alarm if applicable, Play App Signing. API 36+, 16 KB support as required. For personal developer accounts created after Nov 13 2023, closed test with >=12 testers opted in continuously >=14 days before applying for production access; owner recruits real testers, responds to feedback and applies. Check account-specific verification/device testing requirements. Internal test is not closed test. No false declaration. Once approved, owner authorizes staged or full rollout. Link store listings in AdMob and verify app-ads.txt.

Official source links (review again at build time):
- https://expo.dev/pricing ; https://docs.expo.dev/build/setup/ ; https://docs.expo.dev/tutorial/eas/configure-development-build/ ; https://docs.expo.dev/eas/cli/
- https://docs.expo.dev/submit/android/ ; https://docs.expo.dev/submit/ios/ ; https://docs.expo.dev/versions/latest/sdk/notifications/ ; https://docs.expo.dev/versions/latest/sdk/splash-screen/
- https://docs.page/invertase/react-native-google-mobile-ads ; https://docs.page/invertase/react-native-google-mobile-ads/european-user-consent
- https://support.google.com/admob/answer/14538460 ; https://support.google.com/admob/answer/9363762 ; https://support.google.com/admob/answer/10564477
- https://support.google.com/googleplay/android-developer/answer/11926878 ; https://support.google.com/googleplay/android-developer/answer/14151465 ; https://support.google.com/googleplay/android-developer/answer/9866151
- https://developer.apple.com/help/account/membership/program-enrollment/ ; https://developer.apple.com/support/upcoming-requirements/requirement-20260428a/ ; https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/ ; https://developer.apple.com/app-store/review/guidelines/
