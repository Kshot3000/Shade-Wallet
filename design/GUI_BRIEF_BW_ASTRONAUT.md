# PROMPT FOR GEMINI — Shade Wallet GUI design (black & white, astronaut)

You are the product designer for **Shade Wallet**, a browser-extension
wallet for the **Midnight** blockchain. Read this whole brief before
designing anything. Your output will be handed to developers who will
implement it pixel-for-pixel in a real Chrome/Brave extension, so every
screen, state, and label you produce must correspond to something the
real wallet actually does. Nothing decorative-but-fake survives review.

## 1. What Shade Wallet is

- A non-custodial wallet that lives in the browser as an extension
  popup (like Phantom on Solana or MetaMask). The user's keys never
  leave their device; the wallet stores only an encrypted vault file
  locally, unlocked by a password.
- Midnight is a privacy blockchain. Unlike Solana, an account has TWO
  kinds of balance:
  - **Unshielded** — public, visible to anyone, like a normal chain.
  - **Shielded** — private; amounts and history are hidden by
    zero-knowledge proofs. Only the owner sees them.
- The only asset in this version is **NIGHT**, Midnight's token. On the
  test network it is called **tNIGHT** and has no monetary value.
- Fees on Midnight are NOT paid in NIGHT. They are paid in **DUST**, a
  second, special resource:
  - DUST cannot be bought, sold, sent, or transferred. It is generated
    slowly and automatically by NIGHT that has been **registered** for
    DUST generation, up to a maximum cap (like a battery charging).
  - Every transaction drains some DUST (like a battery discharging).
  - If your DUST battery is empty, you cannot transact until it
    recharges. This is the single most confusing thing for new
    Midnight users, so Shade's signature UI element is the **DUST Fee
    Battery** (Section 5) that makes it obvious.
- The wallet currently runs ONLY on **Midnight Preview**, a public
  test network ("testnet"). It is not connected to mainnet, and no
  screen may imply that it is.

## 2. The design benchmark

- **Benchmark: Phantom wallet (Solana)** — for user-experience quality
  only: its calm confidence, obvious primary actions, big readable
  balances, gentle confirmations, and the feeling that the wallet
  never makes you guess. Match that standard of clarity and polish.
- **Do NOT copy Phantom's identity.** No ghost mascot, no purple, no
  Phantom layouts copied screen-for-screen. Shade has its own look
  (Section 3) wearing Phantom-level polish.

## 3. Visual identity — STRICTLY BLACK AND WHITE

- **Monochrome only.** The entire GUI is black, white, and grays.
  No accent colors anywhere: no purple, blue, green, red, or gold —
  not for buttons, not for charts, not for success/error states.
  Success is a white check / astronaut thumbs-up; errors are a bold
  white-on-black or black-on-white notice with an unmistakable icon
  and plain words. Emphasis comes from contrast, size, weight, and
  spacing — like a bold black-and-white poster or a newspaper.
- **Palette (use exactly these):**
  - Background: `#000000`
  - Panel/card surface: `#111111`, raised card `#1A1A1A`
  - Borders/dividers: `#2A2A2A`
  - Primary text: `#FFFFFF`
  - Secondary text: `#B3B3B3`
  - Muted/disabled text and tracks: `#6E6E6E`
  - Primary button: white background `#FFFFFF`, black text
  - Secondary button: transparent, 1px white/gray border, white text
  - Battery/bar track: `#2A2A2A`; fill: `#FFFFFF`
- **Mascot: a little astronaut** — he is the logo and the guide.
  - Style: simple friendly line art, white strokes on black, rounded
    forms. Round helmet with a dark visor; two tiny white star dots
    reflected in the visor; small backpack; short proportions (head
    large relative to body) but never babyish or cartoonish-noisy.
  - Draw him once as a clean reusable **inline SVG** and provide these
    poses as variants of the same character: (1) waving (welcome),
    (2) holding a card/seed phrase (backup), (3) floating with a
    tether (loading/sync/empty states), (4) holding the DUST battery
    (DUST panel), (5) thumbs-up (success), (6) peeking from behind a
    panel edge (empty activity list), (7) pointing at a warning
    triangle (approval/security screens).
  - He appears in headers and empty/loading states, small and
    tasteful. He never replaces labels or hides information.
- **Texture:** a few tiny white star dots scattered in the black of
  the welcome and home headers only. Subtle. Nowhere else.
