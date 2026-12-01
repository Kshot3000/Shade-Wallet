# Shade Wallet beauty pass

The popup is 380 × 600 px. Charcoal surfaces, one-pixel edges, and restrained white highlights give it depth. The original astronaut provides the welcome moment and a smaller accent on the DUST Fee Battery. Balances, fees, origins, and permissions stay easy to read at a glance.

The handoff uses Shade Wallet main at `929bb96b`, including the popup and approval renderers, the original astronaut sprite, and `dustBatteryLevel`. [Reviewed source](https://github.com/Kshot3000/Shade-Wallet/tree/929bb96b3415daf91368ab57cd1411653a9581d2)

| File | Use |
| --- | --- |
| `shade-tokens.css` | Shared grayscale palette, system fonts, type scale, spacing, radii, shadows, and motion tokens |
| `shade-polish.css` | Scoped overlay for the popup and approval window |
| `astronaut.svg` | Shade's original poses with a visor-glint hook and a neutral mark on the battery prop |
| `mockups/` | Individual HTML frames for Welcome, Home, Send, and dApp approval |
| `Shade-Wallet-Preview.html` | Self-contained review of all four frames |

## Integrate the CSS

1. Put the two stylesheets in `apps/extension/src/ui/`. In `apps/extension/build.mjs`, copy both to the root of `dist/` next to `popup.css` and `approve.css`.
2. In `popup.html` and `approve.html`, add these links after the existing stylesheet. Set `class="shade-ui"` on each body, with `data-window="popup"` or `data-window="approve"` respectively.
3. Keep the existing `#app`, `#screens`, control IDs, and event bindings. The layer styles the current markup on load. Use the mockups and selector map to match the refined composition.
4. Copy the updated symbol definitions into the existing inline sprite in each HTML entry point. The mini logo remains 32 px. Use 124 px for the welcome pose, 52 px for the battery pose, 64–80 px for secondary poses, and 96 px for the send receipt.

```html
<link rel="stylesheet" href="shade-tokens.css">
<link rel="stylesheet" href="shade-polish.css">
```

| Existing renderer | Markup hook |
| --- | --- |
| Popup header and approval header | `.header .network-pill` and `.top .network` receive the same `Preview (testnet)` treatment. The approval document uses its window width. |
| `renderScreen("welcome")` | Set `data-shade-screen="welcome"` on `.stack`. Wrap the waving pose in `.shade-orbit-stage` and add `.shade-float` to the SVG. Copy the two `<use>` elements from the mockup so the visor highlight can dim. Use `.shade-welcome-copy` and `.shade-welcome-actions` for the title, note, and two existing actions. |
| Balances | Put the title and `#do-sync` in `.shade-section-head`. Place `#go-send` and `#go-receive` below the three existing `.bal` rows and ahead of the battery. Keep the sync status, activity, addresses, connected sites, and lock controls in the home stack. Reflect stale or incomplete readings using the existing sync status. |
| Send and receive | Group channel buttons in `.kind-tabs` with an accessible group name and `aria-pressed` per button. Wrap labels and inputs in `.shade-field`. On Send, use `.shade-amount-field` for the tNIGHT unit suffix and `.shade-bottom-actions` for Cancel and Review. The send draft uses the wallet's existing validation. |
| Send result | Use `.shade-receipt-astro` with `#astronaut-thumbs-up` after the existing send handler reaches `send-result` with a result. Show the transaction ID and status reported by the wallet. |
| Approval | Use `.shade-approval-flow` around the review and `.shade-origin` for the source origin. Keep the origin before the detail rows. Use `.summary .summary-row` for the request, applicable outputs or contract, and DUST fee. Place `.shade-warning` with its uppercase `.shade-warning-title` ahead of the actions. Put Reject before Approve in DOM order. |
| Navigation rendered by the wallet | Use `.shade-nav` with `.shade-button.shade-quiet` on each control. Set `aria-current="page"` or `aria-current="location"` on the current control. Keep a visible text label for every destination. |

Focus the new screen heading on a user-initiated navigation when the renderer replaces the previous screen. On background refresh, preserve focus and scroll position. For approval, give the user a reading start at the heading and a first action of Reject. Keep the full requesting origin selectable and wrapping in an isolated left-to-right text run. Use the escaped origin supplied by the extension even if a site also supplies a display name. Treat a missing or expired request as the existing expired state. An unavailable origin keeps the approval action disabled in the sample.

## Type, spacing, and controls

| Surface | Spec |
| --- | --- |
| Display and text | System display face at 34/40 px for Welcome and 28/34 px for screen headings, weight 650 with −0.045 em tracking. System text face at 13/20 px for prose and 14/20 px for controls. |
| Labels and values | Labels and helper text at 12/16 px. Compact metadata and uppercase warning titles at 11/16 px. Use system mono with tabular, lining numbers for balances and readings. Use mono with wrapping for origins, addresses, and transaction IDs. |
| Frame and sections | 56 px minimum header, 16 px side insets, 12 px stack gaps, 8 px gaps between grouped controls, and a 4 px base rhythm. Send uses 20 px between fields. |
| Cards | Balance rows use 8 px vertical and 12 px horizontal padding, a 12 px radius, and a 44 px minimum height. Unshielded uses a 1 px solid edge, shielded uses a 1 px dashed edge, and DUST uses a 2 px solid edge. The battery card uses 12 px padding and a 16 px radius. |
| Buttons and tabs | 44 px minimum height, 12 px radius, typically 8 × 12 px padding. Primary buttons lighten on hover and darken on press. Secondary and quiet controls lift the charcoal surface on hover. A selected channel gains a stronger outline and inset rule. Keep the shielded tab dashed. Use native disabled buttons for unavailable actions. |
| Inputs | 12 px padding and radius. Hover strengthens the edge. Focus adds the shared 2 px outline and 2 px offset. An invalid input adds an inner keyline and a linked error message. The amount well is 64 px tall with 28 px mono type. |
| Other details | Use the 1.5 px line icons on a 16 px grid. Selection uses near-black text on light gray. Scroll regions use a thin, neutral thumb. Disabled controls keep their text readable on matte charcoal. Warning panels use a 2 px light perimeter and uppercase label. |

## DUST Fee Battery

Use the generation projection for the gauge and `balances.dust.amount` for the spendable DUST row. The generation projection measures a fraction of capacity. Label spendable DUST and its unit explicitly. Keep registration, transaction fee estimates, and spending separate in the copy.

| Wallet reading | Presentation |
| --- | --- |
| `charging` with a known level | **Generating** with a dot, exact percent of capacity, measured fill, and the estimated full time when present. |
| `empty` with registered tNIGHT | **Generating**, `0%` of capacity, empty ruled track. The rim may pulse on entry. |
| `full` | **Full**, `100%` of capacity, full track, caption “At capacity.” |
| Registration is `unregistered` | **Not registered**, a quiet outline and a hatched track for a known level. Keep a dashed empty track when the level is unavailable. Retain the existing registration action when offered by the wallet. |
| Registration is `no-night` | **No tNIGHT to register**, a dashed empty track and unavailable level. |
| Registration is `mixed` | Show the measured generation state and keep “Some tNIGHT is registered” in the registration detail. |
| Missing snapshot or generation level | **Level unavailable**, em dash for the value, a dashed empty outline, and a sync message only when useful. |

- Set the card's `data-dust-state` to the applicable `dustBatteryLevel` state. Use `not-generating` when the known registration is `unregistered` or `no-night`. Preserve `.is-unknown` on the track whenever there is no numeric level. This keeps missing data visible even when registration is known.
- For a finite percent, use the wallet's value within 0–100. Set `--shade-battery-fraction` to that value divided by 100 and give `.battery-bar-body` `role="meter"`, `aria-valuemin="0"`, `aria-valuemax="100"`, and the matching `aria-valuenow`. Give it the accessible name “DUST generation capacity.” A missing level uses an aria-hidden track and the visible unavailable status.
- Read the estimated full time from `dust.generation.maxCapReachedAt`. For a valid future projection, display “Full around” with the date, time, and time zone using the wallet's date formatting. Use “Full around —” when the time is unavailable during generation. Show “At capacity” for a verified full reading.
- Use `data-dust-pulse` on entry to `charging` or `empty`, then let the two CSS cycles finish. The pulse stays on the rim. For known-to-known updates on a retained fill node, enable `data-level-transition` before changing the numeric custom property. New or recovered readings paint at their measured level.
- Use `data-shade-sync="pending"` and a `.shade-skeleton` beside an accessible “Syncing…” status when the first balance reading is pending. Keep the placeholder alongside the status. Render the existing sync error or latest timestamp when the request settles.

## Motion

Use `data-shade-enter` for the first render of a screen change. The CSS owns animation timing. Omit the entry attribute on in-place refreshes of the same route.

| Element | Trigger | Property | Duration | Easing | Reduced motion |
| --- | --- | --- | --- | --- | --- |
| Wallet screen | Route entry | Opacity 0.93 to 1, rises 4 px | 220 ms | `cubic-bezier(0.2, 0.8, 0.2, 1)` | Immediate screen |
| Controls | Hover or press | Gray surface and edge, 1 px press on popup buttons | 160 ms hover, 100 ms press | `cubic-bezier(0.2, 0.8, 0.2, 1)` hover, `cubic-bezier(0.2, 0, 0, 1)` press | Immediate surface changes |
| Welcome astronaut | Idle at entry | Rises 4 px, tilts −1°, returns to rest | One 4.8 s loop | `cubic-bezier(0.45, 0, 0.55, 1)` | Resting pose |
| Visor glint | During welcome float | Highlight opacity 1 → 0.35 → 1 | 160 ms after 1.8 s | `cubic-bezier(0.45, 0, 0.55, 1)` | Steady highlight |
| Home astronaut | Fine-pointer hover over battery | Rises 2 px and tilts −2°, then eases back | 160 ms each way | `cubic-bezier(0.2, 0.8, 0.2, 1)` | Resting pose |
| Battery fill | New measured level on retained gauge | Horizontal scale to the measured fraction | 440 ms | `cubic-bezier(0.2, 0.8, 0.2, 1)` | Immediate fill |
| Generating battery rim | Entry to an active generating state | Opacity 0 → 0.48 → 0 | 2 × 2.4 s | `cubic-bezier(0.45, 0, 0.55, 1)` | Fixed rim and Generating label |
| Sync skeleton | Initial balance sync | Sweep across the placeholder | Up to 3 × 1.2 s | Linear | Fixed placeholder and Syncing label |
| Send receipt astronaut | Wallet renders the send result | Rises from 6 px below, peaks at 1.02 scale, then settles | 520 ms once | `cubic-bezier(0.2, 0.8, 0.2, 1)` | Static thumbs-up |

The approval window opens in place. Its buttons respond to a press with a change in shade.

## What changed and why

| Screen | Refinement |
| --- | --- |
| Welcome | A still arc and a faint star field frame the waving astronaut. The title and two actions sit beneath it in one reading order. |
| Create | Pair password and confirmation as a labeled field group. On the backup step, place the small backup pose above a readable mono phrase panel and keep the confirmation action directly below. |
| Import | Put the phrase textarea first with room for a wrapped phrase and a clear label. Keep the testnet requirement next to it and use the backup pose only in a quiet margin if there is room. |
| Unlock | Keep a single password field and one primary action. The mini helmet is enough character here. Give an incorrect-password message a fixed-strength outline near the field. |
| Home | Bring sync, three readable balance cards, and Send/Receive into the first view. Consistent numbers and distinct edges keep the two tNIGHT balances and DUST easy to tell apart. |
| Send | Make the channel explicit above the recipient and use a large mono amount well. In Review preserve the full recipient and the real fee estimate or its available status. Use the thumbs-up pose only on the wallet's result screen. |
| Receive | Give the locally generated QR a white quiet zone and place the full selectable address beneath it. Use the existing kind selector and Copy control. Render an unavailable state for an absent address. |
| Activity | Use thin row separators and a steady column for the status, known time, and any provided amounts. Use the peeking pose when a completed sync returns an empty list. A first sync can use the floating pose on an otherwise empty screen. |
| DUST battery | A soft, static highlight makes the charge plate the signature component. A measured track, estimated full time, and fee caption make generation understandable. |
| dApp approval | The full origin anchors a quiet review of the requested operation. Strong border and type carry warnings. Use only the mini helmet during the decision. The still warning pose can accompany a recovery instruction on a blocked or error view. |
| Settings | Use a simple row group for Connected sites and Lock, which sit on Home in the reviewed revision. Keep site and action labels explicit and reserve the strongest outline for a destructive confirmation when applicable. |

The static Home frame uses the wallet's `empty` generation state at 0% of capacity. Dashes indicate readings or details withheld in the mockups.
