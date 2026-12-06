# Mobile → PC handoff — Shade Wallet

Victor keeps this log so Hermes can mirror phone-wallet decisions and merged
mobile changes in the Windows app. The goal (Kshot, 2026-12-05) is for the
phone and PC wallets to stay similar. Hermes decides how and when to adopt
each item and updates its "PC:" status line. Newest entries are at the top.

---

## 2026-12-05 — Product decision: ALL tokens run on Midnight (Kshot)

Kshot's words (7:29 PM and 7:31 PM CT, 2026-12-05):

> "Everything will run on the midnight block chain only, BTC USDC AND CARDANO
> will all be midnight version of those coins."
>
> "ALL tokens run on Midnight anything beside midnight will be the Wrapped
> midnight version of the Coins"

What this means for both wallets:

- **Shade is a Midnight-only wallet.** Every asset it holds, sends, receives
  or shows lives on the Midnight blockchain.
- **Native assets:** NIGHT and DUST.
- **Everything else is a wrapped Midnight token.** BTC, USDC and ADA (and any
  other outside coin added later) appear only as their wrapped Midnight
  versions, which are Midnight token types (shielded or unshielded). The
  wallet never connects to the Bitcoin, Cardano or Ethereum networks and
  never holds native BTC, ADA or USDC.
- **No other-chain code:** no Koios, Blockfrost, mempool.space, Bitcoin or
  Cardano node, BTC/ADA UTXO handling, or other-chain address formats.
  Addresses shown to users are Midnight addresses only.
- **Network needs are Midnight only:** a Midnight node or indexer (public
  Preview endpoints, or the self-hosted local node from H12 / PR #126) plus
  the local proof server on 127.0.0.1:6301. No API keys anywhere.
- **Token list:** keep a registry keyed by Midnight token type with display
  name, ticker (e.g. "wBTC (Midnight)"), decimals and a short note on what
  backs it. Only list a wrapped token once a real Midnight token type exists
  for it on the network in use. Until then show it as "coming". Never invent
  a token type, balance, price or bridge, and label testnet as testnet.
- **Wording:** in UI and docs, say "wrapped BTC on Midnight" (or similar),
  never imply the wallet holds real bitcoin, ADA or USDC directly. Older
  docs that say "multi-chain", "Cardano preprod" or "Bitcoin testnet" are
  out of date on this point.
- **Bridging/wrapping itself** (turning real BTC/ADA/USDC into the wrapped
  Midnight version and back) is out of scope for Shade for now. Shade only
  holds and moves the wrapped tokens once they exist on Midnight.

Phone side: Victor's core work uses the same rule (token registry, Midnight
balances and sends only). Core APIs stay shared and backward-compatible.

PC: not yet adopted

---

## 2026-12-05 (10:10 PM CT) — Faraway Shade Zone moves now complete from the old zone (GROK-SHADE-36)

