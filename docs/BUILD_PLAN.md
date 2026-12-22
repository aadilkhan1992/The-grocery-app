# Expo / EAS build plan

## Target
- Expo SDK project with prebuild support for the native LAN discovery / transport modules.
- EAS cloud build for Android APK first.
- iOS build configuration prepared separately; physical-device installation needs Apple signing credentials.

## Android test APK
1. Install dependencies and validate the Expo SDK / React Native version matrix.
2. Add app identifiers, Android network permissions, and native config plugins as required by the chosen discovery / transport packages.
3. Configure an EAS build profile with Android `buildType: "apk"`.
4. Run type checking and automated tests before invoking EAS.
5. Build in EAS and inspect build logs / artifact before sharing an install link.

## iOS
- Add the local-network usage description and the exact Bonjour service types used by the implementation.
- Test on physical devices; simulators do not validate LAN discovery behavior.
- TestFlight / normal physical-device distribution requires Apple signing credentials and Apple Developer Program membership.

## Secrets
- Never commit Expo tokens, signing credentials, pairing secrets, or private keys.
- If GitHub Actions is used to trigger EAS, store the Expo token as a repository Actions secret. The user should create and add that secret in GitHub; it must not be pasted into chat.

## Release gate
A successful cloud build alone does not mean the LAN sync is secure or correct. Do not label the app production-ready until two-device pairing, authenticated sync, offline conflict handling, cleanup, and battery behavior have been tested on physical Android and iOS devices.
