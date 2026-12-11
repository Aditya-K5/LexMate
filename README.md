<p align="center">
  <img src="apps/mobile/assets/icon.png" alt="KanoonDeck app logo — gold scales of justice resting on stacked ivory legal folio cards inside a deep navy circle" width="112" />
</p>

<h1 align="center">KanoonDeck</h1>

<p align="center">
  <strong>Offline-first legal practice management mobile suite &amp; multi-tenant REST API for advocates and law firms.</strong>
</p>

<p align="center">
  <a href="#features">Features</a> •
  <a href="#monorepo-architecture">Architecture</a> •
  <a href="#tech-stack">Tech Stack</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#testing--verification">Testing</a> •
  <a href="#building-the-android-apk">Android Build</a>
</p>

---

## Features

- **Offline-First & Cloud Sync**: Works seamlessly without internet connectivity using compressed local storage and an automatic background outbox sync engine when authenticated.
- **Cases & Legal Timeline**: Full matter lifecycle tracking (`ACTIVE`, `PENDING`, `DISPOSED`, `APPEALED`, `ARCHIVED`), auto-generated `YYYY-NNN` case numbers, linked hearings, interactive case tasks, documents tab, and custom timeline events.
- **Court Calendar & Next Hearing Flow**: Week-strip + monthly calendar overview (`DD/MM/YYYY` formatting) with one-tap **Next Hearing** scheduling pre-filled from an existing hearing's case, court, courtroom, and judge.
- **Clients Directory**: Contact management with quick call, WhatsApp, and email actions plus linked case, payment, and document views.
- **Document Vault & Camera Scan**: Pick files or scan multiple camera pages into PDFs, categorize (`Case Files`, `Client Docs`, `Templates`), download/share, and view per-case/client documents.
- **Tasks & Deadlines**: Priority-based filing and action item tracking synced with calendar deadlines.
- **Password-Protected Payments & Billing**: Track retainers, partial/full payments, overdue invoices, and multi-currency defaults (`INR`, `USD`, `GBP`), protected by an optional dedicated billing password stored in `expo-secure-store`.
- **Print & PDF Export**: Built-in `expo-print` support on every dedicated detail and module page (Cases, Clients, Hearings, Payments, Tasks, Documents).
- **Smart Local & In-App Notifications**: Schedules local device alerts (`expo-notifications`) for upcoming hearings, case next-hearing dates, task deadlines, and due payments, with direct deep-link navigation.
- **Full Backup & Restore**: **Extract Data** (full JSON backup export) and **Import Data** (Merge or Replace restore) under Settings, plus automatic legacy `lexmate_db` migration on app upgrades.
- **Customizable Workspace**: Light, Dark, and System themes, multi-language switcher (`English (India)`, `English (US)`, `Hindi (हिन्दी)`), and default currency preferences.

---

## Monorepo Architecture

```text
.
├── apps/
│   ├── api/                 # @kanoondeck/api — NestJS 11 REST API + Prisma ORM (PostgreSQL)
│   │   ├── prisma/          # Prisma schema (Organizations, Users, Cases, Clients, Hearings, Tasks, Payments, Documents, Notifications, AuditLogs, Sessions)
│   │   ├── src/modules/     # Auth, Users, Organizations, Cases, Clients, Hearings, Documents, Tasks, Payments, Notifications, Audit, Health
│   │   └── test/            # Auth, RBAC, Cases HTTP, and Modules 10-15 verification suites
│   └── mobile/              # @kanoondeck/mobile — Expo SDK 52 / React Native 0.76 (Expo Router)
│       ├── app/             # File-based tabs & stack screens
│       ├── assets/          # App & Android adaptive icons (512x512 optimized circular PNGs)
│       ├── android/         # Native Android Gradle project (com.kanoondeck.app)
│       ├── eas.json         # EAS Build profiles (development, preview APK, production AAB)
│       └── src/             # UI components, forms, Zustand stores, offline storage, sync & print/notification utilities
├── packages/
│   └── types/               # @kanoondeck/types — Shared TypeScript interfaces & JWT/domain contracts
├── package.json             # pnpm workspace & Turborepo scripts
└── turbo.json               # Build & typecheck pipeline
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Mobile App** | Expo SDK 52 (`~52.0.49`), React Native (`0.76.7`), Expo Router v4, TypeScript, Zustand |
| **Device Capabilities** | `expo-notifications`, `expo-print`, `expo-secure-store`, `expo-file-system`, `expo-document-picker`, `expo-image-picker`, `expo-sharing` |
| **Backend API** | NestJS 11, Express, Passport JWT (access + rotating refresh sessions), `class-validator`, Node `zlib` gzip compression |
| **Database & ORM** | PostgreSQL (Supabase / standard Postgres), Prisma 6 (`@prisma/client`) |
| **Tooling** | `pnpm` Workspaces, Turborepo, ESLint 9, Prettier 3, TypeScript 5.8, `tsx` |

---

## Quick Start

### 1. Prerequisites

- **Node.js** `>= 20`
- **pnpm** (`corepack enable` or `npm i -g pnpm@12`)
- **PostgreSQL** instance (required only if running the cloud backend; the mobile app also works standalone in **Offline Mode**)
- **Android Studio / JDK 17 / Android SDK** (required for local Android APK builds or running the emulator)

### 2. Install Dependencies

```bash
pnpm install
```

### 3. Configure Environment Variables

Copy the example environment files and fill in your credentials:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/mobile/.env.example apps/mobile/.env
```

