import {
  dustBatteryLevel,
  formatDustAmount,
  formatNightAmount,
  formatSubunits,
  nightAmount,
  parseNightAmount,
  registrationLabel,
  shadeZoneGateMessage,
  SHADE_ZONE_DEFAULT_RADIUS_M,
  SHADE_ZONE_MIN_RADIUS_M,
  SHADE_ZONE_CHANGE_DELAY_MS,
  SHADE_ZONE_SPOOF_NOTICE,
  PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE,
  SHADE_ZONE_REQUIRED_MESSAGE,
  type GeoFix,
  type PreviewActivityEntry,
  type PreviewChainHead,
  type ShadeZone,
  type WalletBalances,
} from "@shade-wallet/core";
import { ExtensionWallet, type ShellScreen, type ShellSnapshot } from "../controller.js";
import { desktopDeviceShare } from "../device-share-bridge.js";
import { copyAddress, qrDataUrl } from "./qr.js";
import { createWalletStore } from "../host-storage.js";
import { browserPrfProvider, browserPrfSupport } from "../webauthn-prf.js";
import { geoGateOf, readBrowserFix } from "../geo.js";

const AUTO_LOCK_CHECK_MS = 1_000;

// H13 slice 2: on the desktop shell the wallet is created/unlocked as vault v2
// with a DPAPI-protected device share; elsewhere (plain extension host) the
// bridge is absent and behaviour is unchanged (v1).
const deviceShare = desktopDeviceShare();
const wallet = new ExtensionWallet(createWalletStore(), deviceShare ? { deviceShare } : {});
const screens = document.getElementById("screens") as HTMLElement;
const errorEl = document.getElementById("error") as HTMLElement;
const banner = document.getElementById("banner") as HTMLElement;
const networkLabel = document.getElementById("network-label") as HTMLElement;

/** Little astronaut mascot (Gemini black-and-white GUI design): poses are
 * symbols in the sprite inlined in popup.html (design/gemini-bw/astronaut.svg). */
function astroSvg(cls: string, pose = "astronaut-waving"): string {
  return `<svg class="${cls}" aria-hidden="true"><use href="#${pose}"/></svg>`;
}

function showError(message: string): void {
  errorEl.hidden = !message;
  errorEl.textContent = message;
}

function field(id: string): string {
  return (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement).value;
}

/** Last geolocation fix captured during Shade Zone setup (create/import). */
let setupFix: GeoFix | null = null;
let autoZoneCheckStarted = false;

/**
 * Required baseline at create and import (white paper v0.2): a Shade Zone,
 * the password, and a passkey with the WebAuthn PRF extension. No opt-out,
 * no Basic/Standard tier, no TOTP fallback.
 */
function baselineSetupMarkup(): string {
  return `
        <h2>Shade Zone (required)</h2>
        <div id="shade-zone-setup">
          <p class="note">Every Shade wallet has a Shade Zone: a spot plus a radius. Shade will not open this wallet unless the device is inside it. ${escapeHtml(SHADE_ZONE_SPOOF_NOTICE)} Minimum radius ${SHADE_ZONE_MIN_RADIUS_M} m, default ${SHADE_ZONE_DEFAULT_RADIUS_M} m.</p>
          <label for="shade-zone-radius">Radius (meters)</label>
          <input id="shade-zone-radius" type="number" min="${SHADE_ZONE_MIN_RADIUS_M}" value="${SHADE_ZONE_DEFAULT_RADIUS_M}" />
          <button id="use-location" class="secondary" type="button">Use my current location</button>
          <p id="zone-fix-status" class="note"></p>
        </div>
        <h2>Passkey (required)</h2>
        <p id="passkey-requirement" class="note">Every Shade wallet also needs a passkey that supports the WebAuthn PRF extension. The passkey adds real key material to your password. Your browser will ask for it when you continue. A device without passkey PRF support cannot create a Shade wallet. There is no TOTP or password-only option.</p>
        <p id="prf-unsupported" class="note" role="alert" hidden>${escapeHtml(PRF_REQUIRED_FOR_NEW_WALLET_MESSAGE)}</p>`;
}

function readRequiredShadeZone(): ShadeZone {
  if (!setupFix) {
    throw new Error(SHADE_ZONE_REQUIRED_MESSAGE);
  }
  const raw = Number((document.getElementById("shade-zone-radius") as HTMLInputElement).value);
  return {
    latitude: setupFix.latitude,
    longitude: setupFix.longitude,
    radiusMeters: raw,
  };
}

/** If the browser plainly reports no PRF support, say so and disable create/import. */
function checkPrfSupport(buttonId: "do-create" | "do-import"): void {
  void browserPrfSupport().then((support) => {
    if (support !== "unsupported") return;
    const note = document.getElementById("prf-unsupported");
    const button = document.getElementById(buttonId) as HTMLButtonElement | null;
    if (note) note.hidden = false;
    if (button) button.disabled = true;
  });
}

async function confirmShadeZone(): Promise<void> {
  try {
    const fix = await readBrowserFix();
    const result = await wallet.checkShadeZone(fix);
    if (!result.ok) {
      throw new Error(result.message);
    }
  } catch (err) {
    const gate = geoGateOf(err);
    if (gate) {
      const result = wallet.failShadeZone(gate);
      render(); // show the gate's reason on the Shade Zone screen, not only in the error line
      throw new Error(result.message);
    }
    // A refusal (outside the zone, low accuracy) already recorded its gate result.
    if (wallet.snapshot().shadeZoneGate) render();
    throw err;
  }
}

