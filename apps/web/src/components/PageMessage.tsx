import type { ReactNode } from "react";

/** A whole page that only says one thing: not found, or could not be opened. */
export function PageMessage({
  title,
  text,
  role,
  children,
}: {
  title: string;
  text: string;
  role?: "alert";
  children: ReactNode;
}) {
  return (
    <div className="page" role={role} style={{ textAlign: "center", padding: "4rem 1.5rem" }}>
      <h1 style={{ marginBottom: "0.5rem", fontSize: "var(--fs-xl)" }}>{title}</h1>
      <p style={{ color: "var(--muted)", marginBottom: "1.5rem" }}>{text}</p>
      <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap" }}>{children}</div>
    </div>
  );
}
