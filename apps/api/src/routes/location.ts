/**
 * @file location.ts
 * @description Approximate location from the hosting edge's geo headers (Cloudflare, Vercel).
 * The visitor's IP is never sent to anyone: without those headers the answer is Barcelona.
 */

import type { FastifyInstance } from "fastify";

export async function locationRoutes(app: FastifyInstance) {
  app.get<{
    Reply: {
      latitude: number;
      longitude: number;
      city?: string;
      country?: string;
    };
  }>("/v1/location/approximate", async (request, reply) => {
    // 1. Check Cloudflare hosting geo headers
    const cfLat = request.headers["cf-iplatitude"] as string | undefined;
    const cfLng = request.headers["cf-iplongitude"] as string | undefined;
    const cfCity = request.headers["cf-ipcity"] as string | undefined;
    const cfCountry = request.headers["cf-ipcountry"] as string | undefined;

    if (cfLat && cfLng && !isNaN(Number(cfLat)) && !isNaN(Number(cfLng))) {
      return reply.send({
        latitude: Number(cfLat),
        longitude: Number(cfLng),
        city: cfCity ? decodeURIComponent(cfCity) : undefined,
        country: cfCountry,
      });
    }

    // 2. Check Vercel / Render geo headers
    const vercelLat = request.headers["x-vercel-ip-latitude"] as string | undefined;
    const vercelLng = request.headers["x-vercel-ip-longitude"] as string | undefined;
    const vercelCity = request.headers["x-vercel-ip-city"] as string | undefined;
    const vercelCountry = request.headers["x-vercel-ip-country"] as string | undefined;

    if (vercelLat && vercelLng && !isNaN(Number(vercelLat)) && !isNaN(Number(vercelLng))) {
      return reply.send({
        latitude: Number(vercelLat),
        longitude: Number(vercelLng),
        city: vercelCity ? decodeURIComponent(vercelCity) : undefined,
        country: vercelCountry,
      });
    }

    // Default fallback coordinates (Barcelona center)
    return reply.send({
      latitude: 41.3879,
      longitude: 2.1699,
      city: "Barcelona",
      country: "ES",
    });
  });
}