async function run(action: () => Promise<void>): Promise<void> {
  showError("");
  try {
    await action();
    render();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Something went wrong.";
    showError(message);
  }
}

function renderScreen(screen: PopupScreen): string {
  const snap = wallet.snapshot();
  if (screen === "welcome") {
    return `
      <div class="stack" data-shade-screen="welcome" data-shade-enter>
        <div class="shade-orbit-stage" aria-hidden="true"><svg class="welcome-astro shade-float" aria-hidden="true"><use href="#astronaut-waving"/><use class="shade-visor-dim" href="#astronaut-waving-visor-dim"/></svg></div>
        <div class="shade-welcome-copy">
          <h2>Get started</h2>
          <p class="note">Midnight, made simple. Create a new testnet wallet, or import a 24-word phrase. Do not use a seed that holds real funds.</p>
          <p class="note">Every Shade wallet needs a Shade Zone, a password and a passkey with WebAuthn PRF support.</p>
        </div>
        <div class="shade-welcome-actions">
          <button id="go-create" type="button">Create wallet</button>
          <button id="go-import" class="secondary" type="button">Import wallet</button>
        </div>
      </div>`;
  }
  if (screen === "create-password") {
    return `
      <div class="stack">
        <h2>Create a password</h2>
        <label for="password">Password (at least 8 characters)</label>
        <input id="password" type="password" autocomplete="new-password" />
        <label for="password2">Confirm password</label>
        <input id="password2" type="password" autocomplete="new-password" />
        ${baselineSetupMarkup()}
        <button id="do-create" type="button">Create testnet wallet with passkey</button>
        <button id="back-welcome" class="secondary" type="button">Back</button>
      </div>`;
  }
  if (screen === "show-recovery") {
    return recoveryCodeMarkup(snap.pendingRecoveryCode ?? "");
  }
  if (screen === "show-backup") {
    return `
      <div class="stack">
        <h2>Write down your secret phrase</h2>
        <p class="note">Shown once until you confirm it. Never share it, and never use this phrase on mainnet.</p>
        <pre class="mnemonic">${escapeHtml(snap.mnemonicToConfirm ?? "")}</pre>
        <button id="go-confirm" type="button">I have written it down</button>
      </div>`;
  }
  if (screen === "confirm-backup") {
    return `
      <div class="stack">
        <h2>Confirm your secret phrase</h2>
        <label for="confirm-phrase">Type the 24 words</label>
        <textarea id="confirm-phrase" spellcheck="false"></textarea>
        <button id="do-confirm" type="button">Confirm backup</button>
      </div>`;
  }
  if (screen === "import") {
    return `
      <div class="stack">
        <h2>Import a testnet wallet</h2>
        <label for="import-phrase">24-word secret phrase</label>
        <textarea id="import-phrase" spellcheck="false"></textarea>
        <label for="password">Password (at least 8 characters)</label>
        <input id="password" type="password" autocomplete="new-password" />
        ${baselineSetupMarkup()}
        <button id="do-import" type="button">Import with passkey</button>
        <button id="back-welcome" class="secondary" type="button">Back</button>
      </div>`;
  }
  if (screen === "unlock") {
    if (snap.hasShadeZone && !snap.shadeMode) {
      const msg = snap.shadeZoneGate && !snap.shadeZoneGate.ok
        ? snap.shadeZoneGate.message
        : "Check your Shade Zone to open this wallet. Shade will not show the password form until you are inside it.";
      return `
      <div class="stack">
        <h2>Shade Zone</h2>
        <p class="note">${escapeHtml(msg)}</p>
        <p class="note">${escapeHtml(SHADE_ZONE_SPOOF_NOTICE)}</p>
        <button id="check-shade-zone" type="button">Check Shade Zone</button>
      </div>`;
    }
    const mode = snap.hasShadeZone && snap.shadeMode
      ? `<p class="note">${escapeHtml(snap.shadeZoneGate?.message ?? "Shade Mode — you are inside your Shade Zone.")}</p>`
      : "";
    const missing = renderMissingBaseline(snap);
    return `
      <div class="stack">
        <h2>Unlock</h2>
        ${mode}
        ${missing}
        <label for="password">Password</label>
        <input id="password" type="password" autocomplete="current-password" />
        ${snap.hasSecondFactor ? `
        <p class="note">This wallet needs your passkey (or a recovery code) as well as the password. The passkey is key material, not just a check. Shade does not offer TOTP.</p>
        <button id="do-unlock-passkey" type="button">Unlock with passkey</button>
        <label for="recovery-code">Recovery code (optional)</label>
        <input id="recovery-code" type="text" autocomplete="off" spellcheck="false" />
        <button id="do-unlock-recovery" class="secondary" type="button">Unlock with recovery code</button>
        ` : `<button id="do-unlock" type="button">Unlock</button>`}
      </div>`;
  }
  if (screen === "receive") {
    const addr = receiveAddress(snap.addresses, receiveKind);
    return `
      <div class="stack">
        <h2>Receive</h2>
        <p class="note">Preview (testnet) only. Share the address that matches the asset being sent to you. This is not a mainnet address. The QR is generated on this device.</p>
        <div class="kind-tabs">
          <button id="recv-unshielded" type="button"${receiveKind === "unshielded" ? "" : " class=\"secondary\""}>Unshielded</button>
          <button id="recv-shielded" type="button"${receiveKind === "shielded" ? "" : " class=\"secondary\""}>Shielded</button>
          <button id="recv-dust" type="button"${receiveKind === "dust" ? "" : " class=\"secondary\""}>DUST</button>
        </div>
        <div class="qr-wrap"><img id="receive-qr" alt="Receive address QR" /><div class="addr"><span>${receiveKind}</span>${escapeHtml(addr ?? "Unavailable")}</div></div>
        <div class="copy-row">
          <button id="copy-address" type="button"${addr ? "" : " disabled"}>Copy address</button>
          <button id="back-home" class="secondary" type="button">Back</button>
        </div>
      </div>`;
  }
  if (screen === "send") {
    return `
      <div class="stack">
        <h2>Send</h2>
        <p class="note">${sendDraft.channel === "shielded" ? "Shielded" : "Unshielded"} tNIGHT on Preview (testnet) only. Mainnet is refused. The transaction is proved on a local proof server at :6301. Keep this popup open until it confirms.</p>
        <div class="actions">
          <button id="send-unshielded" type="button"${sendDraft.channel === "unshielded" ? "" : " class=\"secondary\""}>Unshielded</button>
          <button id="send-shielded" type="button"${sendDraft.channel === "shielded" ? "" : " class=\"secondary\""}>Shielded</button>
        </div>
        <label for="send-to">Preview ${sendDraft.channel} address</label>
        <input id="send-to" type="text" autocomplete="off" spellcheck="false" value="${escapeHtml(sendDraft.to)}" />
        <label for="send-amount">Amount (tNIGHT)</label>
        <input id="send-amount" type="text" inputmode="decimal" autocomplete="off" value="${escapeHtml(sendDraft.amount)}" />
        <div class="actions">
          <button id="go-send-confirm" type="button">Review</button>
          <button id="back-home" class="secondary" type="button">Cancel</button>
        </div>
      </div>`;
  }
  if (screen === "send-confirm") {
    let preview = "";
    try {
      preview = formatNightAmount(parseNightAmount(sendDraft.amount));
    } catch (err) {
      preview = err instanceof Error ? err.message : "Invalid amount.";
    }
    return `
      <div class="stack">
        <h2>Confirm send</h2>
        <p class="note">This is a real Preview (testnet) ${sendDraft.channel} transaction. If unshielded tNIGHT is not yet registered for DUST, Shade will register it first so fees can be paid. Mainnet is refused.</p>
        <div class="confirm-row"><span>Network</span>Preview (testnet)</div>
        <div class="confirm-row"><span>Channel</span>${sendDraft.channel === "shielded" ? "Shielded tNIGHT" : "Unshielded tNIGHT"}</div>
        <div class="confirm-row"><span>To</span><div class="origin">${escapeHtml(sendDraft.to)}</div></div>
        <div class="confirm-row"><span>Amount</span>${escapeHtml(preview)} (${escapeHtml(safeSubunits(sendDraft.amount))} subunits)</div>
        <div class="confirm-row"><span>DUST fee (estimate)</span>${escapeHtml(feeEstimateLabel(wallet.snapshot()))}</div>
        <p class="note">This fee is paid in DUST, not tNIGHT. It is an estimate computed before signing; the proven transaction may differ slightly.</p>
        <div class="actions">
          <button id="do-send" type="button"${wallet.snapshot().sending || wallet.snapshot().feeEstimating ? " disabled" : ""}>Confirm send</button>
          <button id="back-send" class="secondary" type="button">Back</button>
        </div>
      </div>`;
  }
  if (screen === "send-result") {
    const sent = snap.lastSend;
    return `
      <div class="stack" data-shade-enter>
        <div class="shade-receipt-astro">${astroSvg("receipt-astro", "astronaut-thumbs-up")}</div>
        <h2>Sent</h2>
        <p class="note">Preview (testnet) ${sent?.channel === "shielded" ? "shielded" : "unshielded"} transfer. Verify the transaction on the indexer before considering it final.</p>
        <div class="confirm-row"><span>Channel</span>${sent?.channel === "shielded" ? "Shielded tNIGHT" : "Unshielded tNIGHT"}</div>
        <div class="confirm-row"><span>Amount</span>${sent ? escapeHtml(formatNightAmount(sent.amount)) : "—"}</div>
        <div class="confirm-row"><span>To</span><div class="origin">${escapeHtml(sent?.to ?? "")}</div></div>
        <div class="confirm-row"><span>Transaction id</span><div class="txid">${escapeHtml(sent?.txId ?? "")}</div></div>
        <div class="confirm-row"><span>Block</span>${sent ? escapeHtml(String(sent.transaction.blockHeight)) : "—"}</div>
        ${sent?.dustRegistrationTxId ? `<div class="confirm-row"><span>DUST registration id</span><div class="txid">${escapeHtml(sent.dustRegistrationTxId)}</div></div>` : ""}
        <button id="back-home" type="button">Done</button>
      </div>`;
  }
  if (snap.pendingRecoveryCode) {
    return recoveryCodeMarkup(snap.pendingRecoveryCode);
  }
  const a = snap.addresses;
  return `
    <div class="stack" data-shade-enter>
      ${renderZoneChangeBanner(snap)}
      ${renderMissingBaseline(snap)}
      <div class="shade-section-head">
        <h2>Balances</h2>
        <button id="do-sync" type="button"${snap.syncing ? " disabled" : ""}>${snap.syncing ? "Syncing…" : "Sync Preview balances"}</button>
      </div>
      ${renderBalances(snap.balances, snap.syncing, snap.chainHead)}
      <div class="actions">
        <button id="go-send" type="button">Send</button>
        <button id="go-receive" class="secondary" type="button">Receive</button>
      </div>
      ${renderDustPanel(snap)}
      ${renderActivity(snap.balances)}
      <p class="sync-meta">${escapeHtml(syncStatus(snap.balances, snap.syncing, snap.syncError, snap.chainHead))}</p>
      <h2>Addresses</h2>
      <p class="note">These are your Preview (testnet) addresses. Amounts are ledger subunits.</p>
      <div class="addr"><span>Unshielded</span>${escapeHtml(a?.unshielded ?? "Unavailable")}</div>
      <div class="addr shielded"><span>Shielded</span>${escapeHtml(a?.shielded ?? "Unavailable")}</div>
      <div class="addr dust"><span>DUST</span>${escapeHtml(a?.dust ?? "Unavailable")}</div>
      <h2>Connected sites</h2>
      <p class="note">Approved sites can read your Preview (testnet) addresses and cached balances. Balancing, proving, and submitting a transaction still needs a separate approval with a clear summary. connect('mainnet') is refused.</p>
      <div id="connected-sites"><p class="note">Loading…</p></div>
      ${renderZoneSection(snap)}
      <h2>Passkey 2FA</h2>
      ${snap.hasSecondFactor
        ? `<p class="note">Passkey 2FA is on. Opening this wallet needs the password and the passkey (or your recovery code). Shade does not offer TOTP.</p>`
        : `<p class="note">This older wallet has no passkey yet. New Shade wallets require one. A WebAuthn passkey with the PRF extension becomes real key material, combined with your password. If your authenticator does not support PRF, Shade will refuse and will not offer TOTP.</p>
      <label for="enable-passkey-password">Password (required to re-encrypt)</label>
      <input id="enable-passkey-password" type="password" autocomplete="current-password" />
      <button id="enable-passkey" class="secondary" type="button">Enable passkey 2FA</button>`}
      <button id="do-lock" class="secondary" type="button">Lock</button>
    </div>`;
}


