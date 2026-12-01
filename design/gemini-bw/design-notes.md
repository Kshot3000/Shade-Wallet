# Shade Wallet — Design Notes & Developer Handoff

Target platform: Chrome / Brave browser extension popup (**400px × 600px** fixed viewport, zero horizontal scroll).
Network scope: **Midnight Preview (testnet)** only. Strictly monochrome (black, white, gray). Plain HTML + one shared CSS file (`shade-wallet.css`) + inline SVGs (`astronaut.svg`). Zero external fonts, CDNs, or remote assets.

## 1. Deliverables Manifest

| File | Purpose |
| :--- | :--- |
| `shade-wallet.css` | Shared monochrome stylesheet used by all 11 HTML screens (includes pure-CSS state switcher outside the 400×600 popup frame; auto-collapses inside a 400×600 extension popup). |
| `astronaut.svg` | Reusable SVG `<symbol>` sprite containing the 7 canonical astronaut poses plus the `astronaut-mini` header mark. |
| `01-welcome.html` | Onboarding welcome screen with waving astronaut, wordmark, tagline, primary/secondary actions, and testnet footer. |
| `02-create-password.html` | Local vault password creation (Empty, Weak, Good, Strong, Mismatch states). |
| `03-backup-show.html` | 24-word recovery phrase display with blur overlay, warning panel, and confirmation checkbox (Hidden, Revealed, Checked states). |
| `04-backup-confirm.html` | Recovery phrase verification for words #6, #12, #18 (Empty, Wrong Word error, Valid states). |
| `05-import-wallet.html` | 24-word phrase import with inline word validation and local vault password setup (Valid Phrase, Invalid Word states). |
| `06-unlock.html` | Vault unlock screen with auto-lock notice (Default, Incorrect password error, Floating-astronaut Loading states). |
| `07-home.html` | Portfolio home screen with Shielded/Unshielded toggle, balance hero, Send/Receive/Sync actions, all 6 DUST Fee Battery states, and Activity list (populated, empty peeking/floating, and syncing states). |
| `08-send.html` | Send flow: Step 1 Form, Step 2 Review, Insufficient DUST error state, and Step 3 Submitted confirmation. |
| `09-receive.html` | Receive screen with Unshielded, Shielded, and DUST tabs, monochrome QR cards, truncated mono addresses, and plain-English explainers. |
| `10-dapp-approval.html` | Standalone 400×600 security approval window: Connect (Unshielded), Connect (Shielded privacy warning), Malicious site warning banner, and Sign Transaction variant. |
| `11-settings.html` | Settings (locked Preview network, disabled gated Mainnet row, Lock now, Connected sites with per-site Revoke, About, Danger zone) + Remove wallet confirmation state. |
| `design-notes.md` | This specification document. |

## 2. Monochrome Palette Table

Every pixel across all 11 screens, CSS rules, icons, QR codes, and astronaut poses is strictly black, white, or neutral gray (`R = G = B`). No hue or accent color exists anywhere.

| Token | Hex / Value | Role |
| :--- | :--- | :--- |
| `--bg` | `#000000` | Popup canvas background, primary button text, active segmented tab text, QR code dark modules |
| `--surface` | `#111111` | Cards, panels, inputs, activity rows, testnet pill background, visor fill |
| `--surface-raised` | `#1A1A1A` | Raised cards, hovered rows, round action buttons, error input surface, high-contrast warning rows |
| `--border` | `#2A2A2A` | 1px card/panel borders, row dividers, battery/meter empty tracks, disabled button fill |
| `--text-muted` | `#6E6E6E` | Muted helper text, disabled labels, weak password bar, dashed unknown-battery border |
| `--text-secondary` | `#B3B3B3` | Secondary text, subtitles, labels, secondary button border, good password bar |
| `--text-primary` | `#FFFFFF` | Primary text, balance numerals, primary button fill, battery charge fill, active borders, 2px focus outlines, QR card background |
| Primary button hover / active | `#E6E6E6` / `#CCCCCC` | Neutral gray luminance step-down for primary button pointer feedback |
| Primary button glow | `0 0 18px rgba(255, 255, 255, 0.05)` | Subtle white-only elevation glow permitted exclusively on `.btn-primary` |

