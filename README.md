# DailyBuddy handover — 2026-12-04
Extract this folder into your existing cloned Git repository. Merge, do not overwrite existing configs or files without review. You can keep the handover folder at repo root; copy `assets/brand/` and `assets/data/quotes.json` to the actual app root's assets directory if app is nested. Give implementation agent the following prompt (copy exactly or adapt):

> You are the implementation agent working inside the existing cloned DailyBuddy Git repository. Read `DailyBuddy_Handover/AGENT.md` and all `docs/`, `templates/`, `store/README.md` and design references in the handover folder (or `AGENT.md` if extracted at repo root). Implement the entire app, not a mockup, using the included brand assets and unmodified quotes. Inspect existing code and preserve identifiers/project/credentials. Work in a feature branch, test thoroughly on both platforms, link my existing Expo account using interactive EAS CLI or authorized token, configure the Free plan builds, prepare signed Android AAB and iOS IPA, prepare actual store screenshots, and push your reviewed changes to the existing Git origin. Do not use paid services, introduce a backend, fabricate tests or publish publicly without my approval. Ask only for missing owner credentials/IDs through secure local workflows. Record exact blockers, test results, build URLs, and Git commit SHA. Follow the acceptance matrix and release runbook; no missing details or silent shortcuts.

Contents:
- `AGENT.md`: complete product and implementation specification; source of truth.
- `docs/DESIGN.md`, `docs/EXPO_RELEASE.md`, `docs/TEST_MATRIX.md`: visual tokens, release/account steps, tests.
- `assets/brand/`: original vector mark plus production PNG app icon, adaptive icon variants, light/dark splash, notification icon, lotus backgrounds.
- `assets/data/quotes.json`: exact supplied 100-quote JSON, unchanged.
- `design-references/`: all eight original UI references.
- `templates/`: example EAS, app config and env, release status (not drop-in if repo already configured).
- `store/`: static listing graphics, metadata draft, real-capture instructions and design-only screenshot drafts.
- `tools/generate_assets.py`: reproducible vector asset and optional screenshot wrapper generation; Python dependencies for design tooling only, not app runtime.

This is an implementation handover, not a built or published app. Actual EAS/Git connection, signing, native tests and store screenshots require the agent's checked-out repository and owner access. The proposed app identity and notification scheduling tradeoffs are documented for owner approval. The design uses new original gold lotus/check mark derived from the reference aesthetic, not the exact green logo in concept 02. The native splash is intentionally minimal, as Android 12+ uses centered splash assets. No account credentials are included.