function recoveryCodeMarkup(code: string): string {
  return `
      <div class="stack">
        <h2>Save your recovery code</h2>
        <p class="note">Shown once. This is an offline backup share for your passkey: with your password (inside your Shade Zone) it opens the wallet if the passkey is lost. Store it offline. Shade does not keep a copy. If you close this popup now, you will need the passkey to unlock.</p>
        <pre class="mnemonic">${escapeHtml(code)}</pre>
        <button id="confirm-recovery" type="button">I have saved the recovery code</button>
      </div>`;
}

/** Older wallets made before the baseline was required still open; say what they lack. */
function renderMissingBaseline(snap: ShellSnapshot): string {
  if (snap.missingBaseline.length === 0) return "";
  const names = snap.missingBaseline.map((layer) => (layer === "shade-zone" ? "a Shade Zone" : "a passkey")).join(" or ");
  return `<p id="baseline-missing" class="note" role="status">This wallet was made before every Shade wallet needed a Shade Zone, a password and a passkey. It does not have ${names} yet. It still opens as before so you are not locked out; a step to add the missing layers is coming.</p>`;
}

function formatZoneTime(ms: number): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(ms));
}

function renderZoneChangeBanner(snap: ShellSnapshot): string {
  const zc = snap.zoneChange;
  if (!snap.hasShadeZone || !zc || zc.status === "none") return "";
  if (zc.status === "invalid") {
    return `<div id="zone-change-banner" class="note" role="alert" data-zone-change="invalid"><strong>Zone change problem.</strong> ${escapeHtml(zc.message)} <button id="cancel-zone-change" type="button">Clear it</button></div>`;
  }
  const what = zc.action === "remove" ? "Zone removal" : "Zone change";
  const when = formatZoneTime(zc.effectiveAt);
  const due = zc.status === "due" ? " It is due and will apply on the next unlock." : "";
  return `<div id="zone-change-banner" class="note" role="alert" data-zone-change="${zc.status}"><strong>${what} pending</strong>, takes effect at ${escapeHtml(when)}; cancel if this wasn't you. Your current zone keeps protecting the wallet until then.${due} <button id="cancel-zone-change" type="button">Cancel zone change</button></div>`;
}