## 3. Typography Scale

System font stacks only (no webfonts):
- **Sans-serif (`--font-sans`):** `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`
- **Monospace (`--font-mono`):** `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace`

| Role | Size | Weight | Line Height | Tracking | Color |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Home Balance Hero | `32px` | `700` | `1.1` | `-0.03em` | `#FFFFFF` |
| Welcome Wordmark / Send Review Total | `26px` | `700` | `1.2` | `-0.025em` | `#FFFFFF` |
| Screen Title (`title-lg`) | `22px` | `700` | `1.2` | `-0.025em` | `#FFFFFF` |
| Battery Percentage (`battery-pct`) | `19px` | `700` | `1.15` | `-0.02em` | `#FFFFFF` |
| Subhead / Section Title (`title-md`) | `16px` | `700` | `1.25` | `-0.015em` | `#FFFFFF` |
| Primary Button / Header Wordmark | `14px` | `600–700` | `1.3` | `-0.01em` | `#000000` / `#FFFFFF` |
| Body Copy / Input Text / Row Titles | `13px` | `400–600` | `1.45` | `0` | `#FFFFFF` / `#B3B3B3` |
| Captions / Helper / Mono Addresses | `12px` | `400–600` | `1.4` | `0` / `-0.01em` | `#B3B3B3` / `#FFFFFF` |
| Uppercase Section Micro-Labels | `11px` | `700` | `1.2` | `0.08em` | `#B3B3B3` |
| Testnet Pill / Locked Badge | `11px` | `600` | `1.2` | `0` | `#B3B3B3` / `#FFFFFF` |

Body text never drops below `12px`. Only uppercase letter-spaced section micro-labels (`BALANCE`, `FEE BATTERY — DUST`, `ACTIVITY`, `NETWORK`, etc.), pills, and `Preview` row tags use `11px` / `10px`.

## 4. Spacing, Shape & Layout System

- **Popup Viewport:** `400px` wide × `600px` tall, flex column (`header` 52px fixed + scrollable `.popup-body` + pinned `.popup-footer`).
- **Side Padding:** `16px` left and right on header, subhead, body, and footer.
- **Card / Section Gap:** `12px` vertical stack gap (`10px` on dense screens like Home and Backup Show).
- **Card Padding:** `12px 14px` standard; `10px 12px` for notices and permission rows.
- **Corner Radii:** `16px` popup shell and QR card, `14px` primary cards, `12px` notices/activity rows, `10px` buttons and inputs, `999px` pills.
- **Borders:** `1px solid #2A2A2A` default; `1.5px solid #FFFFFF` for error/warning/high-contrast emphasis; `2px solid #FFFFFF` with `2px` offset for `:focus-visible`.
- **Starfield Texture:** Subtle tiny white/gray SVG star dots appear **only** in the black header/hero of `01-welcome.html` and the black header of `07-home.html` — nowhere else.

## 5. Astronaut Mascot Sprite (`astronaut.svg`)

All poses share the same rounded-helmet silhouette, dark `#111111` visor with two white star reflections, small backpack, and `2.2px` white line art on `#000000`:

| Symbol ID | Pose | Used On |
| :--- | :--- | :--- |
| `#astronaut-mini` | Helmet-only mini emblem (`28×28`) | Global header (every screen) and Unlock hero |
| `#astronaut-waving` | Pose 1 — Waving | `01-welcome.html` |
| `#astronaut-backup` | Pose 2 — Holding seed phrase card | `03-backup-show.html` |
| `#astronaut-floating` | Pose 3 — Floating with tether | `06-unlock.html` (Loading), `07-home.html` (Syncing & Empty) |
| `#astronaut-battery` | Pose 4 — Holding DUST battery | `07-home.html` (DUST Fee Battery card right edge) |
| `#astronaut-thumbs-up` | Pose 5 — Thumbs-up | `08-send.html` (Step 3 Submitted) |
| `#astronaut-peeking` | Pose 6 — Peeking from behind panel edge | `07-home.html` (Empty activity list) |
| `#astronaut-warning` | Pose 7 — Pointing at warning triangle | `10-dapp-approval.html`, `11-settings.html` (Remove confirm) |

