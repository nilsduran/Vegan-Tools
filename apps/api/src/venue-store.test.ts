import { describe, expect, it } from "vitest";
import { MemoryVenueStore, SupabaseVenueStore } from "./venue-store.js";

describe("VenueStore (System of Record & Tombstones)", () => {
  it("initializes with known featured restaurants and excludes tombstones", async () => {
    const store = new MemoryVenueStore();
    const rasoterra = await store.getVenue("rasoterra-bcn");
    expect(rasoterra).toBeUndefined();

    const isRasoterraTombstone = await store.isTombstone("rasoterra-bcn", "Rasoterra");
    expect(isRasoterraTombstone).toBe(true);

    const asante = await store.getVenue("asante-bcn");
    expect(asante).toBeDefined();
    expect(asante?.name).toBe("Asante");
    expect(asante?.status).toBe("verified_active");
  });

  it("marks a venue as permanently closed and prevents resurrection", async () => {
    const store = new MemoryVenueStore();
    const asante = await store.getVenue("asante-bcn");
    expect(asante).toBeDefined();

    // Mark as closed
    await store.markVenueClosed("asante-bcn", "auditor-1", "Owner retirement");

    // Must be gone from regular queries
    const closedAsante = await store.getVenue("asante-bcn");
    expect(closedAsante).toBeUndefined();

    // Must be recognized as tombstone
    const isTombstone = await store.isTombstone("asante-bcn");
    expect(isTombstone).toBe(true);

    // Attempting to modify or re-save throws error to prevent accidental resurrection
    await expect(
      store.saveVenue(
        {
          id: "asante-bcn",
          name: "Asante",
          address: "Some address",
          latitude: 41.37,
          longitude: 2.16,
          mapUrl: "https://example.com",
          provider: "curated",
          status: "verified_active",
          version: 2,
        },
        "crawler-bot",
        "EXTERNAL_SYNC",
      ),
    ).rejects.toThrow(/Cannot modify or resurrect permanently closed venue/);
  });

  it("needs two different people to close a venue", async () => {
    const store = new MemoryVenueStore();
    expect(await store.reportVenueClosed("asante-bcn", "ana", "closed")).toEqual({ closed: false });
    expect(await store.reportVenueClosed("asante-bcn", "ana", "closed")).toEqual({ closed: false });
    expect(await store.getVenue("asante-bcn")).toBeDefined();
    expect(await store.reportVenueClosed("asante-bcn", "biel", "closed")).toEqual({ closed: true });
    expect(await store.isTombstone("asante-bcn")).toBe(true);
  });

  it("counts the reports stored in Supabase by person", async () => {
    const events: Array<Record<string, unknown>> = [];
    const closed: string[] = [];
    const client = {
      from: (table: string) => {
        const query = {
          select: () => query, eq: () => query, neq: () => query,
          gte: async () => ({ data: events, error: null }),
          maybeSingle: async () => ({ data: null, error: null }),
          insert: async (row: Record<string, unknown>) => {
            if (row.event_type === "CLOSURE_REPORTED") events.push(row);
            return { error: null };
          },
          update: (row: { status: string }) => { closed.push(row.status); return query; },
          upsert: async () => ({ error: null }),
          table,
        };
        return query;
      },
    } as unknown as ConstructorParameters<typeof SupabaseVenueStore>[0];
    const store = new SupabaseVenueStore(client);
    expect(await store.reportVenueClosed("v1", "ana", "closed")).toEqual({ closed: false });
    expect(await store.reportVenueClosed("v1", "ana", "closed")).toEqual({ closed: false });
    expect(closed).toEqual([]);
    expect(await store.reportVenueClosed("v1", "biel", "closed")).toEqual({ closed: true });
    expect(closed).toEqual(["permanently_closed"]);
  });

  it("searches active venues by query and excludes closed ones", async () => {
    const store = new MemoryVenueStore();
    const results = await store.searchVenues({ query: "Vrutal" });
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0]?.name).toBe("Vrutal");

    const closedResults = await store.searchVenues({ query: "Rasoterra" });
    expect(closedResults).toHaveLength(0);
  });

  it("never features a place that is not 100 % vegan, whatever the database says", async () => {
    const saved: Array<Record<string, unknown>> = [];
    const rowFor = (id: string) => ({
      id, name: id, is_featured: true, status: "verified_active", latitude: 41.4, longitude: 2.1,
      classification: id === "vegan" ? "100_percent_vegan" : id,
    });
    const client = {
      from: () => {
        let id = "";
        const query = {
          select: () => query,
          neq: () => query,
          eq: (column: string, value: string) => { if (column === "id") id = value; return query; },
          // The tombstone lookup filters by status; none of these places is closed.
          maybeSingle: async () => ({ data: id ? rowFor(id) : null, error: null }),
          upsert: async (row: Record<string, unknown>) => { saved.push(row); return { error: null }; },
          insert: async () => ({ error: null }),
        };
        return query;
      },
    };
    const store = new SupabaseVenueStore(client as never);
    expect((await store.getVenue("vegan"))?.isFeatured).toBe(true);
    expect((await store.getVenue("vegetarian"))?.isFeatured).toBe(false);
    expect((await store.getVenue("veg_friendly"))?.isFeatured).toBe(false);

    store.isTombstone = async () => false;
    const place = (await store.getVenue("vegetarian"))!;
    await store.saveVenue({ ...place, isFeatured: true }, "someone", "EDIT");
    expect(saved[0]?.is_featured).toBe(false);
  });
});
