# Acceptance tests (implementation agent must execute and record)
Statuses: PASS / FAIL / NOT RUN with evidence, actual device OS, date, build ID. Automated test plus device evidence where relevant. No invented tests. All P0 must pass before public release.

| ID | Priority | Scenario / expected result |
|---|---|---|
| T01 | P0 | Fresh install offline, default system theme and 07:00; no sample tasks; home renders without ads/network. |
| T02 | P0 | New task blank/whitespace rejected; Unicode and 120 chars valid; >120 blocked; rapid double save only one task. |
| T03 | P0 | One-time due today, future notification; past time stays visible as overdue without immediate notification; tomorrow disappears. |
| T04 | P0 | Daily, weekdays (Mon-Fri), weekends (Sat-Sun), weekly selected day, custom Mon/Wed/Fri all due only matching dates after start. Empty custom invalid. Sunday mapping correct. |
| T05 | P0 | Complete, restart, remains complete; next recurring day incomplete; count correct; undo works; other date unchanged. |
| T06 | P0 | Edit time/title/repeat, correct list, pending old reminder canceled; recurring delete confirmed and no future notifications; hidden recurring accessible in settings. |
| T07 | P0 | State saved across process death, versioned storage, corrupt JSON handled with retry/reset, no silent data loss, rapid edits serialize. |
| T08 | P0 | Notification permissions accepted/denied/revoked; no repeated prompt; task saved regardless and warning; enable in OS settings then rearm on foreground. |
| T09 | P0 | Android 13+ runtime permission, Android 12+ exact alarm access denied/granted (where applicable); channels/sound correct; no crash; actual delivery observed. |
| T10 | P0 | iOS physical device local notification while backgrounded, app terminated normally, foreground; default sound respects OS; tap opens correct state; duplicate response ignored. |
| T11 | P0 | Android physical device local notifications background, app normally closed, foreground; tap correct; distinguish force-stop limitation. |
| T12 | P0 | Complete one-time before due cancels; undo restores if future; completion after due no late fire. Recurring early complete suppresses only today and schedules future exceptions; after date rollover restore native repeating; undo replaces temporary triggers. |
| T13 | P0 | Reconciliation repeated ten times creates no duplicates; changed time, delete, crash between OS scheduling and ledger write correctly recovered. No stale OS IDs. |
| T14 | P0 | Morning default/changed time and toggle; exactly one wake event per day, 7 weekday slots, no stale schedule, no retroactive notice, correct quote attribution. |
| T15 | P0 | All 100 JSON IDs/text untouched, 50/50 categories; stable current quote after restart, day/week rotation, matching notification quote ID; long closed-app repeats documented. |
| T16 | P0 | Local date at midnight, weekday boundaries, month/year and leap day, 12/24h locale, timezone changes and DST spring/fall; no UTC day bug. |
| T17 | P0 | 60 pending budget incl morning; overflow warning and affected task status, no silent disappearance; nearest due prioritized, cancel frees capacity. |
| T18 | P0 | Small screen 320dp and large screen, large accessibility text, screen reader order and labels, no clipped quotes/chips, keyboard avoids fields/button, Android back and iOS dismissal. |
| T19 | P0 | Light/dark/system selection persists, OS theme updates, status/nav bar proper contrast; tap targets; check accessible color + icon. |
| T20 | P0 | Ad test ID shows only one footer anchored adaptive, does not obscure content, no ads during settings/editor/keyboard, no ad when offline/load fail/consent blocked; no live click. |
| T21 | P0 | Consent geography debug flows dev only; accept/decline/privacy options; no request before permitted; no tracking by default; no actual task data leaves app. |
| T22 | P0 | Privacy policy opens confirmed HTTPS, works without account, app remains usable if web unavailable. |
| T23 | P0 | Native Android and iOS dev builds, production signed AAB/IPA, store SDK versions correct, package IDs match owner, version increment, no credentials in repo. |
| T24 | P1 | Android reboot, battery saver, force-stop, timezone while app closed; iOS Focus/DND, reboot; record OS limitations rather than claiming guarantees. |
| T25 | P1 | 100 tasks, long text, rapid toggles, no excessive UI jank, local retention cleanup, no crash or background timer leaks. |
| T26 | P0 | Store listing/screenshots actual production-like app, no prototype/mock ads, correct sizes, age/data/ads declarations match SDK. |

Unit tests: recurrence for every weekday, date keys in different TZ, quote cycle and persistence, completion key/count/sort, budget and schedule diff, invalid state migration. Use fake timers/injected clock and mocked notifications only for business logic; native delivery requires actual device. Component tests for task form, repeat selection, empty/populated, theme, permission denial, save error, ad gating. Test Android/iOS native development then signed production-like preview. Add npm scripts `typecheck`, `lint`, `test`; `npm ci`, `npx expo-doctor`, `npx expo install --check`, `npx expo export` both platforms and `git diff --check`. Record exact logs/build links without secrets. Do not mark P0 pass if device/account missing; communicate release blocker.
