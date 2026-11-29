# KanoonDeck - Project Memory

## 1. Project Memory

Project name: KanoonDeck (formerly LexMate)

Product type: Mobile-first legal practice management SaaS.

Primary users:
- Lawyers
- Advocates
- Associates
- Small/medium law firms
- Legal staff

Core promise:
A lawyer should be able to manage important practice workflows from one organized workspace.

## 2. Current Status

- Product concept defined.
- Core MVP feature set identified.
- Mobile UI direction created in Figma.
- Technology direction selected:
  - React Native
  - Expo
  - TypeScript
  - Expo Router
  - TanStack Query
  - Zustand
  - NestJS
  - PostgreSQL
  - Prisma
- Monorepo architecture selected.
- Feature/domain-based architecture selected.
- Multi-tenant SaaS foundation is part of the architecture.
- AI is planned as a backend-controlled capability.

## 3. Completed Tasks

- Defined the legal practice management product concept.
- Identified dashboard, cases, calendar, clients, documents, tasks, payments, notifications, and AI workflows.
- Designed mobile UI concepts including:
  - Dashboard
  - My Cases
  - Case Details
  - Calendar
  - Documents
  - Client Profile
  - AI Assistant
  - Case Timeline
- Created an initial technical architecture.
- Defined coding and security standards.
- Completed Phase 0: Project Reconnaissance report.
- Completed Phase 1: Monorepo Foundation:
  - Activated and configured pnpm (v12.6.0) workspaces (`pnpm-workspace.yaml`).
  - Configured Turborepo (`turbo.json`).
  - Established root and strict base TypeScript configuration (`tsconfig.base.json`).
  - Established ESLint 9 (flat config) and Prettier formatting rules.
  - Configured comprehensive `.gitignore` and initialized Git repository with initial commit.
  - Implemented standalone packages: `@lexmate/types`, `@lexmate/validation`, `@lexmate/config`, `@lexmate/shared`.
  - Configured application workspace stubs: `@lexmate/api`, `@lexmate/mobile`.
  - Verified package resolution, build, typecheck, lint, and formatting.
- Completed Phase 2: React Native Mobile Foundation:
  - Initialized Expo (SDK 52) application in `apps/mobile/` with TypeScript and Metro monorepo configuration.
  - Established Expo Router file-based routing architecture with route groups: `(auth)`, `(tabs)`, `cases`, `clients`, `calendar`, `documents`, `tasks`, `payments`, and `ai`.
  - Created minimalist non-visual route shells across all screen entry points.
  - Configured TanStack Query `QueryClient` and `QueryClientProvider`.
  - Configured Zustand `useAuthStore` with token persistence.
  - Implemented `SecureStorage` layer wrapping `expo-secure-store` with web/testing fallback.
  - Implemented typed `apiClient` with base URL resolution, parameter serialization, and automatic Bearer token injection.
  - Verified app configuration (`expo config`), Turbo build, strict typechecking, and ESLint.
- Completed Phase 3: Backend Foundation (NestJS, Prisma, Supabase PostgreSQL):
  - Initialized modular NestJS application in `apps/api/` strictly adhering to `architecture.md`.
  - Connected to dedicated Supabase PostgreSQL project (`povurbmospbhcdvjslyr`).
  - Configured Prisma schema (`apps/api/prisma/schema.prisma`) with domain entities (Organization, User, Client, Case, Hearing, Document, Task, Payment, TimelineEvent, AuditLog) with tenant-isolation relations.
  - Successfully synced database schema to Supabase PostgreSQL, creating all 10 tables.
  - Configured `PrismaService` lifecycle hooks and global `PrismaModule`.
  - Configured Zod-based environment validation (`validateEnv`), global `/api/v1` versioning, `ValidationPipe`, `HttpExceptionFilter`, `LoggingInterceptor`, and `TransformInterceptor`.
  - Implemented health check endpoint (`/api/v1/health`) performing live database ping verification.
  - Scaffolded all 12 modular domain modules: `auth`, `users`, `organizations`, `cases`, `clients`, `hearings`, `documents`, `tasks`, `payments`, `notifications`, `ai`, and `audit`.
  - Verified API server startup, database connectivity, health probe, full Turbo build, strict typechecking, and ESLint.
