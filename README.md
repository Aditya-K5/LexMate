<p align="center">
  <img src="apps/mobile/assets/icon.png" alt="KanoonDeck app logo — gold scales of justice resting on stacked ivory legal folio cards inside a deep navy circle" width="112" />
</p>

<h1 align="center">KanoonDeck</h1>

<p align="center">
  <strong>Offline-first legal practice management mobile suite &amp; multi-tenant REST API for advocates and law firms.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Expo-SDK_52-000020?style=for-the-badge&logo=expo&logoColor=white" alt="Expo SDK 52" />
  <img src="https://img.shields.io/badge/React_Native-0.76-61DAFB?style=for-the-badge&logo=react&logoColor=000000" alt="React Native 0.76" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/NestJS-11-E0234E?style=for-the-badge&logo=nestjs&logoColor=white" alt="NestJS 11" />
  <img src="https://img.shields.io/badge/Prisma-6-2D3748?style=for-the-badge&logo=prisma&logoColor=white" alt="Prisma 6" />
  <img src="https://img.shields.io/badge/PostgreSQL-Database-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Android-APK-3DDC84?style=for-the-badge&logo=android&logoColor=000000" alt="Android APK" />
</p>

<p align="center">
  <a href="#download--install">Download &amp; Install</a> •
  <a href="#features">Features</a> •
  <a href="#monorepo-architecture">Architecture</a> •
  <a href="#tech-stack">Tech Stack</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#testing--verification">Testing</a> •
  <a href="#building-the-android-apk">Android Build</a>
</p>

---

## Download & Install

### Option 1: Install Android App Directly (APK)

> **Package ID:** `com.kanoondeck.app` • **Current Version:** `1.1.0` (`versionCode 2`)

1. **Download the APK**: Grab `app-release.apk` from the repository's **Releases** page (or locate your built APK at `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`).
2. **Transfer & Open on Android**: Open the downloaded `.apk` file on your Android device via your browser or **Files** app.
3. **Allow Unknown Apps (first time only)**: If prompted by Android, tap **Settings → Allow from this source**, then tap **Install**.
4. **Launch**: Open **KanoonDeck** and either sign in or tap **Continue to App (Offline Mode)** to start managing cases immediately without a server.

#### Upgrading from a Previous Beta Version (Zero Data Loss)
- Installing the newer `v1.1.0` APK signed with the same keystore updates **in place** while keeping all local cases, clients, hearings, tasks, payments, and documents intact (including automatic `lexmate_db` → `kanoondeck_db` migration).
- If you are migrating from an APK built with a different signature or package name, go to **Settings → Extract Data (Full Backup)** in the old app to save a `.json` backup, install the new version, and restore via **Settings → Import Data (Restore Backup)**.

#### Install via ADB (Developer / Emulator)

```bash
adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

### Option 2: Run from Source with Expo Go

1. Install **Expo Go** on your Android or iOS device from the Play Store / App Store.
2. Clone the repository and install dependencies:
   ```bash
   git clone <your-repo-url>
   cd LexMate
   pnpm install
   ```
3. Start the mobile dev server:
   ```bash
   pnpm dev:mobile
   ```
4. Scan the terminal QR code with **Expo Go** (Android) or the Camera app (iOS), or press `a` to launch on a connected Android emulator.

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

<p>
  <img src="https://img.shields.io/badge/Expo-000020?style=flat-square&logo=expo&logoColor=white" alt="Expo" />
  <img src="https://img.shields.io/badge/React_Native-20232A?style=flat-square&logo=react&logoColor=61DAFB" alt="React Native" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Zustand-433E38?style=flat-square&logo=react&logoColor=white" alt="Zustand" />
  <img src="https://img.shields.io/badge/NestJS-E0234E?style=flat-square&logo=nestjs&logoColor=white" alt="NestJS" />
  <img src="https://img.shields.io/badge/Express-000000?style=flat-square&logo=express&logoColor=white" alt="Express" />
  <img src="https://img.shields.io/badge/Prisma-2D3748?style=flat-square&logo=prisma&logoColor=white" alt="Prisma" />
  <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/pnpm-F69220?style=flat-square&logo=pnpm&logoColor=white" alt="pnpm" />
  <img src="https://img.shields.io/badge/Turborepo-EF4444?style=flat-square&logo=turborepo&logoColor=white" alt="Turborepo" />
  <img src="https://img.shields.io/badge/ESLint-4B32C3?style=flat-square&logo=eslint&logoColor=white" alt="ESLint" />
  <img src="https://img.shields.io/badge/Prettier-F7B93E?style=flat-square&logo=prettier&logoColor=000000" alt="Prettier" />
</p>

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
