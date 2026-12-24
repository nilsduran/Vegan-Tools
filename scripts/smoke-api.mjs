const baseUrl = (process.env.API_URL ?? "http://localhost:3001").replace(/\/+$/, "");

// Render's free plan puts the API to sleep; waking it takes from 20 s to about a minute.
// Meanwhile a request may hang, or get a 502/503, so the first check keeps trying.
const WAKE_UP_MS = 150_000;
const REQUEST_MS = 10_000;
const RETRY_PAUSE_MS = 5_000;

async function check(path, expectedStatus, timeoutMs = REQUEST_MS) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await response.text();
  if (response.status !== expectedStatus) {
    throw new Error(`${path} returned ${response.status}; expected ${expectedStatus}: ${body.slice(0, 300)}`);
  }
  if (path === "/health" && body !== "ok") {
    throw new Error("/health did not return the expected body.");
  }
  console.log(`✓ ${path} (${response.status})`);
}

/** Browsers ask before sending these methods from another origin; Node does not, so `check` cannot see it. */
async function checkBrowserMethods(path, methods) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "OPTIONS",
    headers: { origin: "https://vegantools.org", "access-control-request-method": methods[0] },
    signal: AbortSignal.timeout(REQUEST_MS),
  });
  const allowed = (response.headers.get("access-control-allow-methods") ?? "").split(/,\s*/);
  const blocked = methods.filter((method) => !allowed.includes(method));
  if (blocked.length > 0) {
    throw new Error(`Browsers cannot send ${blocked.join(", ")} to the API; it allows: ${allowed.join(", ") || "nothing"}`);
  }
  console.log(`✓ browsers may send ${methods.join(", ")}`);
}

async function wakeUp() {
  const started = Date.now();
  for (;;) {
    const left = WAKE_UP_MS - (Date.now() - started);
    try {
      await check("/health", 200, left);
      console.log(`  answered after ${((Date.now() - started) / 1000).toFixed(1)} s`);
      return;
    } catch (error) {
      // Nothing listens on a local port: waiting will not help.
      const refused = error.cause?.code === "ECONNREFUSED";
      if (refused || Date.now() - started + RETRY_PAUSE_MS >= WAKE_UP_MS) throw error;
      console.log(`  not ready (${error.message.slice(0, 120)}), trying again`);
      await new Promise((resolve) => setTimeout(resolve, RETRY_PAUSE_MS));
    }
  }
}

await wakeUp();
await checkBrowserMethods("/v1/users/me", ["DELETE", "PUT", "PATCH"]);
await check("/", 200);
// Is what people write being saved? The answer says which tables have rejected something.
await check("/health/writes", 200);
console.log(`API smoke test passed for ${baseUrl}`);
