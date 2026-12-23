/**
 * @file announce.tsx
 * @description Tells screen readers about a result that appears without the focus moving to it.
 * A live region is only read reliably when it was already on the page before its text
 * changed, so there is one, always mounted, and every page writes to it.
 */

import { useEffect, useState } from "react";

let listener: ((text: string) => void) | undefined;

/** Reads `text` out whenever it changes. Nothing is read while it is empty. */
export function useAnnouncement(text: string | undefined) {
  useEffect(() => {
    if (text) listener?.(text);
  }, [text]);
}

/** The live region itself. Mounted once, in the application shell. */
export function Announcer() {
  const [text, setText] = useState("");

  useEffect(() => {
    let timer: number | undefined;
    listener = (next) => {
      // Emptied first: writing the same text twice changes nothing and would not be read.
      setText("");
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setText(next), 100);
    };
    return () => {
      window.clearTimeout(timer);
      listener = undefined;
    };
  }, []);

  return <div className="sr-only" role="status">{text}</div>;
}
