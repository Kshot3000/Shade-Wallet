# Shade Zone hardening

Status: Preview (testnet) only. This document lists options for hardening
the Shade Zone gate (#104), says plainly what each one does and does not
stop, and marks what is implemented. Nothing here is unbreakable, and
Shade does not claim it is.

## What the Shade Zone is today

A user-picked location plus radius that must pass a browser-location check
before the password form is shown. The zone is stored encrypted, but the
wrapping key sits beside the ciphertext so the check can run before the
password is entered. The zone is therefore a *gate*, not a secret. Browser
location can be spoofed.

## Options

| Option | Status | What it helps with | Honest limits |
| --- | --- | --- | --- |
| **Zone-change delay** (`SHADE_ZONE_CHANGE_DELAY_MS`, 48 h) | **Implemented** | Changing or removing the zone does not take effect immediately. The old zone keeps gating until the delay passes; the change can be cancelled meanwhile. | See "Delay: limits" below. |
| **Pending-change alert** (banner in the unlocked UI) | **Implemented** | "Zone change pending, takes effect at &lt;time&gt;; cancel if this wasn't you." Shown every time the wallet is unlocked during the delay. | Only visible when someone unlocks the wallet. It is not a push notification. |
| Zone-derived key material (coarse geohash cell mixed into the KDF) | Future | Would make a stolen file unusable without guessing the cell. | A geohash cell is not a secret: it is guessable and GPS spoofing defeats it. Offline brute force would need to search cells as well as the password, which helps a little at best. |
| File-copy bypass reduction (stop storing the zone wrapping key beside the ciphertext, e.g. bind it to the password-derived key) | Future | Today a copy of the storage file can skip the pre-password location check, because the gate is enforced by the popup code. | Anyone with the file can still run their own code and brute-force the password offline. This only makes the zone part of what must be guessed. |
| Alerts beyond the in-app banner (notifications, a second device) | Future | Earlier warning of a pending change. | Needs a notification channel Shade does not have. |
| Lockout recovery (recovery code path) | Partly exists | The passkey 2FA recovery code (#107) lets the owner open the wallet without the passkey. A recovery path for a lost or wrong zone is future work. | A recovery path is also an attack path; it must not be weaker than the thing it recovers. |

## Delay: how it works

* Only an unlocked wallet can start a change. The request records the
  action (`replace` or `remove`), the request time, the effective time and
  the new zone (encrypted, never plaintext) on the vault document.
* The record carries an HMAC-SHA256 tag under a key derived (HKDF) from the
  wallet secret, so only someone who has unlocked the wallet can create or
  alter it. The tag covers every field and a digest of the zone record it
  replaces. Editing storage to backdate it, shorten the delay, swap the new
  zone, or replay it against another zone state makes it fail verification.
  A failing record is never applied; the UI says so.
* Verification and application happen after unlock (the key needs the
  wallet secret) and while the popup stays open. The pre-password gate
  always uses the current zone.
* Cancelling removes the record. Only one change can be pending at a time.
* If the device clock is earlier than the recorded request time, the
  change is not applied and the UI says why.

## Delay: limits

* An attacker who has the password **and** the passkey (or recovery code)
  **and** can pass the zone check can unlock the wallet, start a change and
  wait out the delay. The delay and banner only give the owner a window to
  notice and cancel, and only if the owner unlocks the wallet during it.
* A copy of the storage file plus offline brute force of the password is
  not stopped by this feature at all.
* An attacker with storage write access (but no wallet secret) cannot forge
  or backdate a record, but can delete it, which cancels the pending change
  (fail-safe: the old zone stays). They can also delete the whole vault.
* The clock is the device clock. Setting it forward makes a pending change
  due early. The only check is that a clock earlier than the request time
  is refused; there is no trusted time source.
* A change started on a compromised device is only as safe as the device.
* This is a slice for the Preview (testnet) wallet. It has not had an
  independent security review.

## Footer

Cardano addr1q8hnl6vl5a6k3rw3n5g3jtte696zcl76kfatzv7gpswa9r0dj7fma6klq55y4ffm7tf0em09udnyhuk4ah92pl5x9jpqjae44v
Midnight shielded mn_shield-addr1k5vrk8kh4cj9l6cetlumrjy3w0l9p5tt9mux4mnn2pxn6ck70hlrxasc88v202l8w0c4ne5r03du7s4pxawd6r54a2sw0rgnq253lgsdksa2q
@kshot9000
"Independent builder — not affiliated with the Midnight Foundation or IOG."