- **[apps/api/.env.example](apps/api/.env.example)**:
  - `DATABASE_URL` / `DIRECT_URL`: PostgreSQL connection strings.
  - `JWT_SECRET` & `JWT_REFRESH_SECRET`: Distinct secrets (`>= 32` characters required when `NODE_ENV=production`).
  - `CORS_ORIGIN`: Optional comma-separated allowed browser origins in production (native mobile requests without an `Origin` header remain permitted).
- **[apps/mobile/.env.example](apps/mobile/.env.example)**:
  - `EXPO_PUBLIC_API_URL`: Backend API URL (e.g., `http://192.168.1.2:4000/api/v1` for local device testing, or your HTTPS API URL in production).
  - `EXPO_PUBLIC_ENV`: `development`, `staging`, or `production`.

### 4. Push Database Schema & Build Shared Types

```bash
pnpm --filter @kanoondeck/types build
pnpm db:generate
pnpm db:push
```

### 5. Run the Apps

Start the API server (`http://localhost:4000/api/v1`):

```bash
pnpm dev:api
```

Start the Expo mobile dev server (Expo Go / Web / Dev Client):

```bash
pnpm dev:mobile
```

---

## Testing & Verification

Run monorepo-wide static checks:

```bash
pnpm typecheck
pnpm lint
pnpm build
```

Run backend verification suites (requires a reachable `DATABASE_URL` in `apps/api/.env`):

```bash
pnpm --filter @kanoondeck/api run test:auth
pnpm --filter @kanoondeck/api run test:http
pnpm --filter @kanoondeck/api run test:cases
pnpm --filter @kanoondeck/api run test:modules
```

---

## Building the Android APK

### Option A: Local Gradle Release Build (`app-release.apk`)

Requires **JDK 17** and Android SDK (`compileSdk` / `build-tools 35.0.0`):

```bash
cd apps/mobile/android
./gradlew assembleRelease
```

Output: `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`

To sign production builds with your release upload keystore, configure the following Gradle properties or environment variables (falls back to `debug.keystore` only when unset):

- `KANOONDECK_UPLOAD_STORE_FILE`
- `KANOONDECK_UPLOAD_STORE_PASSWORD`
- `KANOONDECK_UPLOAD_KEY_ALIAS`
- `KANOONDECK_UPLOAD_KEY_PASSWORD`

### Option B: Expo Application Services (EAS)

Profiles are pre-configured in [apps/mobile/eas.json](apps/mobile/eas.json):

```bash
cd apps/mobile
eas build --platform android --profile preview     # Internal APK
eas build --platform android --profile production  # Play Store AAB (auto-increment version)
```

---

## Production Security Highlights

- **Strict Env Validation**: Rejects missing, weak (`< 32` chars), default, or identical JWT secrets when `NODE_ENV=production`.
- **API Hardening**: Auth endpoint rate limiting (`/auth/login`, `/auth/register`, `/auth/refresh`), security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security`), sanitized 500 error responses in production, `/api/v1/health` & `/api/v1/health/ready` probes, and graceful shutdown hooks.
- **Android Network Security**: [network_security_config.xml](apps/mobile/android/app/src/main/res/xml/network_security_config.xml) enforces HTTPS globally while scoping cleartext HTTP strictly to local development loopback/LAN hosts.
