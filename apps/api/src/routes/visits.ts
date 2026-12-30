/**
 * @file visits.ts
 * @description API endpoints for personal restaurant visits diary and Top 4 favorites.
 * Enforces authenticated user checks matching the userId path parameter.
 */

import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import {
  restaurantCandidateSchema,
  saveVisitLogInputSchema,
  type RestaurantCandidate,
  type RestaurantVisitLog,
} from "@vegan-tools/domain";
import type { RestaurantVisitStore } from "../restaurant-visit-store.js";
import { authenticateRequest, createTokenVerifier, type TokenVerifier } from "../auth.js";

export interface VisitRoutesOptions {
  visitStore: RestaurantVisitStore;
  verifyToken?: TokenVerifier;
}

// Saved clients may hold restaurants without every field (older caches): require an id and a
// name, check the types of the rest, and drop anything else.
const top4RestaurantSchema = restaurantCandidateSchema.partial().required({ id: true, name: true });

export async function visitRoutes(app: FastifyInstance, options: VisitRoutesOptions) {
  const { visitStore } = options;
  const verifyToken = options.verifyToken ?? createTokenVerifier();

  // 1. Get user visits: GET /v1/users/:userId/visits
  app.get<{ Params: { userId: string } }>(
    "/v1/users/:userId/visits",
    async (request, reply) => {
      const { userId } = request.params;
      if (!userId) {
        return reply.code(400).send({ message: "User ID is required." });
      }

      // The diary holds personal notes: only its owner can read it.
      const user = await authenticateRequest(request, verifyToken);
      if (!user) {
        return reply.code(401).send({
          code: "UNAUTHORIZED",
          message: "You must be authenticated to read visit logs.",
        });
      }
      if (user.id !== userId) {
        return reply.code(403).send({
          code: "FORBIDDEN",
          message: "You cannot read visit logs of another user.",
        });
      }

      const visits = await visitStore.getUserVisits(userId);
      return reply.send({ visits });
    }
  );

  // 2. Save user visit: POST /v1/users/:userId/visits
  app.post<{ Params: { userId: string }; Body: unknown }>(
    "/v1/users/:userId/visits",
    async (request, reply) => {
      const { userId } = request.params;
      const user = await authenticateRequest(request, verifyToken);

      if (!user) {
        return reply.code(401).send({
          code: "UNAUTHORIZED",
          message: "You must be authenticated to save visit logs.",
        });
      }

      if (user.id !== userId) {
        return reply.code(403).send({
          code: "FORBIDDEN",
          message: "You cannot manage visit logs for another user.",
        });
      }

      const parsed = saveVisitLogInputSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          code: "INVALID_REQUEST",
          message: "Invalid visit log data.",
          errors: parsed.error.format(),
        });
      }

      const input = parsed.data;
      const now = new Date().toISOString();
      const visit: RestaurantVisitLog = {
        id: input.id || randomUUID(),
        userId,
        restaurantId: input.restaurantId,
        restaurantName: input.restaurantName,
        restaurantAddress: input.restaurantAddress,
        restaurantImage: input.restaurantImage,
        cuisine: input.cuisine,
        visitDate: input.visitDate,
        rating: input.rating,
        notes: input.notes || "",
        dishesTried: input.dishesTried || [],
        tags: input.tags || [],
        createdAt: now,
        updatedAt: now,
      };

      const saved = await visitStore.saveVisit(visit);
      return reply.code(201).send({ ok: true, visit: saved });
    }
  );

  // 3. Delete user visit: DELETE /v1/users/:userId/visits/:visitId
  app.delete<{ Params: { userId: string; visitId: string } }>(
    "/v1/users/:userId/visits/:visitId",
    async (request, reply) => {
      const { userId, visitId } = request.params;
      const user = await authenticateRequest(request, verifyToken);

      if (!user) {
        return reply.code(401).send({
          code: "UNAUTHORIZED",
          message: "You must be authenticated to delete visit logs.",
        });
      }

      if (user.id !== userId) {
        return reply.code(403).send({
          code: "FORBIDDEN",
          message: "You cannot manage visit logs for another user.",
        });
      }

      const deleted = await visitStore.deleteVisit(visitId, userId);
      return reply.code(200).send({ ok: true, success: deleted });
    }
  );

  // 3b. Put or take away a heart on a dish of a visit: PUT|DELETE /v1/users/:userId/visits/:visitId/dishes/:dish/heart
  const heartRoute = "/v1/users/:userId/visits/:visitId/dishes/:dish/heart";
  for (const method of ["put", "delete"] as const) {
    app[method]<{ Params: { userId: string; visitId: string; dish: string } }>(
      heartRoute,
      async (request, reply) => {
        const { userId, visitId } = request.params;
        const dish = typeof request.params.dish === "string" ? request.params.dish.trim() : "";
        const user = await authenticateRequest(request, verifyToken);
        if (!user) {
          return reply.code(401).send({ code: "UNAUTHORIZED", message: "You must be authenticated to like a dish." });
        }
        if (user.id !== userId) {
          return reply.code(403).send({ code: "FORBIDDEN", message: "You cannot manage hearts for another user." });
        }
        if (dish.length < 1 || dish.length > 200) {
          return reply.code(400).send({ code: "INVALID_REQUEST", message: "The dish must have a name of 1 to 200 characters." });
        }
        const result = await visitStore.setDishHeart(userId, visitId, dish, method === "put");
        if (result === "visit_not_found") {
          return reply.code(404).send({ code: "NOT_FOUND", message: "That visit does not exist." });
        }
        if (result === "dish_not_in_visit") {
          return reply.code(400).send({ code: "DISH_NOT_IN_VISIT", message: "That dish is not on this visit." });
        }
        if (result === "liked_on_another_visit") {
          return reply.code(409).send({
            code: "DISH_LIKED_ELSEWHERE",
            message: "You already liked this dish on another visit of this restaurant.",
          });
        }
        return reply.code(200).send({ ok: true });
      }
    );
  }

  // 3d. The hearts of this user, to show them on their visits: GET /v1/users/:userId/dish-hearts
  app.get<{ Params: { userId: string } }>("/v1/users/:userId/dish-hearts", async (request, reply) => {
    const { userId } = request.params;
    const user = await authenticateRequest(request, verifyToken);
    if (!user) {
      return reply.code(401).send({ code: "UNAUTHORIZED", message: "You must be authenticated to read your hearts." });
    }
    if (user.id !== userId) {
      return reply.code(403).send({ code: "FORBIDDEN", message: "You cannot read the hearts of another user." });
    }
    return reply.send({ hearts: await visitStore.getUserDishHearts(userId) });
  });

  // 3c. Hearts per dish of a restaurant, without who put them: GET /v1/dish-hearts?restaurantId=...
  app.get<{ Querystring: { restaurantId?: string } }>("/v1/dish-hearts", async (request, reply) => {
    const restaurantId = typeof request.query.restaurantId === "string" ? request.query.restaurantId.trim() : "";
    if (!restaurantId) {
      return reply.code(400).send({ code: "INVALID_REQUEST", message: "A restaurant id is required." });
    }
    const hearts = await visitStore.getRestaurantDishHearts(restaurantId);
    return reply.send({ hearts });
  });

  // 4. Get user top 4: GET /v1/users/:userId/top4
  app.get<{ Params: { userId: string } }>(
    "/v1/users/:userId/top4",
    async (request, reply) => {
      const { userId } = request.params;
      const restaurants = await visitStore.getUserTop4(userId);
      return reply.send({ restaurants });
    }
  );

  // 5. Save user top 4: PUT /v1/users/:userId/top4
  app.put<{ Params: { userId: string }; Body: { restaurants?: RestaurantCandidate[] } }>(
    "/v1/users/:userId/top4",
    async (request, reply) => {
      const { userId } = request.params;
      const user = await authenticateRequest(request, verifyToken);

      if (!user) {
        return reply.code(401).send({
          code: "UNAUTHORIZED",
          message: "You must be authenticated to update top 4 favorites.",
        });
      }

      if (user.id !== userId) {
        return reply.code(403).send({
          code: "FORBIDDEN",
          message: "You cannot update top 4 favorites for another user.",
        });
      }

      const raw = Array.isArray(request.body?.restaurants) ? request.body.restaurants : [];
      if (raw.length > 4) {
        return reply.code(400).send({
          code: "INVALID_REQUEST",
          message: "Top 4 favorites cannot exceed 4 restaurants.",
        });
      }

      // Stored and shown on the public profile: only well-formed restaurants go in.
      const parsed = raw.map((item) => top4RestaurantSchema.safeParse(item));
      if (parsed.some((result) => !result.success)) {
        return reply.code(400).send({
          code: "INVALID_REQUEST",
          message: "Top 4 favorites must be restaurants.",
        });
      }
      // The store's type wants full candidates; older clients may lack a field, as before.
      const restaurants = parsed.flatMap((result) => (result.success ? [result.data] : [])) as RestaurantCandidate[];
      await visitStore.saveUserTop4(userId, restaurants);
      return reply.code(200).send({ ok: true, restaurants: restaurants.slice(0, 4) });
    }
  );
}
