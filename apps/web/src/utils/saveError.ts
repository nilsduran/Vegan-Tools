import { tx } from "../i18n";

/** What to tell someone whose change was not saved: the API's own explanation, when it gave one. */
export function saveErrorText(error: unknown): string {
  const { code, message } = error as { code?: string; message?: string };
  return code && message
    ? tx(message)
    : tx("Your change was not saved. Check your connection and try again.");
}
