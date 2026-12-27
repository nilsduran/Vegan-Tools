/**
 * @file PrivacyPage.tsx
 * @description Public privacy policy (/privacy and /privacitat). The text is in legal/privacy-text.ts.
 */

import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { tx, useLanguage } from "../i18n";
import { PRIVACY } from "../legal/privacy-text";
import { useDocumentHead } from "../utils/seo";
import "./PrivacyPage.css";

export function PrivacyPage() {
  const { title, lead, updated, sections } = PRIVACY[useLanguage()];
  useDocumentHead({ title, description: lead, path: "/privacy/", type: "website" });

  return (
    <div className="page values-page privacy-page">
      <nav className="values-nav" aria-label={tx("Navigation")}>
        <Link to="/" className="values-back-link">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{tx("Back to Home")}</span>
        </Link>
      </nav>

      <article className="values-manifesto-container">
        <header className="values-manifesto-header">
          <h1 className="values-title">{title}</h1>
          <p className="values-lead">{lead}</p>
          <p className="privacy-updated">{updated}</p>
        </header>
        <div className="values-manifesto-body">
          {sections.map(({ heading, paragraphs, items }) => (
            <section key={heading} className="values-section-text">
              <h2>{heading}</h2>
              {paragraphs?.map((text) => <p key={text}>{text}</p>)}
              {items && <ul>{items.map((text) => <li key={text}>{text}</li>)}</ul>}
            </section>
          ))}
        </div>
      </article>
    </div>
  );
}
