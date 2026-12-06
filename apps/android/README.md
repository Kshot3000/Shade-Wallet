# Shade Wallet for Android

A crypto vault tied to a location you choose. This Android slice includes
a Capacitor shell, a tested Shade Zone policy, and Preview testnet enrollment.

## Debug build

Use Node 22 or newer, JDK 21, and Android Studio with the Android 35 SDK.
Run these commands from the repository root:

1. Run `npm ci`.
2. Run `npm run android:add -w @shade-wallet/android` once per checkout.
3. Run `npm run android:sync -w @shade-wallet/android` after web asset changes.
4. Open `apps/android/android` in Android Studio and build the debug APK, or
   run `gradlew.bat assembleDebug` from that directory on Windows. The APK is
   under `app/build/outputs/apk/debug/`.

## Configure passkey enrollment

Set the build environment variable SHADE_ANDROID_RP_ID to the authorized Shade
passkey domain before running android:add or android:sync. The domain must
publish Digital Asset Links authorizing the Android app and the public signing
certificate fingerprint. A missing domain disables enrollment. A device that
does not return 32 bytes of PRF output cannot enroll a wallet.

The application checks precise location before invoking Credential Manager and
again before committing the encrypted core vault. It wraps a separate random
device share with the hardware Keystore. The recovery code is handed to the
view once, cleared on dismissal or navigation, and excluded from storage.
Using the device share in a wallet operation is later work.
Wi-Fi enrollment remains pending shared encrypted metadata storage.

## Shade Zone policy

The Android policy reuses the core radius and accuracy rules. It requires a
fresh GNSS fix and blocks Android-reported mock fixes. GPS alone is weak.
Fresh matches to enrolled Wi-Fi or BLE identifiers corroborate GNSS. BSSIDs
and static advertisements can be cloned. Only a verified challenge can count
as an authenticated tag. Developer options downgrade confidence because
their presence alone does not establish that a fix was mocked. GPS can still
be spoofed. Location is one required layer in the unlock sequence.

## Android location bridge

The plugin asks for foreground precise location only. It uses the Android
fused provider where available and GPS otherwise. It reports accuracy, elapsed
fix age, the OS mock flag, and developer-options status to the scoring adapter.
Enrollment invokes the plugin to select and confirm the Shade Zone.

## Wi-Fi anchor bridge

Wi-Fi is optional corroboration after the location gate passes. Android only
counts scan entries observed in the last 15 seconds. If the snapshot is empty,
the plugin requests a scan for a later retry. The OS may throttle scans.
The bridge transmits only salted BSSID hashes to the WebView. The enrollment
record is for the encrypted vault payload once wallet enrollment is wired.
This slice does not persist any anchor. BSSIDs can be cloned.

## Device-bound share

The Keystore bridge wraps a 32-byte share with an Android Keystore AES-GCM key.
It requests StrongBox first and accepts other hardware-backed storage only
when the key and its per-operation authentication are hardware-enforced.
Each operation requires a strong biometric on Android 9 or newer. Biometric
re-enrollment can invalidate the key. The generated application disables
Android backup. The bridge returns an envelope to the caller and has no
persistence of its own. Android wallet setup and recovery still need to
integrate the envelope without replacing password or passkey PRF.

### Vault v2 integration contract

The native bridge exposes wrap, unwrap, and getDeviceShare. On enrollment,
core supplies a 32-byte device share and the app stores only the returned
versioned envelope. For unlock, getDeviceShare takes the same wallet ID and
envelope and returns the existing share after biometric authentication.
Reading a share never creates a key. Return the derived bytes to core in
memory and wipe them after use. Keystore missing or invalidated errors must
go to the recovery flow. Keep the existing envelope format for v1 migration.

## Unlock the wallet

Check the Shade Zone to enter Shade Mode, then enter the password and verify
with a PRF passkey or the saved recovery code. The core authenticates the
password and second factor together when decrypting the vault. The app checks
location again before revealing either Spend or Vault. Locking, leaving the
page, or backgrounding an open wallet hides both sections.

## Move a Shade Zone

In an unlocked session, schedule a move to the device’s current location.
The current Zone still gates the wallet while the core move record is pending.
The banner shows when the 48-hour delay ends. After it ends, apply the move
from an unlocked session to lock the wallet and enforce the new Zone. The
banner also offers cancellation. Android does not accept Zone removal.

## Register an optional NFC anchor

From the unlocked wallet, register a readable NFC tag while inside the Shade
Zone. The Android reader sends a salted hash, and hardware-backed storage
wraps it before saving it in the Android vault record. Checking the tag needs
a passing location check and biometric approval to compare the enrolled hash.
A Zone move clears the old anchor. This is static NFC tag identification.
Tags can be cloned or relayed, and this slice does not implement BLE or
challenge-response.

## Phone protections

The Android activity applies FLAG_SECURE to the whole wallet. The open session
locks when backgrounded and after five minutes without pointer or keyboard
activity. The one-time recovery display clears when the app is hidden.

Future wallet copy actions can use the expiring clipboard bridge. It marks
the entry sensitive and attempts to clear only its own copy after 45 seconds.
Android can deny access to the background clipboard. The bridge retries on
resume if that happens. The recovery display does not support clipboard copy.

The Send UI is pending. Its final submit handler must call
withAndroidSendBiometric after showing the human-readable confirmation. The
native bridge requires Android 11 or newer and a strong biometric each time.

## Native risk signals

The Android bridge returns hints for a future core risk score. It reports
visible su paths, test keys, emulator indicators, visible hook classes and
libraries, developer options, the OS mock flag, clock anomalies, and
accuracy-adjusted location jumps alongside a short motion sample. Missing
data stays unknown. Device models, coordinates and process maps are excluded
from the risk result. A stationary phone can be traveling in a vehicle.
The optional hints do not change the existing location gate. Play Integrity
is outside this slice and needs Kshot to authorize the required setup.

## Android integration still needed

Anchor enrollment must compare fresh scans against identifiers held in
an Android Keystore-encrypted, backup-excluded local record. Add tag
verification only after selecting hardware that can authenticate a fresh
challenge. No location evidence belongs in network requests or logs.

Wallet setup must require all three layers. Outside the Zone, keep all wallet
screens closed. In Shade Mode, accept the password and require actual PRF
output before decrypting with shared core. Verify the WebView passkey path on
real hardware or use Credential Manager with a verified relying party. The
balance view must use Midnight Preview only.

Cardano addr1q8hnl6vl5a6k3rw3n5g3jtte696zcl76kfatzv7gpswa9r0dj7fma6klq55y4ffm7tf0em09udnyhuk4ah92pl5x9jpqjae44v
Midnight shielded mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q
@kshot9000
Independent builder — not affiliated with the Midnight Foundation or IOG.
