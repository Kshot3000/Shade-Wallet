import { formatNetworkLabel } from "./networks.js";

const NIGHT_HEX = "0000000000000000000000000000000000000000000000000000000000000000";

/**
 * Ledger-v9 initial parameters: one NIGHT (1_000_000 subunits) generates
 * 5 DUST at cap, reached in timeToCapSeconds (604_815s, about 7 days).
 * 1 DUST = 10^15 specks, since nightDustRatio is 5_000_000_000 specks
 * per NIGHT subunit.
 */
export const DUST_DECIMALS = 15;
export const DUST_SUBUNITS_PER_UNIT = 10n ** 15n;
export const DUST_TIME_TO_CAP_SECONDS = 604_815;
export const DUST_NIGHT_RATIO_PER_SUBUNIT = 5_000_000_000n;

export type DustRegistrationKind = "registered" | "unregistered" | "mixed" | "no-night";

export type DustGenerationProgress = {
  generatedNow: string;
  maxCap: string;
  rate: string | null;
  maxCapReachedAt: string | null;
  etaToCapSeconds: number | null;
  percentToCap: number | null;
};

export type DustStatus = {
  networkId: "preview";
  networkLabel: "Preview (testnet)";
  kind: "testnet";
  registration: DustRegistrationKind;
  registeredNightCount: number;
  unregisteredNightCount: number;
  /** Spendable DUST in the dust wallet, in specks. */
  spendable: string;
  walletCoinCount: number;
  generation: DustGenerationProgress | null;
};

/**
 * Night UTxO shape accepted from either the unshielded wallet
 * (`{ utxo, meta }`) or the dust wallet's flattened `UtxoWithMeta`.
 */
export type NightCoinLike = {
  utxo?: {
    type?: unknown;
    tokenType?: unknown;
    value?: unknown;
    owner?: unknown;
    intentHash?: unknown;
    outputNo?: unknown;
  };
  meta?: {
    ctime?: Date;
    registeredForDustGeneration?: boolean;
  };
  type?: unknown;
  tokenType?: unknown;
  value?: unknown;
  owner?: unknown;
  intentHash?: unknown;
  outputNo?: unknown;
  ctime?: Date;
  registeredForDustGeneration?: boolean;
};

export type DustNightUtxo = {
  value: bigint;
  owner: string;
  type: string;
  intentHash: string;
  outputNo: number;
  ctime: Date;
  registeredForDustGeneration: boolean;
};

export type DustGenerationRow = {
  utxo?: NightCoinLike;
  dust?: {
    generatedNow?: bigint | number | string;
    maxCap?: bigint | number | string;
    rate?: bigint | number | string;
    maxCapReachedAt?: Date | string | undefined;
    dtime?: Date | string | undefined;
  };
};

/**
 * Flatten an unshielded `{ utxo, meta }` coin into the shape the dust
 * wallet's `estimateDustGeneration` / `waitForGeneratedDust` expect.
 * Already-flat coins are passed through.
 */
export function asDustNightUtxo(coin: NightCoinLike): DustNightUtxo {
  const inner = coin.utxo ?? coin;
  const tokenType = inner.type ?? inner.tokenType ?? coin.type ?? coin.tokenType ?? "";
  const raw = typeof tokenType === "string" ? tokenType : String(tokenType ?? "");
  const ctime = coin.meta?.ctime ?? coin.ctime;
  if (!(ctime instanceof Date) || Number.isNaN(ctime.getTime())) {
    throw new Error("A Night UTXO is missing its ctime, so DUST generation cannot be projected.");
  }
  const registered = coin.meta?.registeredForDustGeneration ?? coin.registeredForDustGeneration;
  if (typeof registered !== "boolean") {
    throw new Error("A Night UTXO is missing its DUST registration flag.");
  }
  const valueRaw = inner.value ?? coin.value ?? 0n;
  return {
    value: typeof valueRaw === "bigint" ? valueRaw : BigInt(String(valueRaw)),
    owner: String(inner.owner ?? coin.owner ?? ""),
    type: raw,
    intentHash: String(inner.intentHash ?? coin.intentHash ?? ""),
    outputNo: Number(inner.outputNo ?? coin.outputNo ?? 0),
    ctime,
    registeredForDustGeneration: registered,
  };
}

export function isNightCoin(coin: NightCoinLike): boolean {
  const inner = coin.utxo ?? coin;
  const tokenType = inner.type ?? inner.tokenType ?? coin.type ?? coin.tokenType ?? "";
  const raw = typeof tokenType === "string" ? tokenType : String(tokenType ?? "");
  const value = raw.trim().toLowerCase();
  return value === NIGHT_HEX || value.includes(NIGHT_HEX);
}

export function nightCoinRegistration(coin: NightCoinLike): boolean | undefined {
  return coin.meta?.registeredForDustGeneration ?? coin.registeredForDustGeneration;
}

/** Format specks as a DUST quantity, without trailing zeros. */
export function formatDustAmount(specks: string | bigint): string {
  const value = typeof specks === "bigint" ? specks : BigInt(specks);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / DUST_SUBUNITS_PER_UNIT;
  const frac = (abs % DUST_SUBUNITS_PER_UNIT)
    .toString()
    .padStart(DUST_DECIMALS, "0")
    .replace(/0+$/, "");
  const body = frac ? `${whole.toLocaleString("en-US")}.${frac}` : whole.toLocaleString("en-US");
  return `${negative ? "-" : ""}${body} DUST`;
}

