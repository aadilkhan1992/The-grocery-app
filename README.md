# Smart Grocery

A local-first grocery list app for Android and iOS.

## First app increment

The repository now contains an Expo React Native application with:
- Local device profiles and profile switching.
- Grocery items with store, quantity, and optional note.
- Lists grouped by store (including Walmart, Costco, and Amazon suggestions).
- Purchased checkboxes, strike-through styling, and purchased items sorted below active items.
- Local persistence on the phone.
- Purchased-item cleanup after midnight when the app is next opened or returns to the foreground.

## Important current limitations

This is an **initial local-only app increment**, not yet the complete household-sharing product:
- Profiles and grocery data exist only on the current device.
- Secure peer-to-peer Wi-Fi pairing and device sync are not implemented or enabled. Another phone will not see this list.
- Exact midnight cleanup is not guaranteed by Android or iOS. Cleanup runs on launch/foreground after midnight.
- This code has been committed but has not yet been dependency-installed, type-checked, tested on a physical phone, or cloud-built. Do not treat it as a verified installable APK yet.

The next engineering milestone is to validate the Expo dependency matrix and build an Android preview APK. After that, implement and physically test authenticated, encrypted peer pairing and sync before calling household sharing complete.

## Build configuration

- Expo SDK 58 stable line.
- EAS preview profile produces an Android APK (buildType: apk).
- Android application ID: com.aadilkhan.smartgrocery.
- iOS bundle ID: com.aadilkhan.smartgrocery.

To build after the EAS project is initialized and the Expo CLI is authenticated:

```bash
npx eas-cli build --platform android --profile preview
```

A normal iPhone installation / TestFlight distribution requires Apple signing credentials; TestFlight distribution requires Apple Developer Program membership.

## Privacy

The app does not send grocery data to a hosted database. The current increment stores the list on the device using AsyncStorage. Do not put Expo tokens, signing credentials, pairing secrets, or private keys in this repository.