function renderZoneSection(snap: ShellSnapshot): string {
  if (!snap.hasShadeZone) return "";
  const hours = Math.round(SHADE_ZONE_CHANGE_DELAY_MS / 3_600_000);
  const pending = snap.zoneChange && snap.zoneChange.status !== "none" && snap.zoneChange.status !== "invalid";
  const actions = pending
    ? `<p class="note">A change is already pending. Cancel it above to start a different one.</p>`
    : `<label for="zone-change-radius">New radius (meters)</label>
      <input id="zone-change-radius" type="number" min="${SHADE_ZONE_MIN_RADIUS_M}" value="${SHADE_ZONE_DEFAULT_RADIUS_M}" />
      <button id="start-zone-change" class="secondary" type="button">Move zone to my current location</button>`;
  return `<h2>Shade Zone</h2>
      <p class="note">Your Shade Zone is part of the required baseline: you can move it, but not remove it. Moving it takes ${hours} hours to take effect, and you can cancel during that time. This slows down someone who gets into an unlocked wallet; it does not stop an attacker who has your password, passkey and location and simply waits. ${escapeHtml(SHADE_ZONE_SPOOF_NOTICE)}</p>
      ${actions}`;
}

function renderBalances(
  balances: WalletBalances | null,
  syncing: boolean,
  _head: PreviewChainHead | null,
): string {
  const unshielded = balances ? nightAmount(balances.unshielded.tokens) : null;
  const shieldedTotal = balances
    ? balances.shielded.tokens.reduce((sum, token) => sum + BigInt(token.amount), 0n).toString()
    : null;
  const dust = balances?.dust.amount ?? null;
  const row = (kind: string, label: string, amount: string | null, unit: string) => `
      <div class="bal ${kind}">
        <span class="label">${label}</span>
        <div><span class="amount">${amount === null ? (syncing ? "…" : "—") : escapeHtml(formatSubunits(amount))}</span><span class="unit">${unit}</span></div>
      </div>`;
  return `<div class="balances">
    ${row("", "Unshielded tNIGHT", unshielded, "subunits")}
    ${row("shielded", "Shielded", shieldedTotal, "subunits")}
    ${row("dust", "DUST", dust, "subunits")}
  </div>`;
}



