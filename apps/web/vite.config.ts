import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { cityPageBody, restaurantJsonLd, type City, type CityVenue } from "./src/city-page-html";
import { legalHtml, PRIVACY } from "./src/legal/privacy-text";

// The barcode reader (ZXing, WebAssembly) is bundled: BarcodeCamera.tsx points
// its .wasm at the local file, so scanning works offline with no CDN request.
/**
 * Content Security Policy of the production build: only our own scripts run, so
 * injected markup cannot read the session. Images and requests stay open to
 * https (map tiles, restaurant photos, Supabase, the API).
 */
function contentSecurityPolicy(mode: string): Plugin {
  const apiUrl = loadEnv(mode, "../../", "VITE_").VITE_API_URL;
  // Without a configured API the app calls port 3001 of its own host.
  const api = apiUrl?.startsWith("http") ? new URL(apiUrl).origin : "http://localhost:3001 http://127.0.0.1:3001";
  const policy = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' https: data: blob: ${api}`,
    `connect-src 'self' https: data: blob: ${api}`,
    "font-src 'self' https: data:",
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml: () => [
      { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" },
    ],
  };
}

/**
 * The map's files are only asked for once the app has started, after the 200 kB main file. A few lines in the page ask
 * for them at the same time when the address is the map's: about 0.3 s less on a slow phone, and nothing on other pages.
 * The page only runs this script and its own files: the script's hash goes into the Content Security Policy.
 */
function preloadMapFiles(): Plugin {
  return {
    name: "preload-map-files",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset") return this.error("index.html is not in the build");
      const chunks = Object.values(bundle).filter((file) => file.type === "chunk");
      /** A file and everything it imports directly (not what it loads later). */
      const closure = (start: string, found = new Set<string>()) => {
        if (!found.has(start)) {
          found.add(start);
          for (const next of chunks.find((chunk) => chunk.fileName === start)?.imports ?? []) closure(next, found);
        }
        return found;
      };
      const map = chunks.find((chunk) => chunk.moduleIds.some((id) => id.endsWith("/pages/MenuReaderPage.tsx")));
      const entry = chunks.find((chunk) => chunk.isEntry);
      if (!map || !entry) return this.error("the files of the map are not in the build");
      const already = closure(entry.fileName);
      const files = [...closure(map.fileName)].filter((file) => !already.has(file)).map((file) => `/${file}`);
      const script = `if(/^\\/(map|menus)\\/?$/.test(location.pathname))for(const h of ${JSON.stringify(files)}){const l=document.createElement("link");l.rel="modulepreload";l.href=h;document.head.appendChild(l)}`;
      const hash = createHash("sha256").update(script).digest("base64");
      const page = String(index.source);
      const allowed = "script-src &#39;self&#39;";
      if (!page.includes(allowed) || !page.includes("</head>")) return this.error("the security policy is not where expected");
      index.source = page
        .replace(allowed, () => `${allowed} &#39;sha256-${hash}&#39;`)
        .replace("</head>", () => `<script>${script}</script></head>`);
    },
  };
}

/**
 * Writes the privacy policy into its own HTML files. The rest of the site is one empty page that JavaScript fills in, and
 * whoever checks the policy without running it, as Google does to verify the sign-in, found no text. The app replaces it
 * when it starts. Render finds these files only with the final slash (/privacy/), so the links have it.
 */
function privacyHtml(): Plugin {
  return {
    name: "privacy-html",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset") return this.error("index.html is not in the build");
      const root = '<div id="root"></div>';
      const page = String(index.source);
      if (!page.includes(root)) return this.error("index.html has no empty root");
      const styles = Object.keys(bundle).find((file) => /ReadingPage-[^/]+\.css$/.test(file));
      if (!styles || !page.includes("</head>")) return this.error("the styles of the pages to read are not in the build");
      for (const [path, language] of [["privacy", "en"], ["privacitat", "ca"]] as const) {
        const source = page
          .replace('<html lang="en">', `<html lang="${language}">`)
          .replace("<title>Vegan Tools</title>", `<title>${PRIVACY[language].title} · Vegan Tools</title>`)
          .replace("</head>", `<link rel="stylesheet" href="/${styles}"></head>`)
          .replace(root, () => `<div id="root">${legalHtml(PRIVACY[language])}</div>`);
        this.emitFile({ type: "asset", fileName: `${path}/index.html`, source });
      }
    },
  };
}