- **Typography:** system sans-serif stack only (no webfonts). Big,
  confident balance numerals; medium titles; uppercase 11px
  letter-spaced micro-labels for section headers ("BALANCE",
  "FEE BATTERY", "ACTIVITY"). Body text never below 12px.
- **Shape language:** 12–16px rounded corners on cards, 10px on
  buttons, 1px borders in `#2A2A2A`, soft depth from surface contrast
  (no colored shadows; a faint white/5% glow is acceptable on the
  primary button only).
- **Layout:** popup is **400px wide × 600px tall** (design at exactly
  this size). 16px side padding, 12px card gaps, one primary action
  per screen, primary button pinned near the bottom where a flow has
  a single next step.

## 4. Global rules every screen obeys

- A slim header on every screen: astronaut mini-logo + "Shade Wallet"
  wordmark on the left; on the right a pill that reads
  **"Preview (testnet)"** — always visible, never removable.
- Every amount is labelled with its asset and kind: e.g.
  "5,000 tNIGHT", "Shielded · 120 tNIGHT", "DUST 1.29 / 25".
  NIGHT amounts use thousands separators and at most 2 decimals in
  summaries (full precision available on detail/confirm screens).
- **Honesty rules (hard requirements, they exist because a previous
  design round broke them):**
  - Never show a USD price or any fiat value. tNIGHT is worthless
    testnet token; pricing it would be a lie.
  - Never invent tokens, features, or screens: no swaps, no staking,
    no NFTs, no "portfolio value", no other chains.
  - Never show a state the wallet cannot know. If data has not been
    synced yet, the design must have an explicit "Unknown — sync to
    see" state. A battery with unknown charge shows an EMPTY-OUTLINE
    battery labelled "Unknown", never a guessed percentage.
  - No fake success screens: a "sent" state exists only as the
    post-broadcast confirmation in the Send flow, worded
    "Submitted to Preview (testnet)".
  - Sample/example numbers in mockups are fine for layout, but the
    design-notes file must say they are sample data.
- **Accessibility:** white-on-black contrast everywhere; focus rings
  are 2px white outlines; shielded vs unshielded is NEVER distinguished
  by shade alone — always icon + text label (eye-open icon +
  "Unshielded", shield/eye-closed icon + "Shielded").
- **Technical constraints for deliverables:** plain HTML + one shared
  CSS file; NO Tailwind, NO CDN links, NO external fonts or images
  (the extension forbids remote code); icons and the astronaut are
  inline SVG; everything must work at 400×600 with no horizontal
  scroll; loading states use the floating-astronaut pose, not
  spinners with color.

## 5. The DUST Fee Battery (signature component — get this right)

A card on the Home screen, and a compact version in the Send review
step. It shows, top to bottom:
1. Micro-label "FEE BATTERY — DUST" and a battery icon whose white
   fill width equals the charge percentage.
2. Big percentage of cap (e.g. "5.1% of cap") and the amounts line:
   "1.29 DUST generated of 25 DUST cap".
3. A status line that is exactly one of these real states:
   - **Generating** — "Charging from your registered tNIGHT ·
     full around Dec 8" (an estimated date is allowed ONLY when the
     wallet computed it from the real generation rate).
   - **At cap** — "Fully charged".
   - **Registered, not started** — "Registered — charging will begin
     shortly".
   - **Not registered** — "Your tNIGHT is not registered, so it
     generates no DUST." + a clear **"Register tNIGHT for DUST"**
     button (this is a real action the wallet performs).
   - **Mixed** — "Some tNIGHT is registered, some is not." + the same
     Register button.
   - **Unknown** — battery outline only, "Sync to see your charge".
4. One plain-English footnote, always present: "Fees are paid in
   DUST, not NIGHT. DUST can't be sent or sold — it only powers
   your transactions."
5. Astronaut pose (4) — holding the battery — sits at the card's
   right edge, small.

## 6. Screens to design (design ALL of them, in this order)

1. **Welcome** — astronaut waving, wordmark, one-line tagline
   ("Midnight, made simple."), white "Create new wallet" button,
   outline "Import wallet" button, testnet pill, tiny footer:
   "Testnet only — tNIGHT has no value."
2. **Create password** — password + confirm fields, monochrome
   strength meter (gray-to-white bar + words "Weak/Good/Strong"),
   note "This password encrypts your wallet on this device only.",
   Create button (disabled state until valid).