function renderActivity(balances: WalletBalances | null): string {
  const rows = balances?.activity ?? [];
  if (!balances) {
    return `<div class="activity-panel"><h2>Activity</h2><p class="note">Sync Preview balances to load recent transactions from the indexer via the facade.</p></div>`;
  }
  if (rows.length === 0) {
    return `<div class="activity-panel"><h2>Activity</h2><p class="note">No transactions were recorded in this Preview (testnet) sync yet.</p></div>`;
  }
  const items = rows.map(activityRow).join("");
  return `<div class="activity-panel"><h2>Activity</h2><p class="note">Recent Preview (testnet) transactions recorded during the last facade sync.</p>${items}</div>`;
}

function activityRow(entry: PreviewActivityEntry): string {
  const when = entry.timestamp ? formatActivityTime(entry.timestamp) : "Time unknown";
  const block = entry.blockHeight !== null ? `Block ${entry.blockHeight.toLocaleString("en-US")}` : "Unconfirmed";
  const created = entry.unshieldedCreated ? `${formatSubunits(entry.unshieldedCreated)} created` : null;
  const spent = entry.unshieldedSpent ? `${formatSubunits(entry.unshieldedSpent)} spent` : null;
  const amounts = [created, spent].filter(Boolean).join(" · ") || "No unshielded amounts";
  const id = entry.identifiers[0] ?? entry.hash;
  return `<div class="activity-row">
    <div class="confirm-row"><span>${escapeHtml(entry.lifecycle)}${entry.status ? ` · ${escapeHtml(entry.status)}` : ""} · ${escapeHtml(when)}</span>
      <div class="txid">${escapeHtml(id)}</div>
      <div>${escapeHtml(block)} · ${escapeHtml(amounts)}</div>
    </div>
  </div>`;
}

function formatActivityTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