/**
 * Writes /barcelona/, /girona/... (apps/web/src/city-pages.json): the curated vegan venues of each city, as plain HTML
 * with JSON-LD, so a search engine can find them without running JavaScript. Venues come from packages/domain featured
 * data, and only those marked 100 % vegan are listed. Catalan cities only, as the roadmap says for now.
 */
function cityPages(): Plugin {
  return {
    name: "city-pages",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset") return this.error("index.html is not in the build");
      const root = '<div id="root"></div>';
      const page = String(index.source);
      if (!page.includes(root) || !page.includes("</head>")) return this.error("index.html has no empty root");
      const featured = fileURLToPath(new URL("../../packages/domain/src/data/featured/", import.meta.url));
      const cities = JSON.parse(readFileSync(new URL("./src/city-pages.json", import.meta.url), "utf8")) as City[];
      for (const city of cities) {
        const venues = (JSON.parse(readFileSync(join(featured, `${city.slug}.json`), "utf8")) as Array<CityVenue & { isVegan: boolean }>)
          .filter((venue) => venue.isVegan === true);
        if (venues.length === 0) return this.error(`no vegan venues for ${city.slug}`);
        const title = `Restaurants vegans a ${city.name} · Vegan Tools`;
        const source = page
          .replace('<html lang="en">', '<html lang="ca">')
          .replace("<title>Vegan Tools</title>", `<title>${title}</title>`)
          .replace("</head>", `<script type="application/ld+json">${restaurantJsonLd(venues, "https://vegantools.org")}</script></head>`)
          .replace(root, () => `<div id="root">${cityPageBody(city, venues)}</div>`);
        this.emitFile({ type: "asset", fileName: `${city.slug}/index.html`, source });
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  envDir: "../../",
  plugins: [
    contentSecurityPolicy(mode),
    preloadMapFiles(),
    privacyHtml(),
    cityPages(),
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Vegan Tools",
        short_name: "Vegan Tools",
        description: "Evidence-led tools for navigating a non-vegan world.",
        theme_color: "#12694a",
        background_color: "#f1f4ec",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "/icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        // Default patterns plus the barcode engine, so scanning works offline.
        globPatterns: ["**/*.{js,css,html,wasm,woff2}"],
        // For whoever does not run JavaScript; the app has the text already.
        globIgnores: ["privacy/**", "privacitat/**"],
        runtimeCaching: [
          // OpenFreeMap style + TileJSON are unversioned: serve cached, refresh in background.
          {
            urlPattern: /^https:\/\/tiles\.openfreemap\.org\/(styles\/[^/]+|planet)$/i,
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "openfreemap-styles",
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24 * 7, // 7 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          // Vector tiles (versioned planet path), fonts and sprites are immutable.
          {
            urlPattern: /^https:\/\/tiles\.openfreemap\.org\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "openfreemap-tiles",
              expiration: {
                maxEntries: 3000,
                maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          // Raster fallback for devices without WebGL only.
          {
            urlPattern: /^https:\/\/[a-c]\.tile\.openstreetmap\.org\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "osm-tiles",
              expiration: {
                maxEntries: 1200,
                maxAgeSeconds: 60 * 60 * 24 * 14, // 14 days
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          // Vite's module-preload helper is used by every lazy route. Left to
          // Rollup it can land in whichever vendor chunk first needs it (it
          // ended up in vendor-barcode), making every page download that chunk.
          if (id.includes("vite/preload-helper")) {
            return "vite-preload";
          }
          if (id.includes("node_modules/leaflet") || id.includes("node_modules/react-leaflet")) {
            return "vendor-leaflet";
          }
          if (id.includes("node_modules/maplibre-gl") || id.includes("node_modules/@maplibre/")) {
            return "vendor-maplibre";
          }
          if (id.includes("node_modules/barcode-detector") || id.includes("node_modules/zxing-wasm")) {
            return "vendor-barcode";
          }
          if (id.includes("node_modules/lucide-react")) {
            return "vendor-icons";
          }
          if (id.includes("node_modules/@tanstack/")) {
            return "vendor-query";
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
    proxy: {
      "/api": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
      "/v1": {
        target: "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
}));