- Completed Phase 4: Database and Authentication:
  - Enhanced Prisma schema with active `Session` tracking (`sessions` table) and user status lifecycle (`isActive` flag).
  - Pushed updated schema to live Supabase PostgreSQL database and regenerated Prisma Client.
  - Implemented multi-tenancy from the ground up: every protected resource is strictly scoped to an `organizationId`.
  - Implemented fine-grained Role/Permissions foundation:
    - Defined `Permission` enum across domain boundaries (Organization, Users, Cases, Clients, Hearings, Documents, Tasks, Payments, Audit).
    - Established `ROLE_PERMISSIONS` hierarchy mapping roles (`ADMIN`, `LAWYER`, `ASSOCIATE`, `STAFF`) to specific permissions.
    - Implemented `RolesGuard`, `PermissionsGuard`, and `TenantGuard` to enforce server-side authorization.
    - Added `@Roles(...)`, `@RequirePermissions(...)`, `@CurrentTenant()`, and `@CurrentUser()` decorators.
  - Implemented session-backed authentication flow:
    - User/organization registration (`POST /api/v1/auth/register`) creates tenant organization, admin user, initial audit log, and DB session.
    - Login (`POST /api/v1/auth/login`) with bcrypt verification, JWT access/refresh token generation, and DB session creation.
    - Refresh token rotation (`POST /api/v1/auth/refresh`) with database session validity/revocation checks and token rotation.
    - Session revocation on logout (`POST /api/v1/auth/logout`) with audit logging.
    - Authenticated profile endpoint (`GET /api/v1/auth/me`) returning user profile, organization, and resolved permissions.
  - Implemented Organization management module (`GET /organizations/current`, `PATCH /organizations/current` with Admin role protection).
  - Implemented User management module (`GET /users`, `GET /users/:id`, `POST /users`, `PATCH /users/:id` with tenant scoping and Admin role protection).
  - Implemented Audit foundation (`AuditService` & `AuditController` with `log` and `findLogs`, strict tenant isolation, and pagination).
  - Implemented input validation across all endpoints using `class-validator` DTOs and global `ValidationPipe`.
  - Enforced strict secret protection (password hashes never returned in any response, error messages sanitized).
  - Added comprehensive 11-step verification test suite (`apps/api/test/auth-and-authz.spec.ts`) validating authentication, validation, duplicate prevention, secret protection, multi-tenant isolation, RBAC, session revocation, and audit logging.
  - Verified full monorepo build (`pnpm build`), typecheck (`pnpm typecheck`), lint (`pnpm lint`), and format (`pnpm format:check`).

## 4. In Progress

Next implementation sequence:

1. [COMPLETED] Create monorepo.
2. [COMPLETED] Initialize React Native + Expo mobile application.
3. [COMPLETED] Initialize NestJS API.
4. [COMPLETED] Configure PostgreSQL and Prisma.
5. [COMPLETED] Establish authentication.
6. [COMPLETED] Implement shared types/validation packages.
7. [COMPLETED] Implement the mobile design system from Figma (tokens, UI components, 8 core screens, and authentication).
8. [COMPLETED] Implement navigation and app shell (bottom tabs, deep linking, query-string@7.1.3 fix for expo-router).
9. [COMPLETED] Implement Cases module (backend API & full data sync). — Phase 6
10. [COMPLETED] Implement Clients module (backend API & full data sync). — Phase 7
11. [COMPLETED] Implement Hearings/Calendar (backend API & full data sync). — Phase 7
12. [COMPLETED] Implement Documents (storage, signed URLs, upload/download & linking). — Phase 7
13. [COMPLETED] Implement Tasks (backend API, assignment, priorities & mobile screens). — Phase 7
14. [COMPLETED] Implement Payments (invoices, payment recording, summaries & mobile screens). — Phase 7
15. [COMPLETED] Implement Notifications (alerts model, reminder sync & mobile center). — Phase 7
16. Implement initial AI workflows.

