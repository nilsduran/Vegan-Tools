/** An address that matches no page. */
import { House, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import { tx } from "../i18n";
import { useDocumentHead } from "../utils/seo";
import "./NotFoundPage.css";

export function NotFoundPage() {
  useDocumentHead({ title: tx("There is nothing here") });

  return (
    <div className="page not-found">
      <svg viewBox="0 0 390 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <pattern id="lost-grid" width="17" height="17" patternUnits="userSpaceOnUse" patternTransform="translate(185 266) rotate(45)">
            <rect className="lost-street" width="17" height="17" />
            <path className="lost-block" d="M4 1.5h9l2.5 2.5v9L13 15.5H4L1.5 13V4z" />
          </pattern>
          <pattern id="lost-old-town" width="13" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
            <rect className="lost-street" width="13" height="10" />
            <rect className="lost-block" x=".7" y=".7" width="11.6" height="8.6" />
          </pattern>
        </defs>
        <rect x="-600" y="-200" width="1600" height="800" fill="url(#lost-old-town)" />
        <path d="M118 337 60 262 97 233 172 214 285 168 390 128V205L330 262 262 245 210 266 150 330Z" fill="url(#lost-grid)" />
        <path className="lost-park" d="M262 250 284 236 310 262 290 284Z" />
        {["lost-street", "lost-avenue"].map((road) => (
          <g key={road} className={`lost-road ${road}`}>
            <path d="M-600 480-10 285 35 262 97 233 172 214 285 168 400 124 1000-120" />
            <path d="M40 420 118 337 185 266 285 168 350 100 640-200" />
            <path d="M118 337 246 331 1000 300M210 266 246 331 280 420" />
          </g>
        ))}
        <g transform="translate(143 62) scale(2.1)">
          <path className="lost-pin" d="M25 1.5C12 1.5 1.5 12 1.5 25c0 15 12 25.500 20.200 38.500 1.600 2.500 5 2.500 6.600 0C36.500 50.500 48.500 40 48.500 25 48.500 12 38 1.500 25 1.500Z" />
          <text x="25" y="37" textAnchor="middle">?</text>
        </g>
      </svg>
      <div>
        <h1>{tx("There is nothing here")}</h1>
        <p>{tx("This address does not exist, or it has moved.")}</p>
        <Link to="/map" className="primary-button">
          <MapPin size={20} aria-hidden="true" />
          <span>{tx("Find a restaurant")}</span>
        </Link>
        <Link to="/" className="secondary-button">
          <House size={20} aria-hidden="true" />
          <span>{tx("Back to Home")}</span>
        </Link>
      </div>
    </div>
  );
}
