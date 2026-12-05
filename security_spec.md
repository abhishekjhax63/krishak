# KRISHAK Security Specification

This document describes the deployed architecture and its current trust boundaries. Firestore policy, Supabase API authorization, third-party AI configuration, and device permissions are separate controls; none should be treated as a substitute for another.

## Authentication and Firestore

- Firebase Authentication provides email/password and Google sign-in. Email/password sign-up sends a verification email. The app creates a cloud profile for verified users; demo and offline state is handled separately.
- `firestore.rules` is the canonical Cloud Firestore policy. It defaults to deny and scopes reads to the signed-in owner or an admin. Most user-data creates and updates require a verified email, owner identity is bound to the Firebase UID, and updates cannot transfer ownership.
- User profiles expose email only to that profile's owner or an admin. Admin privileges are granted by a verified allowlisted email or an existing `/admins/{uid}` record; changes to admin records require an existing admin.
- Farm and boundary schemas include the app's current bounded provenance, farmer-confirmation, GPS-accuracy, perimeter, notes, monitoring, and alert-preference fields. GPS or manually drawn geometry is not proof of legal ownership.
- `firestore.rules.test.ts` contains static source-contract tests. It does not execute the rules in the Firebase Emulator, so emulator-based allow/deny tests remain a separate verification gap.
- The Firebase web config in `firebase-applet-config.json` is required by `src/services/firebase.ts`. Its web API key identifies the Firebase app; it is not a server credential. Restrict it to the expected Firebase APIs and production domains in Google Cloud/Firebase settings.

## Supabase API Trust Boundary

- Supabase/Postgres is an additional server-side integration; the current frontend's primary auth and persistence adapters still use Firebase Auth and Cloud Firestore.
- `/api/db/*` uses `SUPABASE_URL` and `SUPABASE_SECRET_KEY` on the server. The secret key must never be placed in frontend code, `metadata.json`, or committed environment files.
- **Current limitation:** these database routes accept caller-supplied `ownerId` or `userId` values and do not verify a Firebase ID token. The service-role key bypasses Supabase Row Level Security, so query filters are not an authentication boundary. A caller may be able to read or modify another user's Supabase rows by supplying that user's identifier.
- Do not treat these routes as protecting user data until they verify the Firebase bearer token, derive the user identity from the verified token, and reject mismatched record owners. Supabase RLS remains useful for direct anon/authenticated roles but does not constrain service-role requests.

## Gemini and External Services

- Gemini requests are made from the server using `GEMINI_API_KEY` or `GOOGLE_API_KEY`. Keep the key in the hosting provider's server-side environment settings. The browser must not receive it. If the key is absent or rejected, AI endpoints report an unavailable/error state and deterministic voice-command handling remains available where supported.
- Weather requests are proxied to Open-Meteo using supplied farm/device coordinates. The server does not need a Gemini key for weather. Mandi data availability depends on the server-side `DATA_GOV_API_KEY`; missing credentials must be shown as unavailable rather than replaced by invented prices.
- Do not log provider credentials or raw authorization headers. Avoid logging precise location, voice audio, or other personal data unless a documented operational need and retention policy exist.

## Location and Microphone

- Geolocation and microphone access are optional browser permissions and require HTTPS (or localhost). Users may skip or deny setup and can use supported non-GPS/non-voice paths.
- GPS is used to locate the device/farm and provide local weather or assist boundary capture. Coordinates may be sent to the weather proxy and saved as farm center/boundary data in the user's Firestore records.
- KRISHAK does not create legal property boundaries from a GPS fix. A farmer must draw, walk, import, or otherwise review and confirm boundary geometry; provenance and confirmation are stored separately.
- The one-time permission screen opens a short microphone stream only to request permission and immediately stops its tracks. The voice assistant opens microphone capture only during an active voice interaction and releases its stream when the interaction stops or ends. Voice/audio may be sent to configured server transcription/AI endpoints; permission does not imply continuous recording.

## Security Regression Cases

The Firestore rules and tests should continue to enforce these cases:

1. Unauthenticated reads and writes fail through the default-deny rule.
2. A user cannot create another user's profile, self-assign an admin role, or escalate their role.
3. A farm write with an owner ID other than `request.auth.uid` fails; an update cannot change its owner.
4. An unknown farm field, oversized note, invalid provenance value, or out-of-range GPS accuracy fails.
5. A farm boundary cannot be written by a different owner or without an existing farm owned by the caller.
6. A non-admin cannot read another user's profile or change immutable alert content.
7. A reviewed expert review cannot be modified by a non-admin.

These cases describe Firestore only. They do not mitigate the Supabase route limitation above.
