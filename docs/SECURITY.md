# Security and privacy release gates

The app stores grocery data locally and shares it only with explicitly paired devices on the same local network.

## Required before household release
- Replace any placeholder PIN hashing with a vetted password KDF and per-profile salt, or use a platform secure authentication mechanism.
- Do not treat a profile PIN as a globally shared account credential.
- Pair devices with a short-lived QR / one-time code exchange. The pairing secret must be generated with a cryptographically secure random generator.
- Authenticate every peer message and encrypt data in transit using a reviewed protocol / vetted library. Never trust a LAN peer based only on mDNS discovery.
- Validate message schema, size limits, protocol version, and replay/duplicate behavior.
- Do not accept arbitrary paths, executable payloads, or unbounded JSON snapshots.
- Store pairing secrets using platform secure storage.
- Keep deletion tombstones until peers have acknowledged them or a documented retention policy expires.
- Add tests for unauthorized peers, malformed messages, replay, duplicate records, simultaneous edits, clock skew, offline peers, and Wi-Fi changes.
- Review Android and iOS local-network permissions and disclose why local network access is needed.

## Prototype warning
The previously generated source starter used a non-cryptographic FNV-style PIN hash and unauthenticated TCP snapshot exchange. That implementation is not safe for release and must be replaced rather than shipped as-is.

## Data minimization
Do not collect analytics, location, contacts, advertising identifiers, or grocery data in a cloud service for the first release. Avoid logging item names, notes, PINs, or pairing secrets.
