import {
  formatSubunits,
  nightAmount,
  type PreviewChainHead,
  type WalletBalances,
} from "@shade-wallet/core";
import { ExtensionWallet, type ShellScreen } from "../controller.js";
import { copyAddress, qrDataUrl } from "./qr.js";
import { ChromeWalletStore } from "../storage.js";

const AUTO_LOCK_CHECK_MS = 1_000;

const wallet = new ExtensionWallet(new ChromeWalletStore());
const screens = document.getElementById("screens") as HTMLElement;
const errorEl = document.getElementById("error") as HTMLElement;
const banner = document.getElementById("banner") as HTMLElement;
const networkLabel = document.getElementById("network-label") as HTMLElement;

function showError(message: string): void {
  errorEl.hidden = !message;
  errorEl.textContent = message;
}

function field(id: string): string {
  return (document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement).value;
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
      <div class="stack">
        <h2>Get started</h2>
        <p class="note">Create a new testnet wallet, or import a 24-word phrase. Do not use a seed that holds real funds.</p>
        <button id="go-create" type="button">Create wallet</button>
        <button id="go-import" class="secondary" type="button">Import wallet</button>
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
        <button id="do-create" type="button">Create testnet wallet</button>
        <button id="back-welcome" class="secondary" type="button">Back</button>
      </div>`;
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
        <button id="do-import" type="button">Import</button>
        <button id="back-welcome" class="secondary" type="button">Back</button>
      </div>`;
  }
  if (screen === "unlock") {
    return `
      <div class="stack">
        <h2>Unlock</h2>
        <label for="password">Password</label>
        <input id="password" type="password" autocomplete="current-password" />
        <button id="do-unlock" type="button">Unlock</button>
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
  const a = snap.addresses;
  return `
    <div class="stack">
      <h2>Balances</h2>
      ${renderBalances(snap.balances, snap.syncing, snap.chainHead)}
      <p class="sync-meta">${escapeHtml(syncStatus(snap.balances, snap.syncing, snap.syncError, snap.chainHead))}</p>
      <button id="do-sync" type="button"${snap.syncing ? " disabled" : ""}>${snap.syncing ? "Syncing…" : "Sync Preview balances"}</button>
      <h2>Addresses</h2>
      <p class="note">These are your Preview (testnet) addresses. Amounts are ledger subunits.</p>
      <div class="addr"><span>Unshielded</span>${escapeHtml(a?.unshielded ?? "Unavailable")}</div>
      <div class="addr shielded"><span>Shielded</span>${escapeHtml(a?.shielded ?? "Unavailable")}</div>
      <div class="addr dust"><span>DUST</span>${escapeHtml(a?.dust ?? "Unavailable")}</div>
      <div class="actions">
        <button id="go-receive" type="button">Receive</button>
      </div>
      <h2>Connected sites</h2>
      <p class="note">Approved sites can read your Preview (testnet) addresses and cached balances. This build does not sign or send. connect('mainnet') is refused.</p>
      <div id="connected-sites"><p class="note">Loading…</p></div>
      <button id="do-lock" class="secondary" type="button">Lock</button>
    </div>`;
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

type PopupScreen = ShellScreen | "receive";
let overrideScreen: PopupScreen | null = null;
let receiveKind: "unshielded" | "shielded" | "dust" = "unshielded";

function render(): void {
  wallet.checkAutoLock();
  const snap = wallet.snapshot();
  const keep =
    overrideScreen === "import" ||
    overrideScreen === "create-password" ||
    overrideScreen === "receive";
  const screen: PopupScreen = overrideScreen && (snap.screen === "welcome" || keep) ? overrideScreen : snap.screen;
  if (snap.screen !== "welcome" && !keep) overrideScreen = null;
  networkLabel.textContent = snap.networkLabel;
  banner.textContent = snap.note;
  screens.innerHTML = renderScreen(screen);
  bind(screen);
}

function bind(screen: PopupScreen): void {
  const on = (id: string, handler: () => void) => {
    document.getElementById(id)?.addEventListener("click", handler);
  };
  on("go-create", () => {
    overrideScreen = "create-password";
    showError("");
    screens.innerHTML = renderScreen("create-password");
    bind("create-password");
  });
  on("go-import", () => {
    overrideScreen = "import";
    showError("");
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
      await wallet.create(password);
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
      await wallet.importFromMnemonic(field("import-phrase"), field("password"));
      overrideScreen = null;
    }),
  );
  on("do-unlock", () => void run(async () => wallet.unlock(field("password"))));
  on("do-lock", () => {
    wallet.lock();
    render();
  });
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
  on("back-home", () => {
    overrideScreen = null;
    render();
  });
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