function renderDustPanel(snap: ShellSnapshot): string {
  const balances = snap.balances;
  if (!balances) {
    return `<div class="battery-card" data-dust-state="unknown"><div class="battery-top"><span class="micro-label">Fee Battery — DUST</span>${astroSvg("battery-astro", "astronaut-battery")}</div><div class="battery-bar-shell"><div class="battery-bar-body is-unknown" aria-hidden="true"></div><div class="battery-bar-cap"></div></div><p class="battery-status">Unknown — sync to see your charge.</p><p class="battery-footnote">Fees are paid in DUST, not NIGHT. DUST can't be sent or sold — it only powers your transactions.</p></div>`;
  }
  const dust = balances.dust;
  const spendable = formatDustAmount(dust.amount);
  const gen = dust.generation;
  let progress = "Generation progress is not available yet.";
  if (gen) {
    const eta =
      gen.etaToCapSeconds === null
        ? "cap time unknown"
        : gen.etaToCapSeconds <= 0
          ? "at cap"
          : `about ${formatEta(gen.etaToCapSeconds)} to cap`;
    const pct = gen.percentToCap === null ? "—" : `${gen.percentToCap.toFixed(2)}%`;
    progress = `Generated ${formatDustAmount(gen.generatedNow)} of ${formatDustAmount(gen.maxCap)} (${pct}; ${eta}).`;
  }
  const battery = dustBatteryLevel(dust);
  const batteryBar =
    battery.percent === null
      ? `<div class="battery-bar-shell"><div class="battery-bar-body is-unknown" aria-hidden="true"></div><div class="battery-bar-cap"></div></div>`
      : `<div class="battery-bar-shell"><div class="battery-bar-body" role="meter" aria-label="DUST generation capacity" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${battery.percent.toFixed(2)}" style="--shade-battery-fraction:${(battery.percent / 100).toFixed(4)}"><div class="battery-bar-fill" style="width:${battery.percent.toFixed(2)}%"></div></div><div class="battery-bar-cap"></div></div>`;
  const needsRegistration = dust.registration === "unregistered" || dust.registration === "mixed";
  let action = "";
  if (snap.registeringDust) {
    action = `<p class="note">Registering tNIGHT for DUST generation on Preview (testnet)… Keep this popup open.</p>`;
  } else if (snap.lastDustRegistration) {
    const last = snap.lastDustRegistration;
    action =
      last.outcome === "registered"
        ? `<p class="note">Registered for DUST generation on Preview (testnet). Registration id: ${escapeHtml(last.txId ?? "")}</p>`
        : `<p class="note">No registration was needed: ${escapeHtml(registrationLabel(dust.registration))}.</p>`;
  } else if (needsRegistration) {
    action = `<button id="register-dust" type="button">Register tNIGHT for DUST generation</button>`;
  }
  const error = snap.dustRegisterError
    ? `<p class="note">${escapeHtml(snap.dustRegisterError)}</p>`
    : "";
  return `
    <div class="battery-card" data-dust-state="${battery.state}"${battery.state === "charging" || battery.state === "empty" ? " data-dust-pulse" : ""}>
      <div class="battery-top"><span class="micro-label">Fee Battery — DUST</span>${astroSvg("battery-astro", "astronaut-battery")}</div>
      <div class="battery-main-row"><div class="battery-copy"><div class="battery-pct">${battery.percent === null ? "Unknown" : `${battery.percent.toFixed(2)}% of cap`}</div><div class="battery-amounts">${escapeHtml(progress)}</div></div></div>
      ${batteryBar}
      <p class="battery-status">${escapeHtml(battery.label)}</p>
      <div class="confirm-row"><span>Registration</span>${escapeHtml(registrationLabel(dust.registration))}</div>
      <div class="confirm-row"><span>Spendable</span>${escapeHtml(spendable)} (${escapeHtml(formatSubunits(dust.amount))} specks)</div>
      <p class="battery-footnote">Fees are paid in DUST, not NIGHT. DUST can't be sent or sold — it only powers your transactions. Unregistered tNIGHT generates nothing until it is registered, and fees are paid from spendable DUST coins, not from the projection alone.</p>
      ${action}
      ${error}
    </div>`;
}