3. **Backup — show recovery phrase** — warning panel ("Anyone with
   these 24 words owns your wallet. Shade can never recover them."),
   24-word numbered grid, blur overlay with "Tap to reveal" before
   showing, astronaut holding the card, checkbox "I saved my phrase
   somewhere safe", Continue (disabled until checked).
4. **Backup — confirm** — "Type the missing words" with words #6,
   #12, #18 blanked as inputs, error state for a wrong word,
   Confirm button.
5. **Import wallet** — 24-word paste/typing area, inline validation
   state ("Phrase looks complete" / "Word 7 is not a valid word"),
   password fields as in screen 2, Import button.
6. **Unlock** — astronaut mini-logo, password field, Unlock button,
   line: "Auto-locks after 15 minutes idle.", error state
   ("Wrong password — N attempts are not limited, take your time"
   is NOT allowed copy; use simply "Incorrect password.").
7. **Home / portfolio** — header (Section 4); Shielded/Unshielded
   toggle (segmented control with icons + labels); big total balance
   for the selected world ("5,000 tNIGHT") with the other world's
   balance as a smaller line; three round action buttons
   **Send / Receive / Sync** with icons; the DUST Fee Battery card
   (Section 5); "Activity" list (rows: direction icon, "Sent /
   Received", amount, "Preview" tag, pending vs confirmed state);
   **empty state**: floating astronaut + "Nothing here yet — your
   activity will appear after your first transaction."
8. **Send** — step 1 form: To address field (with "this is a
   Preview address" validation state), Amount field with MAX button,
   Shielded/Unshielded indicator locked to the world chosen on Home;
   step 2 review: From/To/Amount rows, "Network fee" row showing
   DUST cost next to a compact battery, total; white "Confirm send"
   button; step 3 submitted state: astronaut thumbs-up,
   "Submitted to Preview (testnet)", transaction id in mono type
   with copy button, "View activity" button. Include the
   insufficient-DUST error state: battery card turns to the
   "not enough charge" message — "You need about X DUST for this
   fee; your battery has Y. It recharges from registered tNIGHT."
9. **Receive** — three tabs (Unshielded / Shielded / DUST), each:
   QR code (black modules on a white rounded card), the full address
   in mono type (truncated middle with copy button), one-line
   explainer per tab of what this address is for.
10. **dApp connect approval** (opens as its own window, design at
    400×600 too) — the security screen; make it Phantom-quality
    clear: site origin in bold with its favicon placeholder,
    astronaut pointing at the details; a plain-English list titled
    "This site is asking to:" with rows like "See your unshielded
    address", "See your unshielded balance", and for shielded
    requests a bold warning row "Share SHIELDED information —
    this reduces your privacy"; a separate design for the
    **sign-transaction** variant listing exactly what will be sent,
    to whom, and the DUST fee; Reject (outline) and Approve (white)
    buttons, Reject visually safer/equal weight. Include a
    "malicious site" warning variant: bold banner "This site is
    asking for more than it needs."
11. **Settings** — rows: Network ("Preview (testnet)" — locked, with
    a disabled "Mainnet" row labelled "Mainnet (gated) — not
    available yet"), Lock now, Connected sites (list with per-site
    Revoke), About ("Shade Wallet — Preview build"), and a
    danger-zone row "Remove wallet from this device" with its
    confirm state.

## 7. Component states to include in the design-notes

For buttons, inputs, the battery, the toggle, and activity rows,
show: default, hover, active, disabled, loading (astronaut float),
error, and empty states. Note the exact gray/white value used for
each state — monochrome state design is the hard part of this brief;
solve it with weight, borders, and labels, not color.

## 8. Deliverables (exactly these)

1. One HTML file per screen (11 files), all sharing ONE CSS file,
   built only from Sections 3–7 rules. Inline SVG for all icons and
   the astronaut poses.
2. `astronaut.svg` sprite: the 7 poses from Section 3 as separate
   symbol groups.
3. `design-notes.md`: palette table, type scale, spacing system,
   component-state table, the list of sample numbers you used
   (marked as sample data), and any state you could NOT design
   because the brief's wallet model doesn't define it (list them —
   do not invent a design for undefined behavior).

## 9. Final check before you deliver

Re-read Section 4's honesty rules and Section 3's palette. If any
pixel is not black, white, or gray; if any token other than NIGHT /
tNIGHT / DUST appears; if any price, swap, stake, NFT, or mainnet
claim appears; if the battery ever shows a charge the wallet hasn't
synced — fix it before delivering. The goal: Phantom's ease, a
black-and-white newspaper's honesty, and a little astronaut you'd
trust to hold your keys.
