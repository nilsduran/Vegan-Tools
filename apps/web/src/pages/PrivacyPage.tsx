/**
 * @file PrivacyPage.tsx
 * @description Public privacy policy (/privacy and /privacitat). The text is in legal/privacy-text.ts.
 */

import { Fragment } from "react";
import { ReadingPage } from "../components/ReadingPage";
import { useLanguage } from "../i18n";
import { PRIVACY } from "../legal/privacy-text";
import { useDocumentHead } from "../utils/seo";

export function PrivacyPage() {
  const { title, lead, updated, sections } = PRIVACY[useLanguage()];
  useDocumentHead({ title, description: lead, path: "/privacy/", type: "website" });

  return (
    <ReadingPage title={title} lead={lead}>
      <p className="reading-date">{updated}</p>
      {sections.map(({ heading, paragraphs, items }) => (
        <Fragment key={heading}>
          <h2>{heading}</h2>
          {paragraphs?.map((text) => <p key={text}>{text}</p>)}
          {items && <ul>{items.map((text) => <li key={text}>{text}</li>)}</ul>}
        </Fragment>
      ))}
    </ReadingPage>
  );
}
