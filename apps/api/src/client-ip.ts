import type { FastifyRequest } from "fastify";

/** IPv6 customers get a whole /64, so counting single addresses would let one person rotate them. */
function ipv6Network(address: string): string {
  const [head = "", tail] = address.toLowerCase().split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const groups = tail === undefined ? start : [...start, ...Array<string>(Math.max(0, 8 - start.length - end.length)).fill("0"), ...end];
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/**
 * Who to count a request against. X-Forwarded-For is written by the client and Render only appends
 * to it, so it is not used. Render sits behind Cloudflare, which sets CF-Connecting-IP itself and
 * refuses requests that already carry it (checked against the live API on 2026-12-22). Anywhere else a
 * client could write that header too, so it only counts on Render.
 */
export function clientKey(request: FastifyRequest): string {
  const header = process.env.RENDER ? request.headers["cf-connecting-ip"] : undefined;
  const address = (typeof header === "string" && header.trim()) || request.ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1]!;
  return address.includes(":") ? ipv6Network(address) : address;
}
