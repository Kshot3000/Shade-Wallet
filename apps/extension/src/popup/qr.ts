import QRCode from "qrcode";

/** Local QR data URL. Addresses never leave the device. */
export async function qrDataUrl(value: string): Promise<string> {
  return QRCode.toDataURL(value, {
    margin: 1,
    width: 220,
    errorCorrectionLevel: "M",
    color: { dark: "#111118", light: "#ffffff" },
  });
}

/**
 * Copy an address on-device. The helper does not send the value
 * anywhere; callers pass a clipboard (or a test double).
 */
export async function copyAddress(
  value: string,
  clipboard: { writeText: (text: string) => Promise<void> } = navigator.clipboard,
): Promise<void> {
  if (!value) {
    throw new Error("No address to copy.");
  }
  await clipboard.writeText(value);
}