## 5. Important Decisions

### Frontend
React Native + Expo + TypeScript.

### Backend
NestJS + TypeScript.

### Database
PostgreSQL + Prisma.

### Architecture
Monorepo with:
```text
apps/mobile
apps/api
packages/*
```

### State
- TanStack Query for server state.
- Zustand for app/UI state.
- React state for local component state.

### Documents
Store document metadata in PostgreSQL and document binaries in object storage.

### AI
AI requests must go through the backend. The mobile client must not contain provider secrets.

### Security
Authorization must be enforced server-side. Organization/tenant isolation is mandatory.

## 6. Agent Instructions

When working on KanoonDeck:
- Read this memory before making architectural decisions.
- Treat `prd.md` as the product requirements source.
- Treat `architecture.md` as the technical architecture source.
- Treat `rules.md` as the coding standards source.
- Treat `design.md` as the UI/UX source.
- Do not introduce a new technology when an existing approved technology already solves the requirement unless there is a documented reason.
- Preserve existing architecture unless a change is explicitly requested or a concrete technical problem requires it.
- Before implementing a new feature, identify its domain/module.
- Consider loading, empty, error, offline, authorization, and success states.
- Keep security and tenant isolation in mind for every backend feature.
- Prefer incremental, testable changes.
- Do not claim a feature is complete unless the implementation, validation, tests, and relevant states are addressed.

---

# Phase 6 Audit — Cases Feature (2026-09-26)

## Status
Implementation and automated validation complete. The Figma UI was reused as-is;
no screen was redesigned, reinterpreted, or replaced.

## Features Implemented
| # | Scope item | Where |
|---|---|---|
| 1 | Cases list | `app/(tabs)/cases.tsx` (API-backed, paginated, pull-to-refresh) |
| 2 | Case search | `SearchBar` + 350 ms debounce to `?search=` (title, caseNumber, caseType, court, client name) |
| 3 | Case filters | `FilterPills` to `?status=`; All / Ongoing / Completed / On Hold |
| 4 | Create Case | `app/cases/new.tsx` + `src/components/forms/CaseForm.tsx` |
| 5 | Case Details | `app/cases/[id].tsx` (Overview / Timeline / Documents / Tasks) |
| 6 | Edit Case | `app/cases/edit.tsx` (reuses `CaseForm` with `mode="edit"`) |
| 7 | Case status | Status pills map to the API enum; editable in both forms |
| 8 | Case metadata | caseType, caseNumber, court, judge, client, assigned lawyer, summary |
| 9 | Client association | org-scoped client picker; cross-tenant link blocked server-side |
| 10 | Court information | Court meta card and Case Summary row |
| 11 | Case number | List subtitle, hero line, details row, unique-per-org conflict handling |
| 12 | Next hearing | List card, meta card, details row; `null` clears it on edit |
| 13 | Case timeline | `hearings` + `timelineEvents` merged, date-desc, rendered with `ScheduleCard` |
| 14 | Case navigation | list -> detail -> edit -> back; list refetches via `useFocusEffect` |
| 15 | Empty/loading/error | Dedicated states on list, detail, create, and edit screens |

## API Endpoints Used
- `GET   /api/v1/cases` — list; `search`, `status`, `clientId`, `page`, `limit`, `sortBy`, `sortOrder`
- `GET   /api/v1/cases/:id` — detail (client, hearings, documents, tasks, timelineEvents, financials)
- `POST  /api/v1/cases` — create
- `PATCH /api/v1/cases/:id` — update
- `GET   /api/v1/clients` — client picker source
- `POST  /api/v1/clients` — inline add-client from the case form

