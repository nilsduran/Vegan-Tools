/** A page to read: about the project, privacy and terms. */
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { tx } from "../i18n";
import "./ReadingPage.css";

export function ReadingPage({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <article className="page reading">
      <Link to="/" className="detail-back-link">
        <ArrowLeft size={18} aria-hidden="true" />
        <span>{tx("Home")}</span>
      </Link>
      <h1>{title}</h1>
      <p className="reading-lead">{lead}</p>
      {children}
    </article>
  );
}