## 6. Component State Matrix (Monochrome Values)

Because color is forbidden, every state is communicated through luminance contrast, border weight, typography weight, iconography, and explicit labels.

| Component | Default | Hover | Active | Disabled | Loading | Error | Empty |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Primary Button (`.btn-primary`)** | Bg `#FFFFFF`, text `#000000`, glow `rgba(255,255,255,0.05)` | Bg `#E6E6E6`, text `#000000` | Bg `#CCCCCC`, text `#000000` | Bg `#2A2A2A`, text `#6E6E6E`, no glow, `not-allowed` | Bg `#2A2A2A`, text `#6E6E6E`, label `"Unlocking…"` + floating astronaut in body | Disabled (`#2A2A2A` / `#6E6E6E`) while blocking error is unresolved | N/A (action button remains disabled until required input exists) |
| **Secondary Button (`.btn-secondary`)** | Bg transparent, border `1px #B3B3B3`, text `#FFFFFF` | Bg `#1A1A1A`, border `1px #FFFFFF`, text `#FFFFFF` | Bg `#111111`, border `1px #FFFFFF`, text `#FFFFFF` | Bg transparent, border `1px #2A2A2A`, text `#6E6E6E` | Border `1px #2A2A2A`, text `#6E6E6E` | Danger/reject emphasis: border `1.5px #FFFFFF`, text `#FFFFFF`, bold `700` | N/A |
| **Text / Password Input (`.input`)** | Bg `#111111`, border `1px #2A2A2A`, text `#FFFFFF`, placeholder `#6E6E6E` | Border `1px #6E6E6E` | Focus: border `1px #FFFFFF` + `0 0 0 1px #FFFFFF` ring | Bg `#0A0A0A`, border `1px #2A2A2A`, text `#6E6E6E` | Read-only / disabled (`#0A0A0A`, `#6E6E6E`) | Bg `#1A1A1A`, border `1.5px #FFFFFF`, warning triangle + bold `#FFFFFF` message below | Placeholder in `#6E6E6E` |
| **DUST Fee Battery (`.battery-card`)** | Card `#111111`, border `1px #2A2A2A`, track `#2A2A2A`, fill `#FFFFFF`, astronaut pose 4 | Card stays calm; `"Register tNIGHT for DUST"` button highlights to `#1A1A1A` / `#FFFFFF` border | Register button press `#111111` | N/A (always readable; actions omitted when At Cap or Generating) | Dashed outline track (`1.5px dashed #6E6E6E`), no fill, `"Unknown"` + `"Sync to see your charge"` | Card `#1A1A1A`, border `1.5px #FFFFFF`, warning icon + `"You need about X DUST..."` | 0% fill (`#2A2A2A` track), `"0% of cap"`, status `"Your tNIGHT is not registered..."` + Register button |
| **Shielded / Unshielded Toggle (`.segmented`)** | Shell `#111111` / `1px #2A2A2A`; active tab bg `#FFFFFF` / text `#000000` (`700`) + icon; inactive text `#B3B3B3` + icon | Inactive tab text `#FFFFFF` | Active tab `#FFFFFF` / `#000000` (on Send, rendered as locked `.world-pill` `#111111` / `1px #2A2A2A`) | Locked badge on Send (`"Locked to Home"` in `#6E6E6E`) | Toggle remains interactive or reflects synced world; balance shows `"Unknown — sync to see"` | N/A | Shows `0 tNIGHT` with icon + label (never distinguished by shade alone) |
| **Activity Row (`.activity-row`)** | Bg `#111111`, border `1px #2A2A2A`, title `#FFFFFF`, sub `#6E6E6E`, `Preview` tag `1px #2A2A2A` / `#B3B3B3` | Bg `#1A1A1A`, border `1px #6E6E6E` | Bg `#111111`, border `1px #FFFFFF` | N/A | Replaced by `.empty-box` with floating astronaut (pose 3) + `"Syncing with Preview (testnet)…"` | Shown as explicit status text if broadcast fails (not fabricated as Sent) | `.empty-box` (`#111111` / `1px #2A2A2A`) with peeking astronaut (pose 6) + `"Nothing here yet — your activity will appear after your first transaction."` |

