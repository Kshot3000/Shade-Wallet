import { ExtensionWallet } from "../controller.js";
import { ChromeWalletStore } from "../storage.js";
import type { ConnectRequest } from "../connector/host.js";

const params = new URLSearchParams(window.location.search);
const requestId = params.get("requestId") ?? "";
const screens = document.getElementById("screens") as HTMLElement;
const errorEl = document.getElementById("error") as HTMLElement;
const banner = document.getElementById("banner") as HTMLElement;
const wallet = new ExtensionWallet(new ChromeWalletStore());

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

async function loadRequest(): Promise<ConnectRequest | null> {
  const response = (await chrome.runtime.sendMessage({
    type: "shade.connector.pending",
    requestId,
  })) as { ok?: boolean; request?: ConnectRequest | null };
  return response.request ?? null;
}

function renderLocked(request: ConnectRequest, needsVault: boolean): void {
  banner.textContent =
    "Unlock your Preview (testnet) wallet to review this connection. The site will not see your seed.";
  screens.innerHTML = needsVault
    ? `<div class="stack">
        <h2>No wallet found</h2>
        <p class="note">Open the Shade Wallet popup, create or import a Preview (testnet) wallet, then try the DApp again.</p>
        <button id="do-reject" class="secondary" type="button">Reject</button>
      </div>`
    : `<div class="stack">
        <h2>Connection request</h2>
        <p class="note">${escapeHtml(request.networkLabel)}. This site wants to read your addresses and cached balances. This build will not sign or send.</p>
        <div class="origin">${escapeHtml(request.origin)}</div>
        <label for="password">Password</label>
        <input id="password" type="password" autocomplete="current-password" />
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
        await wallet.unlock(password);
        renderUnlocked(request);
      } catch (err) {
        showError(err instanceof Error ? err.message : "Unlock failed.");
      }
    })();
  });
}

function renderUnlocked(request: ConnectRequest): void {
  const addresses = wallet.snapshot().addresses;
  banner.textContent =
    "Approve only if you trust this site. It will see your Preview (testnet) addresses and any cached balances. This build will not sign or send.";
  screens.innerHTML = `
    <div class="stack">
      <h2>Connection request</h2>
      <p class="note">${escapeHtml(request.networkLabel)}. Origin:</p>
      <div class="origin">${escapeHtml(request.origin)}</div>
      <div class="addr"><span>Unshielded</span>${escapeHtml(addresses?.unshielded ?? "Unavailable")}</div>
      <div class="addr shielded"><span>Shielded</span>${escapeHtml(addresses?.shielded ?? "Unavailable")}</div>
      <div class="addr dust"><span>DUST</span>${escapeHtml(addresses?.dust ?? "Unavailable")}</div>
      <div class="actions">
        <button id="do-approve" type="button">Approve</button>
        <button id="do-reject" class="secondary" type="button">Reject</button>
      </div>
    </div>`;
  document.getElementById("do-reject")?.addEventListener("click", () => void reject());
  document.getElementById("do-approve")?.addEventListener("click", () => void approve());
}

async function approve(): Promise<void> {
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

async function reject(): Promise<void> {
  await chrome.runtime.sendMessage({ type: "shade.connector.reject", requestId });
  window.close();
}

await wallet.hydrate();
const request = await loadRequest();
if (!request) {
  screens.innerHTML = `<div class="stack"><h2>Request expired</h2><p class="note">This connection request is no longer pending.</p></div>`;
} else if (!wallet.snapshot().hasVault) {
  renderLocked(request, true);
} else if (wallet.snapshot().locked) {
  renderLocked(request, false);
} else {
  renderUnlocked(request);
}
