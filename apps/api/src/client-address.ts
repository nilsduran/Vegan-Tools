/**
 * @file client-address.ts
 * @description The address a request really comes from. `X-Forwarded-For` is written
 * by the client, so it is never trusted. On Render every request arrives through
 * Cloudflare, which overwrites `CF-Connecting-IP` with the real address.
 */

import type { FastifyRequest } from "fastify";

export function clientAddress(request: FastifyRequest): string {
  const fromEdge = process.env.RENDER ? request.headers["cf-connecting-ip"] : undefined;
  return typeof fromEdge === "string" && fromEdge ? fromEdge : request.ip;
}
