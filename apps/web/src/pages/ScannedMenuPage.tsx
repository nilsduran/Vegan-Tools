/**
 * @file ScannedMenuPage.tsx
 * @description Menu from a QR code on a restaurant table: the scanner sends the link
 * here, and the page analyses it and shows what can be ordered.
 */

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, LoaderCircle } from "lucide-react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { classifyScannedCode, NOT_A_MENU_ERROR, type MenuDraft } from "@vegan-tools/domain";
import { analyzeScanUrl, discoverMenuByUrl, restaurantIdByWebsite } from "../api";
import { MenuView } from "../components/MenuView";
import { followMenuDraft } from "../menu-polling";
import { UniversalResult } from "../components/UniversalResult";
import { tx, useLanguage } from "../i18n";
import { useDocumentHead } from "../utils/seo";

function scannedMenuUrl(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const scanned = classifyScannedCode(raw);
  return scanned.kind === "menu_url" || scanned.kind === "url" ? scanned.url : undefined;
}

export function ScannedMenuPage() {
  const [searchParams] = useSearchParams();
  const url = scannedMenuUrl(searchParams.get("url"));
  useDocumentHead({ title: tx("Scanned menu"), path: "/scan/menu", type: "website" });

  // A link to a restaurant we already know: its page, not a new reading of the menu (which costs AI quota).
  const venue = useQuery({
    queryKey: ["scanned-venue", url],
    queryFn: () => restaurantIdByWebsite(url ?? ""),
    enabled: Boolean(url),
    staleTime: Infinity,
    retry: false,
  });

  const [reading, setReading] = useState<MenuDraft>();
  const menu = useQuery({
    queryKey: ["scanned-menu", url],
    queryFn: async ({ signal }) => {
      setReading(undefined);
      return followMenuDraft(await discoverMenuByUrl(url ?? ""), () => signal.aborted, setReading);
    },
    enabled: Boolean(url) && venue.isFetched && !venue.data,
    staleTime: Infinity,
    retry: false,
  });

  // Not a menu after all (an article, a review, a shop page): check it as an
  // ordinary link instead, unless that check also says "menu".
  const notAMenu = menu.data?.error === NOT_A_MENU_ERROR;
  const language = useLanguage();
  const asLink = useQuery({
    queryKey: ["scanned-link", url, language],
    queryFn: () => analyzeScanUrl(url ?? "", language),
    enabled: Boolean(url) && notAMenu,
    staleTime: Infinity,
    retry: false,
  });
  const linkResult = asLink.data && !asLink.data.menuUrl ? asLink.data : undefined;
  const checkingLink = notAMenu && asLink.isPending;
  // The dishes found so far, while the rest of the menu is read.
  const shown = menu.data ?? (menu.isPending ? reading : undefined);
  const hasDishes = Boolean(shown && shown.sections.length > 0);
  const failed = !linkResult && !checkingLink && (!url || menu.isError || (menu.data && menu.data.sections.length === 0));

  if (venue.data) return <Navigate to={`/restaurant/${encodeURIComponent(venue.data)}`} replace />;

  return (
    <div className="page">
      {url && ((menu.isPending && !hasDishes) || checkingLink) && (
        <div className="loading"><LoaderCircle className="spin" />{tx(checkingLink ? "This is not a menu. Checking the link…" : "Reading the menu…")}</div>
      )}
      {linkResult && <UniversalResult result={linkResult} />}
      {failed && !menu.isPending && (
        <div className="scanner-external-result" role="alert">
          <strong>{tx(notAMenu ? "This link is not a restaurant menu." : "This link does not look like a menu we can read.")}</strong>
          {menu.data?.error && !notAMenu && <p className="muted">{tx(menu.data.error)}</p>}
          <div className="not-found-actions">
            {url && (
              <a className="secondary-button" href={url} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden="true" />
                <span>{tx("Open scanned link")}</span>
              </a>
            )}
            <Link className={notAMenu ? "primary-button" : "secondary-button"} to="/scanner">{tx("Scan another")}</Link>
            {!notAMenu && <Link className="primary-button" to="/map?upload=1">{tx("Upload the menu")}</Link>}
          </div>
        </div>
      )}
      {shown && hasDishes && <MenuView key={shown.id} menu={shown} />}
    </div>
  );
}
