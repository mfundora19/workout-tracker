# Focus documentation

Documentation for Focus — Workout & Fitness Tracker. Start with the top-level
[`README.md`](../../README.md) for the quick overview, then use these guides for
the details.

## User guides

- [How workouts work](WORKOUTS.md) — logging, Quick add, Calendar, Weekly
  Recovery, goals, measurements, Body Progress, BMI and body fat, Tools, yearly
  views and comparisons.
- [How My Workouts work](MY-WORKOUTS.md) — exercises, workout groups, weekly
  plans, the starter package, storage and backup rules.
- [Local profiles](PROFILES.md) — up to 5 local profiles per device: data
  ownership, schema v4, legacy migration, first-launch setup, switcher,
  Settings → Profiles, deletion, backups and future-feature rules.
- [Weekly Recovery System](RECOVERY-SYSTEM.md) — planned Rest Days, missed-day
  rules, engine reference and edge cases.
- [Onboarding tour](ONBOARDING.md) — first-run tour and replay.

## Feature and export references

- [Export guidelines](EXPORT-GUIDELINES.md) — authoritative contract for JSON,
  My Workouts JSON, Excel, CSV and PDF exports, filenames and imports.
- [PDF report](PDF-REPORT-AUDIT.md) and the
  [PDF module README](../js/pdf/README.md) — architecture, design standard and
  maintenance guide.
- [TDEE calculator](TDEE-CALCULATOR.md) — formula, activity levels and input
  bounds.
- [Themes](THEMES.md) — six color palettes, tokens and REST accents.
- [Localization guide](LOCALIZATION.md) — English/Spanish architecture, adding
  keys or languages, export contracts and the Spanish glossary.

## Development

- [Git workflow](GIT-WORKFLOW.md) — permanent branches, pull request rules,
  production promotion, versioning, tags, GitHub Releases and branch
  protection.
- [Architecture](ARCHITECTURE.md) — entry point, boot order, namespaces,
  rendering rules, cache-busting and test commands.
- [Responsive design](RESPONSIVE.md) — constraints, approved device layouts,
  breakpoints, accessibility, themes, PWA rules and responsive testing.
- [PWA and offline behavior](PWA-OFFLINE.md) — Service Worker cache rules,
  update lifecycle, `file://` compatibility, testing and the hosted
deployment.
- [Data folder](../data/README.md) — where local export and import files go.

