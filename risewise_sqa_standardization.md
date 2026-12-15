# GreenGuard SQA and Standardization Rules

These project rules replace the RiseWise-specific content in the downloaded
standardization document. GreenGuard is an Expo/React Native waste reporting and
AI waste classification app for MENRO Buug, Philippines.

## Stack and architecture

- Expo SDK 58, React Native 0.88, React 19, TypeScript, Expo Router. Confirm
  versions from `package.json`, `package-lock.json`, and installed dependencies.
- Screens/routes live in `app/`; reusable UI includes `components/`;
  scanner/network logic is in `utils/wasteScanner.ts`; offline report syncing is in
  `utils/offlineSync.ts`; Firebase setup is in `firebase.ts`.
- Read `AGENTS.md` and relevant existing code before editing. It currently cites
  Expo docs v57 although the project declares Expo 58. Resolve the docs version
  from the lockfile/installed SDK and use matching official Expo documentation for
  Expo or native changes.
- Do not assume Flutter, Dart, `lib/`, `easy_localization`, or RiseWise modules.

## Code quality and security

- Keep TypeScript types precise, handle asynchronous failures, and avoid
  fire-and-forget promises that can cause unhandled rejections.
- Do not add secrets to source control. Never inspect or print `.env.local`, API
  keys, authorization headers, keystores, or signing credentials.
- `EXPO_PUBLIC_*` values are part of the client app bundle and are not secret.
  For public production distribution, prefer a secured server-side AI proxy.
- Avoid logging report content, image payloads, or credentials. Use existing
  logging patterns and remove temporary debug output before completion.

## AI waste scanner

- Keep scanner UI (`components/WasteScannerModal.tsx`) and scan logic
  (`utils/wasteScanner.ts`) aligned on result types and error states.
- Preserve `General`, `Mixed`, `Hazardous`, and `Clinical` categories, daily quota
  behavior, safety warnings, and manual category/report fallback.
- Handle denied camera/gallery permission, picker cancellation, unusable image,
  malformed AI output, missing configuration, offline state, timeout, rate limit,
  and server errors without crashing.
- Check installed Expo image packages and SDK-matched docs before changing image
  processing. Do not assume an uninstalled native module exists.
- Never let AI classification replace the user's ability to manually file a report.

## Reporting, Firebase, and offline sync

- Trace Firestore report fields across report submission, dashboard, announcements,
  and “my reports” before changing the schema.
- Preserve the AsyncStorage offline outbox and retry unsynced reports after partial
  failure. Guard against duplicate submissions.
- Keep identity initialization and `uidReady` handling intact unless the requested
  fix specifically changes auth behavior.
- Bound remote operations where appropriate and show clear retry/fallback states.

## UI, permissions, and platform behavior

- Follow existing GreenGuard components, theme, and screen styling. Avoid large
  visual changes during a focused bug fix.
- Explain camera, gallery, location, or notification permissions in context and
  handle denial and platform-specific behavior.
- Maintain readable layouts, touchable controls, loading/error feedback, and a
  usable report path when network or AI services fail.
- The project UI is primarily English today. Do not add a localization framework
  or claim translation parity without being asked.

## Android crash and EAS debugging

- Separate install failures, native startup crashes, JavaScript runtime errors,
  and API failures. Capture device Android version, build profile, reproduction
  steps, and logcat output around the failure.
- Android package: `com.greenguard.app`. EAS project ID is configured in
  `app.json`; internal APK profile is `preview` in `eas.json`.
- A successful cloud build does not establish that runtime launch works. Review
  EAS build logs and device logs (`FATAL EXCEPTION`, `AndroidRuntime`, React Native
  startup errors) before deciding on a fix.
- A native package, permission, config plugin, or SDK change requires a new native
  build; reloading JavaScript cannot change an existing installed APK.

## Verification

Run checks that fit the code changed, and report only checks actually run. The
package currently provides `npm run lint`; TypeScript and Expo diagnostics can be
run when appropriate:

```bash
npm run lint
npx tsc --noEmit
npx expo-doctor
npx expo install --check
```

There is no `test` script in `package.json`; do not require or claim a nonexistent
test suite. Do not run Flutter tooling. Do not launch a remote EAS build or submit a
release unless the user requests it.
