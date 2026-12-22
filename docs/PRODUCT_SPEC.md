# Product specification

## Core experience
1. A user creates a local profile and signs in on that device.
2. The home screen shows grocery items grouped by store.
3. Add-item fields: item name (required), store (required; free-form with common suggestions), quantity (optional), note (optional).
4. Each row shows who added it, its quantity/note when present, and a purchased checkbox.
5. Purchased rows are visually struck through and moved below unpurchased rows within their store.
6. Users can see local household profiles and which profile contributed an item.

## Household sharing
- No cloud grocery database and no primary/host phone.
- Devices discover one another only on the same trusted Wi-Fi/LAN.
- Pairing is explicit. A device must not accept list data from an arbitrary device merely because it is on the same network.
- Each device keeps a local database and can continue working offline.
- Sync resumes when peers are available and the app is foregrounded.
- The interface must show sync state (local only / connected / last synced / needs attention).

## Purchased-item cleanup
The user requirement is to clear purchased items at midnight. iOS and Android do not guarantee exact-time background execution. Therefore the app should:
- run cleanup on app launch and foreground;
- schedule a best-effort platform task where practical;
- retain deletion markers long enough for offline peers to receive removals;
- clearly document that cleanup may happen after midnight if the OS suspends the app.

## Battery and performance
- No rapid polling loop.
- Use event-driven local database updates.
- Use bounded discovery/retry intervals and stop listeners when the app is inactive.
- Avoid periodic full-list sync when there are no changes.

## Non-goals for first release
- Cloud accounts, remote access over the internet, shopping checkout, retailer API integration, price scraping, or background tracking.
- A guarantee of instant sync while the app is closed or the phone is asleep.
