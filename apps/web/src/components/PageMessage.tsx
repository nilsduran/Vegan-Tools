import type { ReactNode } from "react";

/** A whole page that only says one thing. */
export function PageMessage({ title, text, role, children }: { title: string; text: string; role?: "alert"; children: ReactNode }) {
  return (
    <div className="page page-message" role={role}>
      <h1>{title}</h1>
      <p>{text}</p>
      {children}
    </div>
  );
}
