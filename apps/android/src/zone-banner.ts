/** Structural subset shared by live-zone moves and the older zone-change states. */
export type ZoneBannerState =
  | { status: "none" }
  | { status: "pending" | "due"; effectiveAt: number }
  | { status: "invalid"; message?: string };

export const ZONE_MOVE_DONE_MESSAGE = "Shade Zone move complete — your wallet is now sealed to its new zone. Unlock inside the new zone from now on.";

/** "1 day 4 h", "5 h 12 min", "7 min", "under 1 min". */
export function formatRemaining(ms: number): string {
  const minutes = Math.ceil(Math.max(0, ms) / 60_000);
  if (minutes < 1) return "under 1 min";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return `${days} ${days === 1 ? "day" : "days"} ${hours} h`;
  if (hours > 0) return `${hours} h ${mins} min`;
  return `${mins} min`;
}

/**
 * Plain-wording banner for a pending live-zone move, shown after unlock. The Cancel
 * button sits beside it. Returns "" when no live-zone move needs attention.
 */
export function zoneMoveBannerText(state: ZoneBannerState, nowMs: number, formatTime: (ms: number) => string = ms => new Date(ms).toLocaleString()): string {
  if (state.status === "pending") {
    return `Shade Zone move pending — completes after ${formatTime(state.effectiveAt)} (${formatRemaining(state.effectiveAt - nowMs)} left). Cancel it below if this wasn't you.`;
  }
  if (state.status === "due") {
    return "Shade Zone move is ready — unlock in your current zone and the wallet switches to the new zone. You can do this from anywhere. Cancel it below if you changed your mind.";
  }
  if (state.status === "invalid") return state.message ?? "This Zone change could not be verified. Cancel it to continue.";
  return "";
}
