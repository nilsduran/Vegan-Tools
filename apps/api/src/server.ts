/**
 * @file server.ts
 * @description API production server entry point.
 * Loads multi-level environment configurations (`.env`), instantiates persistent stores/caches,
 * initializes the Fastify app instance, and binds to the designated host and port.
 */

import { config } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp } from "./app.js";
import { bundledPlacesIndex } from "./places-index.js";
import { createRepositoryFromEnvironment } from "./store.js";
import { createRestaurantMenuCacheFromEnvironment } from "./restaurant-menu-cache.js";
import { createMenuSourceStoreFromEnvironment, SupabaseMenuSourceStore } from "./menu-source-store.js";

config();
config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), "../../.env"),
});
config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), "../.env"),
});

const menuSourceStore = createMenuSourceStoreFromEnvironment();
const placesIndex = bundledPlacesIndex();
placesIndex.warm();
const app = await buildApp({
  repo: createRepositoryFromEnvironment(),
  restaurantMenuCache: createRestaurantMenuCacheFromEnvironment(),
  menuSourceStore,
  placesIndex,
});

// Deleting cannot be undone, so it runs only where the retention is configured.
const retentionDays = Number(process.env.MENU_SOURCE_RETENTION_DAYS);
if (retentionDays >= 1 && menuSourceStore instanceof SupabaseMenuSourceStore) {
  const purge = () =>
    menuSourceStore
      .purgeOlderThan(new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000))
      .then((deleted) => app.log.info({ deleted, retentionDays }, "Old menu originals deleted"))
      .catch((error: unknown) => app.log.warn({ error }, "Menu original purge failed"));
  void purge();
  setInterval(purge, 24 * 60 * 60 * 1000).unref();
}

const port = Number(process.env.PORT ?? 3001);

await app.listen({ port, host: "0.0.0.0" });

// Render stops the API this way on every deploy and when it goes to sleep. Closing writes the last counts.
process.once("SIGTERM", () => void app.close());