export function summarizeDustStatus(
  input: {
    nightCoins?: readonly NightCoinLike[];
    spendable?: bigint | number | string;
    walletCoinCount?: number;
    estimate?: (coins: DustNightUtxo[], now: Date) => readonly DustGenerationRow[];
    now?: Date;
  } = {},
): DustStatus {
  const now = input.now ?? new Date();
  const night = (input.nightCoins ?? []).filter(isNightCoin);
  let registeredNightCount = 0;
  let unregisteredNightCount = 0;
  for (const coin of night) {
    if (nightCoinRegistration(coin) === true) registeredNightCount += 1;
    else if (nightCoinRegistration(coin) === false) unregisteredNightCount += 1;
  }
  const registration: DustRegistrationKind =
    night.length === 0
      ? "no-night"
      : unregisteredNightCount === 0 && registeredNightCount > 0
        ? "registered"
        : registeredNightCount === 0 && unregisteredNightCount > 0
          ? "unregistered"
          : "mixed";

  const spendable = input.spendable === undefined ? 0n : BigInt(String(input.spendable));
  let generation: DustGenerationProgress | null = null;
  if (input.estimate && night.length > 0) {
    try {
      const mapped = night.map(asDustNightUtxo);
      const rows = input.estimate(mapped, now);
      generation = mergeGeneration(rows, now);
    } catch {
      generation = null;
    }
  }

  return {
    networkId: "preview",
    networkLabel: formatNetworkLabel("preview") as "Preview (testnet)",
    kind: "testnet",
    registration,
    registeredNightCount,
    unregisteredNightCount,
    spendable: spendable.toString(),
    walletCoinCount: input.walletCoinCount ?? 0,
    generation,
  };
}

export function mergeGeneration(
  rows: readonly DustGenerationRow[],
  now: Date,
): DustGenerationProgress | null {
  if (rows.length === 0) return null;
  let generatedNow = 0n;
  let maxCap = 0n;
  let rate: bigint | null = 0n;
  let maxCapReachedAt: Date | null = null;
  let sawRate = false;
  for (const row of rows) {
    const dust = row.dust;
    if (!dust) continue;
    generatedNow += toBig(dust.generatedNow);
    maxCap += toBig(dust.maxCap);
    if (dust.rate !== undefined) {
      sawRate = true;
      rate = (rate ?? 0n) + toBig(dust.rate);
    }
    const at = toDate(dust.maxCapReachedAt);
    if (at && (!maxCapReachedAt || at.getTime() > maxCapReachedAt.getTime())) {
      maxCapReachedAt = at;
    }
  }
  const etaToCapSeconds =
    maxCapReachedAt && maxCapReachedAt.getTime() > now.getTime()
      ? Math.ceil((maxCapReachedAt.getTime() - now.getTime()) / 1000)
      : maxCapReachedAt
        ? 0
        : null;
  const percentToCap =
    maxCap > 0n ? Math.max(0, Math.min(100, Number((generatedNow * 10000n) / maxCap) / 100)) : null;
  return {
    generatedNow: generatedNow.toString(),
    maxCap: maxCap.toString(),
    rate: sawRate ? (rate ?? 0n).toString() : null,
    maxCapReachedAt: maxCapReachedAt ? maxCapReachedAt.toISOString() : null,
    etaToCapSeconds,
    percentToCap,
  };
}

function toBig(value: bigint | number | string | undefined): bigint {
  if (value === undefined) return 0n;
  return typeof value === "bigint" ? value : BigInt(String(value));
}

function toDate(value: Date | string | undefined): Date | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

export type DustBatteryState = "full" | "charging" | "empty" | "not-generating" | "unknown";

export type DustBatteryLevel = {
  /** Charge as a percentage of the generation cap, or null when no honest level exists. */
  percent: number | null;
  state: DustBatteryState;
  /** Plain-language label for the popup; never invents a level. */
  label: string;
};

/**
 * The DUST "Fee Battery" view (design language adopted from the Gemini
 * suite, design/AUDIT.md): how full the wallet's DUST generation is
 * relative to its cap. Derived only from the synced generation
 * projection — spendable DUST coins are a separate number, and when
 * there is no generation data the level is reported as unknown rather
 * than as empty.
 */
export function dustBatteryLevel(dust: {
  registration: DustRegistrationKind;
  generation: DustGenerationProgress | null;
}): DustBatteryLevel {
  if (dust.registration === "no-night") {
    return {
      percent: null,
      state: "not-generating",
      label: "No tNIGHT yet — the DUST battery charges from registered tNIGHT.",
    };
  }
  const percent = dust.generation?.percentToCap ?? null;
  if (percent === null) {
    return {
      percent: null,
      state: "unknown",
      label: "Battery level unavailable until DUST generation data syncs.",
    };
  }
  const clamped = Math.max(0, Math.min(100, percent));
  if (dust.registration === "unregistered") {
    return {
      percent: clamped,
      state: "not-generating",
      label: "Not generating — this tNIGHT is not registered for DUST generation.",
    };
  }
  if (clamped >= 100) {
    return { percent: clamped, state: "full", label: "Battery full — DUST generation is at its cap." };
  }
  if (clamped <= 0) {
    return {
      percent: clamped,
      state: "empty",
      label: "Battery empty — DUST is generating from registered tNIGHT.",
    };
  }
  return {
    percent: clamped,
    state: "charging",
    label:
      dust.registration === "mixed"
        ? "Battery charging — some tNIGHT is registered for DUST generation."
        : "Battery charging — DUST is generating from registered tNIGHT.",
  };
}

export function registrationLabel(kind: DustRegistrationKind): string {
  switch (kind) {
    case "registered":
      return "Registered for DUST generation";
    case "unregistered":
      return "Not registered for DUST generation";
    case "mixed":
      return "Some tNIGHT is registered for DUST generation";
    default:
      return "No unshielded tNIGHT to register";
  }
}