## 7. Sample Data Used in Mockups (Non-Live Placeholder Data)

All numerical values, addresses, transaction IDs, recovery words, and site origins rendered in the 11 HTML screens are **sample data for layout demonstration only**:

- **Balances:** `5,000 tNIGHT` (Unshielded), `120 tNIGHT` (Shielded), `0 tNIGHT` (empty shielded variant).
- **DUST Fee Battery:** `5.1% of cap` (`1.29 DUST generated of 25 DUST cap`, estimated full date `Dec 8`), `100% of cap` (`25 / 25 DUST`), `32% of cap` (`4.80 / 15 DUST`), `0% of cap` (`0 / 0` and `0 / 25`).
- **Send / Sign Amounts & Fees:** `250 tNIGHT` (`250.000000 tNIGHT` on Review/Submitted), `0.18 DUST` fee, `1.11 / 25 DUST` remaining; Low-DUST error sample `0.42 DUST` required vs. `0.12` available; dApp Sign sample `150.000000 tNIGHT` with `0.21 DUST` fee.
- **Recovery Phrase (24 words):** `orbit velvet canyon harbor linen quartz beacon timber meadow signal anchor glacier copper summit ripple fossil lantern compass pebble cinder voyage horizon silver zenith` (sample words for layout; never use for a real wallet).
- **Addresses & Tx ID:** `mn_preview_unsh1...`, `mn_preview_shld1...`, `mn_preview_dust1...`, and `0x9f3b8c2a1d74e60b5c8a…4e21d9a7` (illustrative Preview address/hash formats).
- **Connected Sites / dApp Origins:** `preview-faucet.midnight.example`, `demo-voting.midnight.example`, `claim-airdrop-fast.example`.

## 8. Undefined Wallet-Model States (Intentionally Not Designed)

Per Section 8.3 of the brief, the following flows and states are **not defined** by the current wallet specification and were intentionally omitted rather than invented:

1. **DUST Registration Confirmation Flow:** Clicking `"Register tNIGHT for DUST"` on the DUST Fee Battery card is a real action, but the brief does not specify whether registration happens immediately, opens a confirmation step, allows partial vs. full tNIGHT registration, or how its fee is handled when DUST is `0`.
2. **Shielding / Unshielding Transfer Flow:** The brief defines separate Unshielded and Shielded balances and locks Send to the world selected on Home, but does not define a dedicated screen for converting unshielded tNIGHT into shielded tNIGHT (or vice versa).
3. **Transaction Detail View & Explorer Link:** Clicking an Activity row or `"View activity"` does not have a defined transaction detail drawer or Preview block-explorer URL schema.
4. **Broadcast Failure / Network Offline Recovery:** The brief defines `"Submitted to Preview (testnet)"` and `"Unknown — sync to see"`, but does not define retry semantics or error copy for RPC timeouts, offline mode, or rejected transactions post-submission.
5. **Password Change & Recovery Phrase Re-View in Settings:** Settings specifies Network, Lock now, Connected sites, About, and Remove wallet, but does not define re-authenticating to view the recovery phrase or changing the local vault password.
6. **Multi-Account / Sub-Account Management:** The brief describes a single local vault and single Unshielded/Shielded/DUST address set; account creation or switching is undefined.
7. **Failed / Dropped Activity Row State:** Activity rows specify `Pending` vs. `Confirmed`, but do not define a failed/reverted transaction row state.
8. **Send Address Error Copy:** Screen 8 specifies the valid Preview address indicator (`"this is a Preview address"`), but does not specify exact error copy for malformed addresses, mainnet addresses, or cross-world address mismatches (e.g., pasting a Shielded address while in Unshielded mode).
