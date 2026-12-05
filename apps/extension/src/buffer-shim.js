// The wallet SDK's CommonJS dependencies use the Node global `Buffer`.
// esbuild's `inject` rewrites those free references to this import, so the
// packed popup works without Node (found by the real-browser e2e: "Buffer
// is not defined" on wallet creation).
import { Buffer } from "buffer/";

export { Buffer };
