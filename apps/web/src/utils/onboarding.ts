/** Whether a new account still has to go through the welcome. */
import { useEffect, useState } from "react";

const DONE_EVENT = "vt-onboarding-done";
const newKey = (userId: string) => `vegan_tools_new_signup_${userId}`;
const doneKey = (userId: string) => `vegan_tools_onboarding_done_${userId}`;

export function markNewAccount(userId: string): void {
  try {
    localStorage.setItem(newKey(userId), "true");
  } catch {
    // Without space there is no welcome, but the person has to be able to sign in.
  }
}

export function isOnboardingPending(userId: string): boolean {
  return Boolean(localStorage.getItem(newKey(userId))) && !localStorage.getItem(doneKey(userId));
}

export function finishOnboarding(userId: string): void {
  localStorage.setItem(doneKey(userId), "true");
  localStorage.removeItem(newKey(userId));
  window.dispatchEvent(new Event(DONE_EVENT));
}

/** For what must not open on top of the welcome. */
export function useOnboardingPending(userId: string | undefined): boolean {
  const [, refresh] = useState(0);
  useEffect(() => {
    const update = () => refresh((count) => count + 1);
    window.addEventListener(DONE_EVENT, update);
    return () => window.removeEventListener(DONE_EVENT, update);
  }, []);
  return Boolean(userId) && isOnboardingPending(userId!);
}
