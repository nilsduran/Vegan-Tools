/** What Vegan Tools is and what it stands for (/about and /sobre). */
import { ChevronRight, Code2, FileText, Lock } from "lucide-react";
import { Link } from "react-router-dom";
import { ReadingPage } from "../components/ReadingPage";
import { tx } from "../i18n";
import { useDocumentHead } from "../utils/seo";

export function AboutPage() {
  useDocumentHead({
    title: tx("About Vegan Tools"),
    description: tx("Free and independent tools to make everyday vegan life easier."),
    path: "/about",
    type: "website",
  });

  return (
    <ReadingPage title={tx("About Vegan Tools")} lead={tx("Free and independent tools to make everyday vegan life easier.")}>
      <h2>{tx("Animals are not things")}</h2>
      <p>{tx("Veganism is an ethical stance against using animals. Each one lives an experience of their own and has the right to live without being harmed.")}</p>
      <h2>{tx("A safe space")}</h2>
      <p>{tx("We do not publish photos of dead animals or of dishes with meat.")}</p>
      <h2>{tx("No tracking")}</h2>
      <p>{tx("No tracking cookies and no ads. Your location is only used to show you what is nearby.")}</p>
      <h2>{tx("When in doubt, we say so")}</h2>
      <p>{tx("If we are not sure that something is vegan, we tell you.")}</p>
      <ul className="card-list card-rows">
        <li>
          <a href="https://github.com/nilsduran/Vegan-Tools" target="_blank" rel="noopener noreferrer">
            <Code2 size={21} aria-hidden="true" />
            <span>{tx("Open source on GitHub")}</span>
            <ChevronRight size={19} aria-hidden="true" />
          </a>
        </li>
        <li>
          <Link to="/privacy/">
            <Lock size={21} aria-hidden="true" />
            <span>{tx("Privacy")}</span>
            <ChevronRight size={19} aria-hidden="true" />
          </Link>
        </li>
        <li>
          <Link to="/terms">
            <FileText size={21} aria-hidden="true" />
            <span>{tx("Terms")}</span>
            <ChevronRight size={19} aria-hidden="true" />
          </Link>
        </li>
      </ul>
    </ReadingPage>
  );
}