function formatEta(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (hours < 48) return rem ? `${hours}h ${rem}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const rh = hours % 24;
  return rh ? `${days}d ${rh}h` : `${days}d`;
}

function syncStatus(
  balances: WalletBalances | null,
  syncing: boolean,
  syncError: string | null,
  head: PreviewChainHead | null,
): string {
  const parts: string[] = [];
  if (head) {
    parts.push(`Indexer height ${head.height.toLocaleString("en-US")} (${head.chain}).`);
  }
  if (syncing) {
    parts.push("Sync in progress against Preview (testnet). Keep this popup open.");
  } else if (syncError) {
    parts.push(syncError);
  } else if (!balances) {
    parts.push("Balances have not been synced yet.");
  } else if (balances.synced) {
    parts.push(`Synced at ${balances.asOf} from the Preview (testnet) indexer.`);
  } else {
    parts.push(`Last reading at ${balances.asOf} was incomplete (facade had not finished syncing).`);
  }
  return parts.join(" ");
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

type PopupScreen = ShellScreen | "receive" | "send" | "send-confirm" | "send-result";
let overrideScreen: PopupScreen | null = null;
let sendDraft: { to: string; amount: string; channel: "unshielded" | "shielded" } = { to: "", amount: "", channel: "unshielded" };
let receiveKind: "unshielded" | "shielded" | "dust" = "unshielded";

function render(): void {
  wallet.checkAutoLock();
  const snap = wallet.snapshot();
  const keep =
    overrideScreen === "import" ||
    overrideScreen === "create-password" ||
    overrideScreen === "receive" ||
    overrideScreen === "send" ||
    overrideScreen === "send-confirm" ||
    overrideScreen === "send-result";
  const screen: PopupScreen = overrideScreen && (snap.screen === "welcome" || keep) ? overrideScreen : snap.screen;
  if (snap.screen !== "welcome" && !keep) overrideScreen = null;
  networkLabel.textContent = snap.networkLabel;
  banner.textContent = snap.note;
  screens.innerHTML = renderScreen(screen);
  bind(screen);
  if (screen === "unlock" && snap.hasShadeZone && !snap.shadeMode && !snap.shadeZoneGate && !autoZoneCheckStarted) {
    autoZoneCheckStarted = true;
    void run(async () => confirmShadeZone()).finally(() => {
      autoZoneCheckStarted = false;
    });
  }
  if (screen !== "unlock") {
    autoZoneCheckStarted = false;
  }
}

function bind(screen: PopupScreen): void {
  const on = (id: string, handler: () => void) => {
    document.getElementById(id)?.addEventListener("click", handler);
  };
  if (screen === "create-password") checkPrfSupport("do-create");
  if (screen === "import") checkPrfSupport("do-import");
  on("go-create", () => {
    overrideScreen = "create-password";
    showError("");
    setupFix = null;
    screens.innerHTML = renderScreen("create-password");
    bind("create-password");
  });
  on("go-import", () => {
    overrideScreen = "import";
    showError("");
    setupFix = null;
    screens.innerHTML = renderScreen("import");
    bind("import");
  });
  on("back-welcome", () => {
    overrideScreen = null;
    render();
  });
  on("do-create", () =>
    void run(async () => {
      const password = field("password");
      if (password !== field("password2")) {
        throw new Error("Passwords do not match.");
      }
      const shadeZone = readRequiredShadeZone();
      await wallet.create(password, { shadeZone, prf: browserPrfProvider });
      setupFix = null;
      overrideScreen = null;
    }),
  );
  on("go-confirm", () => {
    const show = document.querySelector("#screens");
    if (show) {
      // Move from "shown once" to typed confirmation without leaving the phrase in a later snapshot.
      screens.innerHTML = renderScreen("confirm-backup");
      bind("confirm-backup");
    }
  });
  on("do-confirm", () => void run(async () => wallet.confirmBackup(field("confirm-phrase"))));
  on("do-import", () =>
    void run(async () => {
      const shadeZone = readRequiredShadeZone();
      await wallet.importFromMnemonic(field("import-phrase"), field("password"), { shadeZone, prf: browserPrfProvider });
      setupFix = null;
      overrideScreen = null;
    }),
  );
  on("do-unlock", () => void run(async () => wallet.unlock(field("password"))));
  on("do-unlock-passkey", () =>
    void run(async () => wallet.unlockWithPasskey(field("password"), browserPrfProvider)),
  );
  on("do-unlock-recovery", () =>
    void run(async () => wallet.unlock(field("password"), { recoveryCode: field("recovery-code") })),
  );
  on("enable-passkey", () =>
    void run(async () => {
      // H13 slice 4: a live-zone v2 vault needs a fresh location fix to
      // re-seal with the passkey share; other vaults are not asked for one.
      const fix = wallet.snapshot().liveZone ? await readBrowserFix() : undefined;
      await wallet.enablePasskey(field("enable-passkey-password"), browserPrfProvider, fix);
    }),
  );
  on("confirm-recovery", () => {
    wallet.confirmRecoveryCodeSaved();
    render();
  });
  on("cancel-zone-change", () => void run(async () => wallet.cancelZoneChange()));
  on("start-zone-change", () =>
    void run(async () => {
      const fix = await readBrowserFix();
      const radiusMeters = Number((document.getElementById("zone-change-radius") as HTMLInputElement).value);
      await wallet.requestZoneChange({ latitude: fix.latitude, longitude: fix.longitude, radiusMeters });
    }),
  );
  on("check-shade-zone", () => void run(async () => confirmShadeZone()));
  // Not via run(): run() re-renders the form, which would wipe the typed
  // password and the captured-position status (found by the real-browser e2e).
  on("use-location", () =>
    void (async () => {
      showError("");
      const status = document.getElementById("zone-fix-status");
      try {
        const fix = await readBrowserFix();
        setupFix = fix;
        if (status) {
          const accuracy = fix.accuracyMeters == null ? "unknown accuracy" : `accuracy about ${Math.round(fix.accuracyMeters)} m`;
          status.textContent = `Current position captured (${accuracy}). Coordinates are stored encrypted on this device only, never sent anywhere. ${SHADE_ZONE_SPOOF_NOTICE}`;
        }
      } catch (err) {
        const gate = geoGateOf(err);
        showError(gate ? shadeZoneGateMessage(gate) : err instanceof Error ? err.message : "Could not read your location.");
      }
    })(),
  );
  on("do-lock", () => {
    wallet.lock();
    render();
  });
  on("register-dust", () =>
    void run(async () => {
      const pending = wallet.registerDust();
      render();
      await pending;
    }),
  );
  on("do-sync", () =>
    void run(async () => {
      const pending = wallet.syncBalances();
      render();
      await pending;
    }),
  );
  on("go-receive", () => {
    overrideScreen = "receive";
    showError("");
    screens.innerHTML = renderScreen("receive");
    bind("receive");
  });
  on("go-send", () => {
    overrideScreen = "send";
    showError("");
    screens.innerHTML = renderScreen("send");
    bind("send");
  });
  on("back-home", () => {
    overrideScreen = null;
    render();
  });
  on("back-send", () => {
    overrideScreen = "send";
    screens.innerHTML = renderScreen("send");
    bind("send");
  });
  on("send-unshielded", () => {
    sendDraft = { ...sendDraft, to: field("send-to"), amount: field("send-amount"), channel: "unshielded" };
    screens.innerHTML = renderScreen("send");
    bind("send");
  });
  on("send-shielded", () => {
    sendDraft = { ...sendDraft, to: field("send-to"), amount: field("send-amount"), channel: "shielded" };
    screens.innerHTML = renderScreen("send");
    bind("send");
  });
  on("go-send-confirm", () => {
    sendDraft = {
      to: field("send-to"),
      amount: field("send-amount"),
      channel: sendDraft.channel,
    };
    showError("");
    overrideScreen = "send-confirm";
    screens.innerHTML = renderScreen("send-confirm");
    bind("send-confirm");
    void (async () => {
      try {
        const amount = parseNightAmount(sendDraft.amount);
        const pending =
          sendDraft.channel === "shielded"
            ? wallet.estimateShieldedFee(sendDraft.to, amount)
            : wallet.estimateUnshieldedFee(sendDraft.to, amount);
        render();
        await pending;
      } catch (err) {
        showError(err instanceof Error ? err.message : "Could not estimate the DUST fee.");
      } finally {
        if (overrideScreen === "send-confirm") render();
      }
    })();
  });
  on("do-send", () =>
    void run(async () => {
      const amount = parseNightAmount(sendDraft.amount);
      const pending =
        sendDraft.channel === "shielded"
          ? wallet.sendShielded(sendDraft.to, amount)
          : wallet.sendUnshielded(sendDraft.to, amount);
      render();
      await pending;
      overrideScreen = "send-result";
    }),
  );
  on("recv-unshielded", () => {
    receiveKind = "unshielded";
    screens.innerHTML = renderScreen("receive");
    bind("receive");
  });
  on("recv-shielded", () => {
    receiveKind = "shielded";
    screens.innerHTML = renderScreen("receive");
    bind("receive");
  });
  on("recv-dust", () => {
    receiveKind = "dust";
    screens.innerHTML = renderScreen("receive");
    bind("receive");
  });
  on("copy-address", () => {
    const addr = receiveAddress(wallet.snapshot().addresses, receiveKind);
    if (!addr) return;
    void (async () => {
      try {
        await copyAddress(addr);
        const button = document.getElementById("copy-address");
        if (button) {
          button.textContent = "Copied";
          window.setTimeout(() => {
            if (button.isConnected) button.textContent = "Copy address";
          }, 1500);
        }
      } catch {
        showError("Could not copy the address.");
      }
    })();
  });
  if (screen === "receive") {
    void fillReceiveQr();
  }
  if (screen === "home") {
    void fillConnectedSites();
  }
  if (screen === "home" && !wallet.snapshot().chainHead) {
    void wallet
      .refreshChainHead()
      .then(() => render())
      .catch(() => {
        /* Reachability is best-effort; the Sync button still works. */
      });
  }
}

document.addEventListener("click", () => wallet.touch());
document.addEventListener("keydown", () => wallet.touch());
window.addEventListener("pagehide", () => wallet.lock());

await wallet.hydrate();
render();
setInterval(() => {
  if (wallet.checkAutoLock()) render();
}, AUTO_LOCK_CHECK_MS);

// Apply a due Shade Zone change while the popup stays open (verified in the controller).
setInterval(() => {
  if (wallet.snapshot().locked) return;
  void wallet.refreshZoneChange().then(() => render()).catch(() => undefined);
}, 60_000);

async function fillConnectedSites(): Promise<void> {
  const root = document.getElementById("connected-sites");
  if (!root) return;
  try {
    const response = (await chrome.runtime.sendMessage({ type: "shade.connector.list" })) as {
      ok?: boolean;
      approvals?: { origin: string }[];
    };
    const approvals = response.approvals ?? [];
    if (approvals.length === 0) {
      root.innerHTML = `<p class="note">No connected sites.</p>`;
      return;
    }
    root.innerHTML = approvals
      .map(
        (site) =>
          `<div class="connected-row"><span class="origin">${escapeHtml(site.origin)}</span><button type="button" class="secondary" data-revoke="${escapeHtml(site.origin)}">Revoke</button></div>`,
      )
      .join("");
    root.querySelectorAll("[data-revoke]").forEach((button) => {
      button.addEventListener("click", () => {
        const origin = (button as HTMLElement).dataset.revoke ?? "";
        void (async () => {
          showError("");
          try {
            await chrome.runtime.sendMessage({ type: "shade.connector.revoke", origin });
            await fillConnectedSites();
          } catch (err) {
            showError(err instanceof Error ? err.message : "Could not revoke the site.");
          }
        })();
      });
    });
  } catch {
    root.innerHTML = `<p class="note">Connected sites are unavailable.</p>`;
  }
}

function receiveAddress(
  addresses: { unshielded: string; shielded: string; dust: string } | null,
  kind: "unshielded" | "shielded" | "dust",
): string | null {
  if (!addresses) return null;
  return addresses[kind];
}

async function fillReceiveQr(): Promise<void> {
  const img = document.getElementById("receive-qr") as HTMLImageElement | null;
  const value = receiveAddress(wallet.snapshot().addresses, receiveKind);
  if (!img || !value) return;
  try {
    img.src = await qrDataUrl(value);
    img.alt = `${receiveKind} Preview (testnet) address`;
  } catch {
    img.alt = "QR could not be generated.";
  }
}

function safeSubunits(amount: string): string {
  try {
    return parseNightAmount(amount).toLocaleString("en-US");
  } catch {
    return "—";
  }
}

function feeEstimateLabel(snap: ReturnType<ExtensionWallet["snapshot"]>): string {
  if (snap.feeEstimating) return "Estimating… Keep this popup open.";
  if (snap.feeError) return snap.feeError;
  if (snap.feeEstimate) {
    const simulated = snap.feeEstimate.kind === "simulated" ? " (simulated)" : "";
    return `${formatDustAmount(snap.feeEstimate.fee)}${simulated}`;
  }
  return "Not estimated yet.";
}

