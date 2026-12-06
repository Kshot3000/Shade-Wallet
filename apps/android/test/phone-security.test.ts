import { afterEach, describe, expect, it, vi } from "vitest";
import { androidInactivityLock, copyAndroidWalletText, withAndroidSendBiometric } from "../src/phone-security.js";

afterEach(() => vi.useRealTimers());

describe("Android phone hardening", () => {
  it("locks only after five minutes of inactivity and resets on activity", () => {
    vi.useFakeTimers();
    const lock = vi.fn();
    const idle = androidInactivityLock(lock);
    idle.touch();
    vi.advanceTimersByTime(299_000);
    expect(lock).not.toHaveBeenCalled();
    idle.touch();
    vi.advanceTimersByTime(299_999);
    expect(lock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(lock).toHaveBeenCalledOnce();
  });

  it("cancels the timer when the wallet locks", () => {
    vi.useFakeTimers();
    const lock = vi.fn();
    const idle = androidInactivityLock(lock);
    idle.touch();
    idle.stop();
    vi.runAllTimers();
    expect(lock).not.toHaveBeenCalled();
  });

  it("does not submit a send if the biometric prompt is refused", async () => {
    const submit = vi.fn(async () => "sent");
    const verifyBeforeSend = vi.fn(async () => { throw new Error("cancelled"); });
    await expect(withAndroidSendBiometric(submit, { verifyBeforeSend })).rejects.toThrow(/cancelled/);
    expect(submit).not.toHaveBeenCalled();
  });

  it("requests authorization for every submit", async () => {
    const sequence: string[] = [];
    const submit = async () => { sequence.push("submit"); return "sent"; };
    const verifyBeforeSend = async () => { sequence.push("verify"); };
    await withAndroidSendBiometric(submit, { verifyBeforeSend });
    await withAndroidSendBiometric(submit, { verifyBeforeSend });
    expect(sequence).toEqual(["verify", "submit", "verify", "submit"]);
  });

  it("sends opted-in wallet copies only through the timed native bridge", async () => {
    const copyWithExpiry = vi.fn(async () => {});
    await copyAndroidWalletText("example public wallet label", { copyWithExpiry });
    expect(copyWithExpiry).toHaveBeenCalledWith({ text: "example public wallet label" });
  });
});
