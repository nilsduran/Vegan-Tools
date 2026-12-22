/**
 * @file gemini.ts
 * @description One Gemini answer from a list of models, as fast as the provider allows.
 *
 * Measured in November and December 2026: a healthy model answers a photo or a page in
 * 2 to 3 s, but an overloaded one takes 14 to 30 s just to say "busy". So:
 * - out of quota (429): the next model at once; the same one would refuse again.
 * - busy (503) quickly: one more try, then the next model. Busy slowly: the next model.
 * - no answer after `hedgeAfterMs`: the next model starts too and the first answer wins.
 *   The slow one is not cancelled until then, so nothing that used to work is lost.
 */

import type { GoogleGenAI } from "@google/genai";
import { DailyLimitError, geminiBudget } from "./gemini-budget.js";
import { recordGeminiCall } from "./usage-counters.js";

export type GenerateParams = Parameters<GoogleGenAI["models"]["generateContent"]>[0];
export type GenerateResult = Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>;

export interface GenerateOptions {
  /** Name for the usage counters. */
  feature: string;
  models: string[];
  /** Total time for one answer, across models. */
  budgetMs: number;
  /** Longest wait for one model. */
  attemptTimeoutMs: number;
  /** Start the next model as well when one has not answered by then. */
  hedgeAfterMs: number;
  /** Errors that another model would give too (a bad request) stop here unless this is set. */
  tryNextOnAnyError?: boolean;
}

const BUSY_MESSAGE = "Automatic recognition is busy right now. Try again in a minute.";
/** Without its second look, a menu would be saved for everyone with dishes wrongly called vegan. */
const SAFETY_REVIEW = "menu_review";
const RETRY_DELAY_MS = 800;
const SLOW_FAILURE_MS = 5_000;

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function isTimeout(error: unknown) {
  const name = error instanceof Error ? error.name : "";
  return name === "TimeoutError" || name === "AbortError" || /aborted|timed? ?out/i.test(String(error));
}

const isOutOfQuota = (error: unknown) => /429|resource_exhausted/i.test(messageOf(error));
const isBusy = (error: unknown) => /503|unavailable|high demand|overload/i.test(messageOf(error));
const isModelMissing = (error: unknown) => /404|not found|not supported/i.test(messageOf(error));

/** One call to one model, counted and within the daily budget. Every Gemini call goes through here. */
export async function generateOnce(
  ai: Pick<GoogleGenAI, "models">,
  feature: string,
  params: GenerateParams,
): Promise<GenerateResult> {
  const reservation = await geminiBudget.reserve(params.model, feature === SAFETY_REVIEW);
  try {
    const response = await ai.models.generateContent(params);
    reservation.settle(response.usageMetadata);
    recordGeminiCall(feature, response);
    return response;
  } catch (error) {
    if (isTimeout(error)) reservation.abandon();
    else reservation.release();
    throw error;
  }
}

export async function generateWithFallback(
  ai: Pick<GoogleGenAI, "models">,
  params: Omit<GenerateParams, "model">,
  options: GenerateOptions,
): Promise<GenerateResult> {
  const models = [...new Set(options.models)];
  const deadline = Date.now() + options.budgetMs;
  const finished = new AbortController();

  const attempt = async (model: string): Promise<GenerateResult> => {
    for (let retry = 0; ; retry += 1) {
      const remaining = deadline - Date.now();
      if (remaining < 1_000) throw new Error(BUSY_MESSAGE);
      const started = Date.now();
      try {
        return await generateOnce(ai, options.feature, {
          ...params,
          model,
          config: {
            ...params.config,
            abortSignal: AbortSignal.any([
              finished.signal,
              AbortSignal.timeout(Math.min(options.attemptTimeoutMs, remaining)),
            ]),
          },
        });
      } catch (error) {
        const retryHere = retry === 0 && isBusy(error) && !isTimeout(error) && Date.now() - started < SLOW_FAILURE_MS;
        if (!retryHere || finished.signal.aborted) throw error;
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
      }
    }
  };

  return new Promise<GenerateResult>((resolve, reject) => {
    let next = 0;
    let running = 0;
    let done = false;
    let hedge: NodeJS.Timeout | undefined;

    const finish = (settle: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(hedge);
      settle();
      finished.abort();
    };

    const launch = () => {
      const model = models[next];
      if (done || !model) return;
      next += 1;
      running += 1;
      clearTimeout(hedge);
      hedge = setTimeout(launch, options.hedgeAfterMs);
      attempt(model).then(
        (response) => finish(() => resolve(response)),
        (error: unknown) => {
          running -= 1;
          if (done) return;
          // No money left today: other models cannot be asked, but one already asked may answer.
          if (error instanceof DailyLimitError) {
            if (running === 0) finish(() => reject(error));
            return;
          }
          const worthAnother =
            options.tryNextOnAnyError || isOutOfQuota(error) || isBusy(error) || isTimeout(error) || isModelMissing(error);
          if (!worthAnother) return finish(() => reject(error));
          // Another model is already on it: wait for that one.
          if (running > 0) return;
          if (next < models.length && deadline - Date.now() >= 1_000) return launch();
          finish(() => reject(isTimeout(error) ? new Error(BUSY_MESSAGE) : error));
        },
      );
    };
    launch();
  });
}
