import { connectorTxErrorFromUnknown, serializeAPIError, type GeoFix } from "@shade-wallet/core";
import { ExtensionWallet } from "../controller.js";
import { desktopDeviceShare } from "../device-share-bridge.js";
import { ChromeWalletStore } from "../storage.js";
import { geoGateOf, readBrowserFix } from "../geo.js";
import { browserPrfProvider } from "../webauthn-prf.js";
import type { ConnectRequest, PendingRequest, TransactionRequest } from "../connector/host.js";

const params = new URLSearchParams(window.location.search);
const requestId = params.get("requestId") ?? "";
const screens = document.getElementById("screens") as HTMLElement;
const errorEl = document.getElementById("error") as HTMLElement;
const banner = document.getElementById("banner") as HTMLElement;
const titleEl = document.querySelector("title");
// H13 slice 2: vault v2 + DPAPI device share on the desktop shell; v1 elsewhere.
const deviceShare = desktopDeviceShare();
const wallet = new ExtensionWallet(new ChromeWalletStore(), deviceShare ? { deviceShare } : {});

function showError(message: string): void {
  errorEl.hidden = !message;
  errorEl.textContent = message;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Same unlock order as the popup: Shade Zone check -> Shade Mode ->
 * password -> passkey (or recovery code). Older wallets without a zone or
 * passkey skip only the layer they do not have.
 */
async function unlockForReview(password: string): Promise<void> {
  const snap = wallet.snapshot();
  // H13 slice 2: a live-zone v2 vault has no plaintext zone, so the pre-gate
  // must also run (as a pass-through) whenever the zone is sealed — and the
  // fresh fix is handed to unlock() for zone-candidate derivation.
  let fix: GeoFix | undefined;
  if (snap.hasShadeZone || snap.liveZone) {
    try {
      fix = await readBrowserFix();
    } catch (err) {
      const gate = geoGateOf(err);
      if (gate) throw new Error(wallet.failShadeZone(gate).message);
      throw err;
    }
    const result = await wallet.checkShadeZone(fix);
    if (!result.ok) throw new Error(result.message);
  }
  if (!snap.hasSecondFactor) {
    await wallet.unlock(password, fix ? { fix } : {});
    return;
  }
  const recoveryCode = (document.getElementById("recovery-code") as HTMLInputElement | null)?.value.trim() ?? "";
  if (recoveryCode) {
    await wallet.unlock(password, { recoveryCode, ...(fix ? { fix } : {}) });
  } else {
    await wallet.unlockWithPasskey(password, browserPrfProvider, fix);
  }
}

function unlockFields(): string {
  const snap = wallet.snapshot();
  const zone = snap.hasShadeZone
    ? `<p class="note">Shade checks that you are inside your Shade Zone before it tries the password.</p>`
    : "";
  const passkey = snap.hasSecondFactor
    ? `<p class="note">Your passkey is asked for after the password. If it is lost, enter your recovery code instead.</p>
        <label for="recovery-code">Recovery code (optional)</label>
        <input id="recovery-code" type="text" autocomplete="off" spellcheck="false" />`
    : "";
  return `${zone}
        <label for="password">Password</label>
        <input id="password" type="password" autocomplete="current-password" />
        ${passkey}`;
}

async function loadRequest(): Promise<PendingRequest | null> {
  const response = (await chrome.runtime.sendMessage({
    type: "shade.connector.pending",
    requestId,
  })) as { ok?: boolean; request?: PendingRequest | null };
  return response.request ?? null;
}

function renderLockedConnect(request: ConnectRequest, needsVault: boolean): void {
  banner.textContent =
    "Unlock your Preview (testnet) wallet to review this connection. The site will not see your seed. A later transaction will ask again before anything is signed or submitted.";
  screens.innerHTML = needsVault
    ? `<div class="stack">
        <h2>No wallet found</h2>
        <p class="note">Open the Shade Wallet popup, create or import a Preview (testnet) wallet, then try the DApp again.</p>
        <button id="do-reject" class="secondary" type="button">Reject</button>
      </div>`
    : `<div class="stack">
        <h2>Connection request</h2>
        <p class="note">${escapeHtml(request.networkLabel)}. This site wants to read your addresses and cached balances. Each later transaction still needs its own approval.</p>
        <div class="origin">${escapeHtml(request.origin)}</div>
        ${unlockFields()}
        <div class="actions">
          <button id="do-unlock" type="button">Unlock to review</button>
          <button id="do-reject" class="secondary" type="button">Reject</button>
        </div>
      </div>`;
  document.getElementById("do-reject")?.addEventListener("click", () => void reject());
  document.getElementById("do-unlock")?.addEventListener("click", () => {
    const password = (document.getElementById("password") as HTMLInputElement | null)?.value ?? "";
    void (async () => {
      showError("");
      try {
        await unlockForReview(password);
        renderUnlockedConnect(request);
      } catch (err) {
        showError(err instanceof Error ? err.message : "Unlock failed.");
      }
    })();
  });
}

function renderUnlockedConnect(request: ConnectRequest): void {
  const addresses = wallet.snapshot().addresses;
  banner.textContent =
    "Approve only if you trust this site. It will see your Preview (testnet) addresses and any cached balances. A later transaction still needs a separate approval before Shade will balance, prove, or submit.";
  screens.innerHTML = `
    <div class="stack">
      <h2>Connection request</h2>
      <p class="note">${escapeHtml(request.networkLabel)}. Origin:</p>
      <div class="origin">${escapeHtml(request.origin)}</div>
      <div class="addr"><span>Unshielded</span>${escapeHtml(addresses?.unshielded ?? "Unavailable")}</div>
      <div class="addr shielded"><span>Shielded</span>${escapeHtml(addresses?.shielded ?? "Unavailable")}</div>
      <div class="addr dust"><span>DUST</span>${escapeHtml(addresses?.dust ?? "Unavailable")}</div>
      <div class="actions">
        <button id="do-reject" class="secondary" type="button">Reject</button>
        <button id="do-approve" type="button">Approve</button>
      </div>
    </div>`;
  document.getElementById("do-reject")?.addEventListener("click", () => void reject());
  document.getElementById("do-approve")?.addEventListener("click", () => void approveConnect());
}

function renderLockedTx(request: TransactionRequest, needsVault: boolean): void {
  banner.textContent =
    "Unlock your Preview (testnet) wallet to review this transaction. The site will not see your seed. Mainnet is refused.";
  screens.innerHTML = needsVault
    ? `<div class="stack">
        <h2>No wallet found</h2>
        <p class="note">Open the Shade Wallet popup, create or import a Preview (testnet) wallet, then try the DApp again.</p>
        <button id="do-reject" class="secondary" type="button">Reject</button>
      </div>`
    : `<div class="stack">
        <h2>Transaction request</h2>
        ${renderSummary(request)}
        ${unlockFields()}
        <div class="actions">
          <button id="do-unlock" type="button">Unlock to review</button>
          <button id="do-reject" class="secondary" type="button">Reject</button>
        </div>
      </div>`;
  document.getElementById("do-reject")?.addEventListener("click", () => void reject());
  document.getElementById("do-unlock")?.addEventListener("click", () => {
    const password = (document.getElementById("password") as HTMLInputElement | null)?.value ?? "";
    void (async () => {
      showError("");
      try {
        await unlockForReview(password);
        renderUnlockedTx(request);
      } catch (err) {
        showError(err instanceof Error ? err.message : "Unlock failed.");
      }
    })();
  });
}

function renderSummary(request: TransactionRequest): string {
  const summary = request.summary;
  const rows: string[] = [
    `<div class="summary-row"><span>Network</span><strong>${escapeHtml(summary.networkLabel)}</strong></div>`,
    `<div class="summary-row"><span>Origin</span><strong class="mono">${escapeHtml(summary.origin)}</strong></div>`,
    `<div class="summary-row"><span>Request</span><strong>${escapeHtml(summary.methodLabel)}</strong></div>`,
  ];
  if (summary.recipient) {
    rows.push(
      `<div class="summary-row"><span>Recipient (${escapeHtml(summary.outputs[0]?.type ?? "address")})</span><strong class="mono">${escapeHtml(summary.recipient)}</strong></div>`,
    );
  }
  if (summary.outputs[0]?.amount) {
    rows.push(
      `<div class="summary-row"><span>Amount</span><strong>${escapeHtml(summary.outputs[0].amount)}${summary.outputs[0].token ? ` ${escapeHtml(summary.outputs[0].token)}` : ""}</strong></div>`,
    );
  }
  if (summary.contract) {
    rows.push(
      `<div class="summary-row"><span>Contract</span><strong class="mono">${escapeHtml(summary.contract)}</strong></div>`,
    );
  }
  if (summary.stage) {
    rows.push(`<div class="summary-row"><span>Stage</span><strong>${escapeHtml(summary.stage)}</strong></div>`);
  }
  rows.push(
    `<div class="summary-row"><span>DUST fee</span><strong>${escapeHtml(summary.fee ?? "Not specified by the dApp")}</strong></div>`,
  );
  if (summary.txPreview) {
    rows.push(
      `<div class="summary-row"><span>Transaction</span><strong class="mono tx-hex">${escapeHtml(summary.txPreview)}</strong></div>`,
    );
  }
  return `
    <p class="note">${escapeHtml(summary.action)}</p>
    <div class="origin">${escapeHtml(request.origin)}</div>
    <div class="summary">${rows.join("")}</div>
    <ul class="notes">${summary.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join("")}</ul>
  `;
}

function renderUnlockedTx(request: TransactionRequest): void {
  banner.textContent =
    "Approve only if you trust this site and the summary below is what you expect. Preview (testnet) only. Mainnet is refused.";
  screens.innerHTML = `
    <div class="stack">
      <h2>Transaction request</h2>
      ${renderSummary(request)}
      <div class="actions">
        <button id="do-approve" type="button">Approve</button>
        <button id="do-reject" class="secondary" type="button">Reject</button>
      </div>
    </div>`;
  document.getElementById("do-reject")?.addEventListener("click", () => void reject());
  document.getElementById("do-approve")?.addEventListener("click", () => void approveTransaction(request));
}

async function approveConnect(): Promise<void> {
  showError("");
  try {
    const addresses = wallet.connectorAddresses();
    const result = (await chrome.runtime.sendMessage({
      type: "shade.connector.approve",
      requestId,
      addresses,
    })) as { ok?: boolean };
    if (!result.ok) throw new Error("The approval could not be recorded.");
    window.close();
  } catch (err) {
    showError(err instanceof Error ? err.message : "Approval failed.");
  }
}

async function approveTransaction(request: TransactionRequest): Promise<void> {
  showError("");
  const approveBtn = document.getElementById("do-approve") as HTMLButtonElement | null;
  const rejectBtn = document.getElementById("do-reject") as HTMLButtonElement | null;
  if (approveBtn) approveBtn.disabled = true;
  if (rejectBtn) rejectBtn.disabled = true;
  banner.textContent = "Working on this Preview (testnet) request. This can take a while if Shade needs to sync or prove.";
  try {
    const result = await wallet.executeConnectorTransaction(request.method, request.args);
    const completed = (await chrome.runtime.sendMessage({
      type: "shade.connector.completeTx",
      requestId,
      ok: true,
      result,
    })) as { ok?: boolean };
    if (!completed.ok) throw new Error("The result could not be returned to the dApp.");
    window.close();
  } catch (err) {
    const apiError = serializeAPIError(connectorTxErrorFromUnknown(err));
    await chrome.runtime.sendMessage({
      type: "shade.connector.completeTx",
      requestId,
      ok: false,
      error: apiError,
    });
    showError(err instanceof Error ? err.message : "The transaction could not be completed.");
    if (approveBtn) approveBtn.disabled = false;
    if (rejectBtn) rejectBtn.disabled = false;
  }
}

async function reject(): Promise<void> {
  await chrome.runtime.sendMessage({ type: "shade.connector.reject", requestId });
  window.close();
}

await wallet.hydrate();
const request = await loadRequest();
if (!request) {
  screens.innerHTML = `<div class="stack"><h2>Request expired</h2><p class="note">This request is no longer pending.</p></div>`;
} else if (request.kind === "transaction") {
  if (titleEl) titleEl.textContent = "Shade Wallet — Transaction request";
  const heading = document.querySelector("h1");
  if (heading) heading.textContent = "Shade Wallet";
  if (!wallet.snapshot().hasVault) renderLockedTx(request, true);
  else if (wallet.snapshot().locked) renderLockedTx(request, false);
  else renderUnlockedTx(request);
} else if (!wallet.snapshot().hasVault) {
  renderLockedConnect(request, true);
} else if (wallet.snapshot().locked) {
  renderLockedConnect(request, false);
} else {
  renderUnlockedConnect(request);
}