Guarded by `JwtAuthGuard` + `PermissionsGuard` with `CASE_READ` / `CASE_CREATE` /
`CASE_UPDATE` and `CLIENT_READ` / `CLIENT_CREATE`.

## Database Changes
**None.** The existing `Case`, `Client`, `Hearing`, `Document`, `Task`,
`TimelineEvent`, and `Payment` models already supported every Phase 6
requirement, so no migration was generated and no schema was altered.

## Backend Files Changed
- `src/modules/cases/cases.service.ts` — org scoping, search, filters, sorting,
  pagination, detail aggregation, financials rollup, audit logging, Prisma error mapping
- `src/modules/cases/cases.controller.ts` — permission decorators, UUID param validation
- `src/modules/cases/dto/create-case.dto.ts` (new) — class-validator create DTO
- `src/modules/cases/dto/update-case.dto.ts` (new) — partial update DTO, `null` clears hearing date
- `src/modules/cases/dto/query-cases.dto.ts` (new) — typed list query
- `src/modules/clients/clients.service.ts`, `clients.controller.ts`, `dto/*` — client lookup for the picker
- `test/cases.http-spec.ts` (new) — 50-check acceptance suite
- `package.json` — added `test:cases`

## Mobile Files Changed
- `app/(tabs)/cases.tsx` — mock data removed; real API list, search, filters, states
- `app/cases/[id].tsx` — mock data removed; real detail, 4 tabs bound to API arrays
- `app/cases/new.tsx` — Phase 5 shell replaced with the wired create form
- `app/cases/edit.tsx` (new) — edit screen
- `app/cases/_layout.tsx` — registered the `edit` route
- `src/services/cases.service.ts` (new) — types, endpoints, Figma-to-API status mapping, formatters
- `src/services/clients.service.ts` (new) — client types and endpoints
- `src/components/forms/CaseForm.tsx` (new) — shared create/edit form
- `src/hooks/useClients.ts` (new) — client loading hook
- `src/lib/api-client.ts` — envelope unwrapping so services return domain shapes

## Tests Performed
- `pnpm run typecheck` (turbo, all 10 tasks) — **PASS**
- `pnpm run lint` (eslint) — **PASS**, zero violations
- `pnpm --filter @lexmate/api test` — **PASS**, 11/11 auth, RBAC, tenant-isolation checks
- `pnpm --filter @lexmate/api test:cases` — **PASS**, 50/50 checks across 12 groups
- `npx expo export --platform android` — **PASS**, 3.36 MB Hermes bundle
- Bundle artifacts and temp logs removed after the run

Tenant-isolation evidence from the suite: cross-tenant `GET /cases/:id` -> 403;
cross-tenant `PATCH /cases/:id` -> 403 with the record verified unchanged; linking
a foreign `clientId` -> 403 on both create and re-parent; duplicate case number
-> 409; invalid status and date -> 400; unauthenticated access -> 401.

## Android Verification
**Not performed in this session.** The automated suite and the Android bundle
check passed, but the on-device walkthrough (Expo Go on the physical Android
device) still needs to be run by a human. See "Requiring Human Review".

## Known Issues / Follow-ups
1. The "Add Document" button on Case Details navigates to the Documents shell,
   which is still a placeholder. This is pre-existing Phase 5 UI and was
   intentionally not built out in Phase 6.
2. The "Share Case Summary" action in the overflow menu is still a no-op, as it
   was in Phase 5.
3. The list requests `limit: 50` with no infinite scroll. Adequate for Phase 6;
   a `meta.totalPages`-driven paginator is a later-phase concern.
4. `nextHearingDate` is entered as a `YYYY-MM-DD` text field to match the
   existing Figma form. A native date picker would be better UX but is a UI
   addition, so it was left out of this phase.
5. `CaseWritePayload` does not expose `assignedLawyerId`; lawyer assignment is
   read-only because the Phase 5 form has no lawyer picker.
