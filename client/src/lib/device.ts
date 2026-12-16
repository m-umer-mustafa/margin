// Margin has no accounts. Each browser gets a private random id, kept in localStorage and
// sent with every /api request; the server shows a browser only the notebooks it created.
export const DEVICE_HEADER = "x-device-id";
const STORAGE = "margin-device-id";

function randomId() {
  if (crypto.randomUUID) return crypto.randomUUID().replace(/-/g, "");
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

let cached = "";
export function getDeviceId(): string {
  if (cached) return cached;
  try {
    cached = localStorage.getItem(STORAGE) ?? "";
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(cached)) {
      cached = randomId();
      localStorage.setItem(STORAGE, cached);
    }
  } catch {
    // Storage blocked (private mode in some browsers): this tab still gets a shelf for its lifetime.
    cached ||= randomId();
  }
  return cached;
}

/** Adds the device header to every same-origin /api request. */
export function installDeviceFetch() {
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const target = new URL(url, location.href);
    if (target.origin !== location.origin || !target.pathname.startsWith("/api/")) return original(input, init);
    const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set(DEVICE_HEADER, getDeviceId());
    return original(input, { ...init, headers });
  };
}