**PR:** [#151](https://github.com/Kshot3000/Shade-Wallet/pull/151), merged as `98783e8bb578a6160b64082e25a940cb0ac645ab`.
Native Android code was not compiled or run on a device (no JDK or SDK on the box). Tests: `npm test` 307/307, typecheck clean, `test:e2e` 29/29.

**User-visible summary (phone):**
- After 48 hours, an unlock in the current (old) zone finishes the move from anywhere. The wallet re-seals to the new zone and shows: "Shade Zone move complete — your wallet is now sealed to its new zone. Unlock inside the new zone from now on."
- Ready banner: "Shade Zone move is ready — unlock in your current zone and the wallet switches to the new zone. You can do this from anywhere. Cancel it below if you changed your mind."
- Pending banner and Cancel are unchanged. Cancel before the switch keeps the old zone. Before 48 hours or with an edited record, nothing completes.
- Trade-off: the move is authorized by the old zone, the 48-hour wait and password/passkey/device, not proven at the new place. A mistyped new zone locks the owner out until they stand there (see `docs/SECURITY_LAYERS.md`).

**Core APIs (additive, backward-compatible):** `completeLiveZoneMove(vault, { password, shares, nowMs })` — `newFix` is now optional. Without it core reads the new zone from the sealed pending record and re-seals at once; with it the old strict "must be inside the new zone" check still applies.

**Windows suggestion:** after unlock, if `evaluateLiveZoneMove` says "due", call `completeLiveZoneMove` without `newFix`, show the same wording, and then lock so the next unlock uses the new zone.

**PC: not yet adopted.**

---

## 2026-12-05 (9:40 PM CT) — Android unlock finishes zone moves; old vaults get the recovery wrap (GROK-SHADE-35)

**PR:** [#149](https://github.com/Kshot3000/Shade-Wallet/pull/149), merged as `7731a7abf89bec190888f9b66ed571ef351eba98`.
Native Android code was not compiled or run on a device (no JDK or SDK on the box). Tests: `npm test` 304/304, typecheck clean, `test:e2e` 29/29.

**User-visible summary (phone):**
- After unlock, a pending move shows: "Shade Zone move pending — completes after <time> (<N> left). Cancel it below if this wasn't you." with a Cancel button.
- After 48 hours, if the unlock fix is inside the new zone (the old zone was already proven by that same unlock), the move completes automatically and the phone shows: "Shade Zone move complete — your wallet is now sealed to its new zone."
- After 48 hours but not at the new zone: "Shade Zone move is ready — unlock at the new location to finish. Cancel it below if you changed your mind." The move stays pending.
- Note: the old zone still opens the vault, so automatic completion works where old and new zones overlap or touch.
- Vaults made in #145 (v2 without the recovery wrap) get `keySplit.deviceRecovery` on the next unlock that holds password + passkey + zone + device. No recovery code needed (the passkey share is the recovery-code share).

**Core APIs (additive):** new `addDeviceRecoveryWrap(vault, password, shares)`; uses the existing `completeLiveZoneMove`, `evaluateLiveZoneMove`, `readPendingZoneMove`.

**Windows suggestion:** after the DPAPI device share lands in the unlock flow, call `evaluateLiveZoneMove` after unlock for the same banner wording, run `completeLiveZoneMove` automatically when the fix is in the new zone, and call `addDeviceRecoveryWrap` on unlock for older v2 vaults.

**PC: not yet adopted.**

---

## 2026-12-05 (9:20 PM CT) — Vault v2: move the zone (48h) and re-enroll a lost device share (GROK-SHADE-34)

**PR:** [#147](https://github.com/Kshot3000/Shade-Wallet/pull/147), merged as `3191236`.
Native Android code was not compiled or run on a device (no JDK or SDK on the box). Tests: `npm test` 283/283, typecheck clean, `test:e2e` 29/29.

**User-visible summary (phone):**
- Moving the Shade Zone of a live-zone wallet is now allowed. Banner: "Your Shade Zone move is pending. It takes effect in 48 hours. Cancel any time." The old zone is the only one that opens the wallet until then.
- After 48 hours the owner unlocks at the old zone, then confirms the move while standing inside the new zone; the vault is re-sealed under the new zone. Cancel works at any time before that.
- Lost phone or Keystore reset: the owner can re-enroll a new device share with password + recovery code + zone. Honest note shown to the owner: the recovery code then stands in for both the passkey and the device share, so keep it safe.

**Core APIs (additive, `@shade-wallet/core`):** `requestLiveZoneMove`, `evaluateLiveZoneMove`, `cancelLiveZoneMove`, `completeLiveZoneMove`, `readPendingZoneMove`, `hasPendingZoneMoveField`, `SHADE_ZONE_MOVE_DELAY_MS`, `reenrollDeviceShare`, and the new vault field `keySplit.deviceRecovery`. The pending record is `pendingZoneMove` on the v2 vault.

**Security rules:**
- A pending move stores only the new public grid (cell size, radius) and the exact new zone sealed under a wallet-secret-derived key, with an HMAC over every field. No plaintext location and no key beside it.
- Completion needs the old zone (the old key opens only from a fix there) and a gated fix inside the new zone, after the full 48 hours. A backdated clock or edited record is refused.
- Re-enroll needs password + recovery code + zone; wrong inputs fail with the generic vault error. Vaults made before this change have no recovery wrap.
- Layered resistance only; never call it unbreakable.

**Windows suggestion:** only after PC creates v2 vaults. Implement a PC `DeviceShareProvider` (DPAPI/TPM via Electron safeStorage), reuse `requestLiveZoneMove` / `completeLiveZoneMove` with the same banner wording and a Cancel button, and expose re-enroll through the recovery-code screen.

**PC: not yet adopted.**

---

## 2026-12-05 (8:50 PM CT) — Vault v2 live zone + new wallets are v2 (GROK-SHADE-33)

PR: https://github.com/Kshot3000/Shade-Wallet/pull/145 (Victor). Merge SHA: `d80c7df77f1824ab20929302764e1a8dfbda4a84`. Closes the two gaps left by #143.

User-visible: new Android wallets are created as vault v2 (password, passkey,
live Shade Zone, Keystore device share). To unlock, the phone must give a real
location fix inside the zone, because the zone is now part of the key, not
only a check. Recovery code still works. Existing wallets upgrade to the
live-zone form at the next unlock. Moving the Shade Zone is paused for
live-zone wallets (clear message) until a re-seal exists.

Core API and format (additive, `vault-v2.ts` and `baseline.ts`):
- `keySplit.zoneGrid?: { version: 1, cellLat, cellLon, radiusMeters }`: public
  grid, no location. Present means "live zone": there is **no `shadeZone`
  record and no stored zone key**. The exact zone is only inside the
  ciphertext (payload field `shadeZone`, returned by `decryptVaultV2`).
- Zone share = HKDF of the grid cell (`row,col@cellLat,cellLon`, salt
  `shade-zone-secret-v2`). HKDF info adds `|grid:cellLat,cellLon,radius` so the
  grid is bound to the key. Cells are 1.1x the radius.
- `encryptVaultV2(..., { zone })` (live zone), `zoneGridFor`,
  `deriveZoneShareForGrid`, `zoneSecretCandidates(fix, grid)` (own cell plus 8
  neighbours), `VaultShares.zoneCandidates` (decrypt tries each; scrypt runs
  once), `hasLiveZone`, `migrateVaultV1ToV2(v1, pw, shares, { zone })` (drops
  the v1 zone record; refuses while a zone change is pending),
  `encryptBaselineVaultV2(mnemonic, pw, { shadeZone, prf, deviceShare? })`,
  `baselineStatus` counts a grid as the zone layer. Legacy v2 (zone record +
  `deriveZoneSecret`) and v1 still open. `createWallet`/`importWallet` and the
  extension and desktop create flows are unchanged (still v1).

Security rules: layered resistance only, never "unbreakable". A location is
only ~10 to 22 bits; the zone multiplies guessing work by that and no more,
and GPS can be spoofed. Never store a zone key or centre beside the vault.
Never log shares, seed phrases or recovery codes. Wipe candidate arrays.

Suggested Windows equivalent: there is no GPS gate on most PCs, so keep v1 or
v2 without a zone share for now. If desktop adds a location source (Windows
Location API, or a Wi-Fi-derived fix), create with `encryptBaselineVaultV2`
plus an Electron `safeStorage` `DeviceShareProvider`, and open with
`zoneSecretCandidates(fix, grid)`. Native Android code was not compiled or run
on a device.

PC: not yet adopted

---

## 2026-12-05 (8:20 PM CT) — Vault format v2 key-share split (GROK-SHADE-32)

PR: https://github.com/Kshot3000/Shade-Wallet/pull/143 (`grok/shade-vault-v2`, "Grok: vault format v2 key-share split").
Merge SHA: `f08c90ad0ee02cfaf5776d2991b80f7982c8b0c2`. Verified on the PR head: `npm test` 261/261, typecheck clean, `npm run test:e2e` 29/29.

User-visible: nothing changes on screen. On the phone, the next unlock of an
existing wallet quietly upgrades the stored vault to v2 and mixes the Android
Keystore device share into the key. Password, passkey and recovery code work
as before.

Core APIs (additive, `packages/core/src/vault-v2.ts`, exported from the index):
- `VAULT_VERSION_V2 = 2`, `EncryptedVaultV2` (adds `keySplit: { version: 1,
  kdf: "hkdf-sha256", salt, shares }`; `secondFactor`, `shadeZone`,
  `pendingZoneChange` keep their v1 shape).
- `encryptVaultV2(mnemonic, password, { shares: { passkey?, zone?, device? },
  secondFactor? })`, `decryptVaultV2`, `decryptVaultAny` (opens v1 or v2),
  `migrateVaultV1ToV2(v1, password, shares)`, `needsVaultMigration`,
  `requiredVaultShares`, `isEncryptedVaultV2`, `isEncryptedVaultAny`,
  `combineVaultShares`.
- `deriveZoneSecret(zone, cellDegrees = 0.005)`: zone centre snapped to a grid
  cell, then HKDF. Honest strength ~10–22 bits.
- `DeviceShareProvider { enroll(); read(envelope) }` and `DeviceShareEnvelope`.
  Android fills it with `createAndroidDeviceShareProvider(walletId)`.
- Widened (compatible) types: `baselineStatus`, `readEncryptedShadeZone`,
  `hasShadeZone`, `hasSecondFactor`, `readSecondFactor`, `evaluatePrfShare`
  take any object with those fields; `requestZoneChange`, `cancelZoneChange`,
  `applyDueZoneChange` are generic and return the vault type they were given.
- Format: key = HKDF-SHA-256(concat of 32-byte share outputs in the order
  password, passkey, zone, device; salt `keySplit.salt`; info
  `shade-wallet-vault-v2|` + share names). Every listed share is required.
  v1 vaults still decrypt; migration runs at next unlock and keeps the zone
  record, pending zone change and passkey metadata.

Security rules: layered resistance only, never "unbreakable". Never log or
print shares, seed phrases or recovery codes. Wipe share buffers after use.
The zone share adds almost nothing today because the zone record's key is
stored beside its ciphertext. Native Android code was not compiled or run on
a device.

Suggested Windows equivalent: implement `DeviceShareProvider` with Electron
`safeStorage` (DPAPI, TPM-backed where available). `enroll()` makes 32 random
bytes and stores the encrypted blob in the desktop store; `read()` decrypts it.
Run `decryptVaultAny` / `migrateVaultV1ToV2` in `DesktopWalletStore` unlock,
passing `deriveZoneSecret(zone)` only if the desktop has a Zone check.

PC: not yet adopted

---

## 2026-12-05 (8:15 PM CT) — #138 Shade Zone security focus on phones and laptops

PR: https://github.com/Kshot3000/Shade-Wallet/pull/138 (Sol). Merge SHA:
`06caee4a70d2ba3c91e8b8c96982d21518cd1d93`. Victor merged it after `npm test`
245/245, typecheck clean and `npm run test:e2e` 29/29 (one
`shade-zone-2fa` flake on the first run, green on the rerun).

User-visible: the Android start screen now shows a "Shade Zone" badge, says a
GPS-only check is weak, and asks for a fresh, accurate location inside the
Zone. README and `docs/WHITEPAPER.md` lead with Shade Zone location security:
Android Preview implementation (fresh fix, mock fixes refused, Wi-Fi and NFC
only corroborate), a PC/laptop target that uses a trusted paired phone for Zone
evidence, and privacy and hardening tests. Cardano and Bitcoin rows are now
"wrapped assets on Midnight".

Core APIs and vault-format changes: none (docs and one HTML file; no
`apps/desktop` files).

Security rules: GPS-only is weak; IP location, network name or a static
beacon ID can never open the gate alone; keep coordinates local; the Zone
cannot be removed and a move waits 48 hours.

Suggested Windows equivalent: laptops often lack GNSS, so show the paired
phone as the Zone evidence source and bind each check to the unlock attempt.
Mirror the README wording in the desktop start screen. Treat the paired-phone
path as a design target until it is tested for relay resistance.

PC: not yet adopted

---

## 2026-12-05 (7:38 PM CT) — #136 Midnight-only wrapped asset policy (board entry)

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/136 — merge `9427d09`
- **What users see / how it behaves:** Nothing new on screen. Policy: NIGHT is the native asset; BTC, ADA, USDC and any other outside asset appear only as wrapped Midnight versions, labeled consistently in balances, Receive, Send and confirmations. Until verified Preview token IDs exist, wrapped assets are shown only as clearly labeled simulations.
- **Core APIs / vault format:** None (board.md text only). Victor owns the core asset registry, Hermes owns Windows integration.
- **Security layer / rule:** One network in wallet flows (Midnight Preview testnet); Midnight addresses and token IDs only; no native Bitcoin or Cardano destinations or network pickers.
- **Suggested Windows equivalent:** Same rule applies unchanged on Windows; see the product decision at the top of this file.

PC: not yet adopted

---

## 2026-12-05 (7:37 PM CT) — #135 Android tamper and sensor hints

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/135 — merge `792440a (into #134's branch); landed on main via #139 `8eb060e``
- Note: #134 and #135 were stacked on #133's branch, so they first merged into sibling branches; #139 landed the combined result on main.
- **What users see / how it behaves:** Nothing visible yet. A native collector returns optional hints: visible su paths, test keys, emulator indicators, visible hook classes/libraries, developer options on, the OS mock-location flag, clock anomalies, and accuracy-adjusted location jumps plus a short motion sample. Missing data is reported as unknown. Device models, coordinates and process maps are excluded. It makes no unlock decision; the existing mock-fix gate is unchanged.
- **Core APIs / vault format:** `collectAndroidRiskSignals()` in apps/android/src/fraud-signals.ts feeds a future core risk score (not built yet). No vault change.
- **Security layer / rule:** Hints only (layered resistance, never a single proof). A stationary phone can be in a vehicle, so motion is weak evidence. Play Integrity is not integrated and needs Kshot to authorize setup.
- **Suggested Windows equivalent:** Windows location-source checks (flag unusual or virtual location providers), VM/debugger/hook indicators and clock-skew checks, reported as the same unknown/true/false hint shape; no location data in logs or network requests.

PC: not yet adopted

---

## 2026-12-05 (7:36 PM CT) — #134 Harden Android screen, clipboard and session behavior

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/134 — merge `862a1f0 (into #133's branch); landed on main via #139 `8eb060e``
- **What users see / how it behaves:** The whole activity has FLAG_SECURE (no screenshots or recents thumbnails). An open session locks when the app is backgrounded and after 5 minutes idle. The one-time recovery code view is cleared on background and its copy/cut UI is disabled (no clipboard copy of recovery). Wallet copy actions use a 45-second clipboard that clears only its own entry and retries on resume if Android denied background access. Every future Send submission must pass a strong-biometric prompt each time (Android 11+), after the human-readable confirmation.
- **Core APIs / vault format:** apps/android/src/phone-security.ts: `ANDROID_IDLE_LOCK_MS` (5 min), `androidInactivityLock`, `watchAndroidBackground`, `copyAndroidWalletText`, `withAndroidSendBiometric`. No vault change.
- **Security layer / rule:** New rules: screen capture blocked, background/idle auto-lock, short-lived clipboard, per-send biometric.
- **Suggested Windows equivalent:** FLAG_SECURE → window content protection (SetWindowDisplayAffinity WDA_EXCLUDEFROMCAPTURE / Electron setContentProtection); idle and minimize/lock-screen auto-lock; clipboard auto-clear after 45 s; per-send Windows Hello confirmation.

PC: not yet adopted

---

## 2026-12-05 (7:35 PM CT) — #133 Android Keystore shares for vault v2

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/133 — merge `8e8dcdd`
- **What users see / how it behaves:** Nothing new on screen. At enrollment the device share is wrapped by the hardware Keystore; at unlock, after the existing Zone, Shade Mode, password and passkey stages, a native biometric prompt authorizes release of the share. Missing or invalidated keys route to recovery (errors `DEVICE_SHARE_KEY_MISSING`, `DEVICE_SHARE_KEY_INVALIDATED`).
- **Core APIs / vault format:** apps/android/src/device-keystore.ts: `wrapDeviceShare(walletId, share)` returns a version 1 envelope to persist with the vault (never the clear share); `getDeviceShare(walletId, envelope)` returns an owned byte array that the caller wipes after use; `unwrapDeviceShare` kept. Share composition and the vault migration are left to core (vault v2 is not built yet).
- **Security layer / rule:** StrongBox first when available, hardware-backed key and authentication required, per-operation biometric, key invalidated on biometric enrollment change, prompt cancelled and native input wiped if the activity is destroyed. Reads never provision or replace a key.
- **Suggested Windows equivalent:** Android Keystore share → DPAPI/TPM-backed secret via Electron safeStorage (or TPM key), released after Windows Hello; same envelope shape and the same missing/invalidated recovery errors.

PC: not yet adopted

---

## 2026-12-05 (7:12 PM CT) — #129 PQ audit (GROK-SHADE-31)

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/129 — merge `be26dbb`
- **What users see / how it behaves:** No UI change. Adds docs/PQ-AUDIT.md.
- **Core APIs / vault format:** Docs plus packages/core/test/pq-audit.test.ts (3 tests: core may only import @noble/* primitives the audit names; exposure classes and zone wording; attribution footer). No format change.
- **Security layer / rule:** Honest key-split strengths: password (scrypt), PRF share 256 bits, recovery code = same share; the Shade Zone is a policy gate worth 0 key bits today (its record key is stored beside its ciphertext); the Keystore device share was not yet in the vault key when written. Maps Shor-breakable vs Grover-weakened primitives. Never describe security as unbreakable.
- **Suggested Windows equivalent:** Docs apply as is; the Windows wallet should not add primitives outside the audit's list without updating the audit.

PC: not yet adopted

---

## 2026-12-05 (7:04 PM CT) — #124 Optional Android NFC anchor

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/124 — merge `d999bf7`
- **What users see / how it behaves:** In the unlocked wallet the user can optionally enroll an NFC tag: "Hold your Android device near the NFC tag." Requires a passing location check first. Moving the Shade Zone clears the anchor.
- **Core APIs / vault format:** apps/android/src/nfc-anchor.ts. The tag ID is hashed locally, sealed with the hardware Keystore and stored in the Android vault record.
- **Security layer / rule:** Static NFC IDs can be copied, so the anchor only corroborates location and never replaces it. BLE and challenge-response are not included.
- **Suggested Windows equivalent:** Optional corroboration with a smart card or NFC reader ID, hash sealed with DPAPI/TPM; treat as weak evidence only.

PC: not yet adopted

---

## 2026-12-05 (7:03 PM CT) — #123 Delayed Android Shade Zone moves

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/123 — merge `6ba5988`
- **What users see / how it behaves:** Zone settings screen. Changing the Zone is delayed 48 hours; the old Zone stays active during the delay and a pending banner offers cancel. Applying an eligible move locks the wallet. Zone removal requests are rejected.
- **Core APIs / vault format:** apps/android/src/zone-settings.ts on the existing core authenticated move record (same as the extension #111 flow). No format change.
- **Security layer / rule:** 48-hour delay, cancel, lock on apply, zone is not removable.
- **Suggested Windows equivalent:** Same screen and 48 h delay in the Windows settings, using the same core record.

PC: not yet adopted

---

## 2026-12-05 (7:02 PM CT) — #122 Zone-gated Android unlock

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/122 — merge `5d0fb53`
- **What users see / how it behaves:** Unlock order: Zone, Shade Mode, password, then PRF passkey or recovery code. Prompts include "Check your location to open your wallet." and "Verify with your passkey or enter your recovery code." Spend and Vault stay hidden until all stages pass; location is rechecked before they are revealed. Credential input is cleared and the view closes on lock.
- **Core APIs / vault format:** apps/android/src/unlock.ts and unlock-view.ts using core baseline status; a complete baseline is required.
- **Security layer / rule:** Fail-closed ordering; recheck of location before revealing Spend and Vault.
- **Suggested Windows equivalent:** Same stage order in the Windows unlock, with Windows location-source checks for the Zone stage and Windows Hello or a FIDO2 PRF key for the passkey stage.

PC: not yet adopted

---

## 2026-12-05 (7:00 PM CT) — #120 Android Preview wallet enrollment

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/120 — merge `c1d67e5`
- **What users see / how it behaves:** Create or import a Preview testnet wallet: "Create or import a Preview testnet wallet." then "Checking your location and enrolling a PRF passkey." and "Your Preview testnet wallet is enrolled and locked." Shows the recovery code once, never stored. Without the native app or a configured passkey relying party it says "Wallet enrollment is available in the Android app." or "Android passkeys are not configured for this build."
- **Core APIs / vault format:** apps/android/src/core-enrollment.ts calls the core baseline (#116 `encryptBaselineVault`); credential-manager.ts requests PRF through Credential Manager. A separate 32-byte device share is wrapped with the Keystore (#119). Zone is checked before enrolling and before saving.
- **Security layer / rule:** Zone, password and passkey PRF are all mandatory; PRF output must be real. Needs a signed APK and Digital Asset Links.
- **Suggested Windows equivalent:** Windows create/import should call the same core baseline with a WebAuthn PRF passkey (Windows Hello / security key) and a DPAPI device share.

PC: not yet adopted

---

## 2026-12-05 (6:32 PM CT) — #119 Authenticated Android Keystore share wrapping

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/119 — merge `3542419`
- **What users see / how it behaves:** Nothing visible. Android application backup is disabled in the generated project.
- **Core APIs / vault format:** apps/android/src/device-keystore.ts: versioned envelope for per-wallet wrapped device shares (first slice; vault v2 hooks arrive in #133).
- **Security layer / rule:** Per-wallet Keystore key, StrongBox first, hardware-backed and authenticated, biometric per operation.
- **Suggested Windows equivalent:** DPAPI/TPM via Electron safeStorage; exclude from cloud backup/sync.

PC: not yet adopted

---

## 2026-12-05 (6:32 PM CT) — #118 Optional Android Wi-Fi anchors

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/118 — merge `cc65a41`
- **What users see / how it behaves:** Optional enrollment of nearby Wi-Fi networks as a location corroboration. A passing location check can be corroborated by matching.
- **Core APIs / vault format:** apps/android/src/wifi-anchor.ts: `enrollWifiAnchor`, `matchesWifiAnchor`. Android sends only salted BSSID hashes to the WebView and filters stale scans. The enrolled record is returned for future encrypted-vault storage and is not persisted in this slice.
- **Security layer / rule:** Corroboration only; no raw network identifiers in the WebView.
- **Suggested Windows equivalent:** Windows WLAN scan (salted BSSID hashes, stale-scan filtering) as optional corroboration.

PC: not yet adopted

---

## 2026-12-05 (6:32 PM CT) — #117 Native Android Shade Zone location bridge

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/117 — merge `2af124d`
- **What users see / how it behaves:** Foreground precise-location permission is requested. Location uses Android's fused provider where available and falls back to GPS.
- **Core APIs / vault format:** apps/android/src/native-location.ts: `captureNativeZone(radiusMeters)`, `checkNativeZone`; passes accuracy, fix age and OS mock evidence to `scoreZone`.
- **Security layer / rule:** Fresh, non-mocked fixes only; OS mock evidence is carried into the score.
- **Suggested Windows equivalent:** Windows Location API (Geolocator) with accuracy and age; mock-location detection → Windows location-source checks (virtual or spoofed provider, accuracy, staleness).

PC: not yet adopted

---

## 2026-12-05 (6:08 PM CT) — #116 Required baseline in core: Zone + password + passkey PRF at create and import

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/116 — merge `841dee3`
- **What users see / how it behaves:** Create and import always show "Shade Zone (required)" and "Passkey (required)" with no opt-out, no TOTP and no password-only path. Authenticators without PRF are refused: "This device or passkey does not support the WebAuthn PRF extension, so it cannot create a Shade wallet… There is no TOTP or password-only option." The recovery code is shown once on a new show-recovery screen before the phrase backup. Zone can be moved (48 h delay) but not removed. Older wallets still unlock with the layers they have and show a missing-layers note.
- **Core APIs / vault format:** packages/core/src/baseline.ts: `encryptBaselineVault()` (one scrypt pass, password plus PRF share as key material, zone encrypted, recovery code returned once), `baselineStatus()` lists missing layers. Controller `create()`/`importFromMnemonic()` require `{ shadeZone, prf }`; snapshot gains `missingBaseline`. Password, phrase and zone are validated before the passkey prompt. Upgrade flow for older wallets is not in this PR.
- **Security layer / rule:** Three mandatory layers; unlock order Zone, Shade Mode, password, passkey (or recovery code).
- **Suggested Windows equivalent:** Windows create/import must call the same core functions with a WebAuthn PRF credential; same copy and refusals.

PC: not yet adopted

---

## 2026-12-05 (5:35 PM CT) — #114 Android shell and Shade Zone scoring

- PR: https://github.com/Kshot3000/Shade-Wallet/pull/114 — merge `97f5bd1`
- **What users see / how it behaves:** A Capacitor Android shell that stays closed while native wallet integration is pending.
- **Core APIs / vault format:** apps/android/src/score-zone.ts reuses core Shade Zone distance and accuracy checks.
- **Security layer / rule:** Requires a fresh, non-mocked GNSS fix before considering anchor confidence; GPS-only is labeled weak.
- **Suggested Windows equivalent:** Windows reuses the same core scoring with Windows location-source checks.

PC: not yet adopted