6. The detail screen renders `hearings` and `timelineEvents` in one merged,
   date-sorted Timeline list. If product wants them separated, that is a small,
   isolated change to `buildTimeline`.

## Requiring Human Review
1. **On-device Android run** of the end-to-end flow: login -> dashboard -> cases
   -> create -> list -> detail -> edit -> persist -> search -> filter -> logout
   -> login -> data still present.
2. **Confirm the mobile API base URL** in `apps/mobile/.env` points at a host
   reachable from the physical device, not `localhost`.
3. **Figma fidelity check** on a real device: the screens were wired to live
   data with no layout changes, but dynamic values (long case titles, long court
   names, many timeline entries) were never visually confirmed against Figma.
4. **Status label wording**: the "On Hold" pill maps to the API's `PENDING`.
   Confirm this matches product intent before `PENDING` is reused elsewhere.

## Phase 7 Not Started
Calendar, Documents, Payments, AI, and Notifications remain untouched as
instructed.

---

# Recent Updates (2026-11-28 to 2026-11-29)

## Rebrand: LexMate -> KanoonDeck
- Renamed root package (`kanoondeck@0.1.0`), workspace packages (`@kanoondeck/api`, `@kanoondeck/mobile`, `@kanoondeck/types`), Expo config (`app.json` name/slug/scheme/bundle/package), mobile `.env`, UI copy, storage keys (`kanoondeck_*`), and API service/log labels to **KanoonDeck**.
- Updated primary PostgreSQL practice user email from `advocate@lexmate.app` to `advocate@kanoondeck.app`.

## UI, Theme & Date Scheme
- **Obsidian Dark Mode**: Implemented full Light/Dark/System theme switching (`useTheme`, `WeakMap`-cached `useThemedStyles`, Settings theme picker).
- **DD/MM/YYYY Date Scheme**: Centralized `formatDateDDMMYYYY`, `isoToDisplayDate`, `parseDisplayDateToIso`, `getLocalTodayIso`, `getLocalTodayDisplay`, and `normalizeHearingIso` in `apps/mobile/src/utils/date.ts` across all displays, forms, and validation while storing ISO timestamps in API/DB.
- **Navigation & Form Fixes**:
  - Automatic year-based `YYYY-NNN` case numbering (`GET /cases/next-number`, `computeNextSequentialCaseNumber`).
  - Fixed Case Summary multiline text overlap (`AppTextInput` + `CaseForm`).
  - Removed "Practice Overview" above Home user name and Practice/Role fields from Profile.
  - Added 12-year browsing (`MonthlyCalendarModal`) and `ActionSheetModal` replacing >3-button `Alert.alert` menus on Android.
  - Configured Metro `watchFolders` in `apps/mobile/metro.config.js` to avoid watching unrelated root folders.

## Bidirectional Sync & Case Deletion
- **API (`apps/api`)**:
  - `POST /cases` returns created `hearings` and schedules `HEARING_REMINDER` notifications.
  - `PATCH /cases/:id` syncs `nextHearingDate` updates/clears with the linked `SCHEDULED` Calendar hearing.
  - `PATCH /hearings/:id` and `DELETE /hearings/:id` recompute parent `Case.nextHearingDate`.
  - Added `DELETE /cases/:id` (`Permission.CASE_DELETE`).
- **Mobile (`apps/mobile`)**:
  - Updated `sync-engine.ts`, `cases.service.ts`, and `hearings.service.ts` to persist synced hearings, support `casesService.remove`, filter in-flight `DELETE` outbox ops, and prune orphaned local auto-hearings.
  - Fixed `buildWeekDays` (`length: 6` -> `length: 7`) in `app/(tabs)/calendar.tsx` so Sundays appear and query properly, and removed duplicate hearing synthesis in `local-hydrator.ts`.
  - Verified on `Pixel_10` Android emulator and automated API suites (`auth-and-authz.spec.ts` 11/11, `cases.http-spec.ts` 61/61).

