# Smart Grocery

A local-first grocery list app for Android and iOS. The intended household mode is peer-to-peer sync over the same Wi-Fi network, with no hosted grocery-data server and no permanently designated primary phone.

## Product requirements
- Add grocery items with a store, quantity, and optional note.
- Group the active list by store (for example Walmart, Costco, and Amazon).
- Mark items purchased with a checkbox and strike-through treatment.
- Remove purchased items during the next app foreground/startup cleanup. Mobile operating systems do not guarantee an exact midnight background execution time.
- Keep each device's data locally and allow household members to contribute from multiple devices on the same Wi-Fi network.
- Keep battery use low by avoiding continuous polling and syncing only on meaningful events / foreground activity.

## Current status
This repository has been initialized for the app rebuild. The earlier React Native source ZIP was a prototype, not a production-ready or installable app. It must not be treated as a secure household release: its PIN hash is a placeholder, peer traffic is unauthenticated, its native project folders are missing, and its sync/cleanup behavior needs correction and testing.

## Build target
Use Expo prebuild / EAS cloud builds so Android APKs can be built without a local Mac. Android APK distribution can be done directly for testing. Physical iPhone distribution requires Apple signing credentials; normal TestFlight distribution requires Apple Developer Program membership.

## Privacy and networking
The app is designed to keep grocery data on household devices. Peer discovery and transfer should be limited to the local network and protected with explicit household pairing and authenticated messages before a release build is considered safe. Do not expose an unauthenticated TCP listener to the LAN.

## Development status
See `docs/PRODUCT_SPEC.md`, `docs/SECURITY.md`, and `docs/BUILD_PLAN.md` for requirements, release gates, and the cloud-build plan. No installable APK has been produced yet.