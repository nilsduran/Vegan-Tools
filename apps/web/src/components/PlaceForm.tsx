/** To add a place, or to correct one. Everyone sees what it saves, so it needs an account. */
import { createPortal } from "react-dom";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { getRestaurantDiet, normalizeOpeningHours, type RestaurantCandidate, type RestaurantEditRequest } from "@vegan-tools/domain";
import { createCustomRestaurant, submitRestaurantEdit } from "../api";
import { useAuth } from "../auth";
import { tx, useLanguage } from "../i18n";
import { useDialog } from "../utils/dialog";
import { formatOpeningHours } from "../utils/openingHours";
import { saveErrorText } from "../utils/saveError";
import { AuthDialog } from "./AuthDialog";
import { Choice, type ChoiceOption } from "./Choice";
import { RestaurantBadgeIcon, VeganBadgeIcon, VegetarianBadgeIcon } from "./DietIcons";
import "./PlaceForm.css";

type Diet = "vegan" | "vegetarian" | "mixed";

const DIETS: ChoiceOption<Diet>[] = [
  { id: "vegan", label: "All vegan", Icon: VeganBadgeIcon, tone: "vegan" },
  { id: "vegetarian", label: "Vegetarian", Icon: VegetarianBadgeIcon, tone: "vegetarian" },
  { id: "mixed", label: "Mixed menu", Icon: RestaurantBadgeIcon, tone: "mixed" },
];

const dietOf = (place: RestaurantCandidate): Diet => {
  const shown = getRestaurantDiet(place);
  return shown === "all_vegan" ? "vegan" : shown === "vegetarian" ? "vegetarian" : "mixed";
};

/** «@name» is an Instagram profile; anything else, a link that may lack its protocol. */
const linkFrom = (text: string) => {
  const link = text.trim();
  if (/^@[\w.]+$/.test(link)) return `https://www.instagram.com/${link.slice(1)}/`;
  return link && !/^https?:\/\//i.test(link) ? `https://${link}` : link;
};
const isLink = (link: string) => /^https?:\/\/[^\s/]+\.[^\s/]+(\/\S*)?$/i.test(link);

interface PlaceFormProps {
  /** The one to correct. Without it, the form adds a new one. */
  place?: RestaurantCandidate;
  initialName?: string;
  onClose: () => void;
  onSaved?: (place: RestaurantCandidate, isClosed: boolean) => void;
}

export function PlaceForm({ place: current, initialName = "", onClose, onSaved }: PlaceFormProps) {
  const { user } = useAuth();
  const language = useLanguage();
  // As it was when the form opened: the page may load a newer copy meanwhile, and the difference
  // between the two is not something this person changed.
  const [place] = useState(current);
  const [name, setName] = useState(place?.name ?? initialName);
  const [address, setAddress] = useState(place?.address ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(place?.websiteUrl ?? "");
  // In the person's language, as the page shows them: the codes of OpenStreetMap are not for reading.
  const [shownHours] = useState(() => formatOpeningHours(place?.openingHours ?? "", language).join("; "));
  const [openingHours, setOpeningHours] = useState(shownHours);
  const [diet, setDiet] = useState(place && dietOf(place));
  const [isClosed, setIsClosed] = useState(false);
  const [notes, setNotes] = useState("");

  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [saved, setSaved] = useState<{ restaurant: RestaurantCandidate; closed: boolean }>();
  const hasSignedInRef = useRef(false);

  // The page changes when this closes, also if the person does not wait to read that it is saved.
  const close = () => {
    if (saved) onSaved?.(saved.restaurant, saved.closed);
    onClose();
  };
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => closeRef.current(), 1600);
    return () => clearTimeout(timer);
  }, [saved]);

  const dialogRef = useDialog(Boolean(user), close);

  if (!user) {
    return (
      <AuthDialog
        isOpen
        title={place ? tx("Sign in to edit this place") : tx("Sign in to add a restaurant")}
        subtitle={tx("Your corrections help the whole community.")}
        // It also closes itself after signing in, and then the form takes its place.
        onSuccess={() => {
          hasSignedInRef.current = true;
        }}
        onClose={() => {
          if (!hasSignedInRef.current) onClose();
          hasSignedInRef.current = false;
        }}
      />
    );
  }

  /** Only what this person changed: the rest may have been corrected by someone else meanwhile. */
  const changesOf = (before: RestaurantCandidate): RestaurantEditRequest => {
    if (isClosed) return { permanentlyClosed: true };
    const edit: RestaurantEditRequest = {};
    if (name.trim() !== (before.name || "")) edit.name = name.trim();
    if (address.trim() !== (before.address || "")) edit.address = address.trim();
    if (websiteUrl.trim() !== (before.websiteUrl || "")) edit.websiteUrl = linkFrom(websiteUrl);
    if (openingHours.trim() !== shownHours) {
      const hours = normalizeOpeningHours(openingHours) ?? "";
      if (hours !== normalizeOpeningHours(before.openingHours ?? "")) edit.openingHours = hours;
    }
    if (diet !== dietOf(before)) {
      edit.isVegan = diet === "vegan";
      edit.isVegetarian = diet !== "mixed";
    }
    return edit;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage("");
    if (!isClosed && !name.trim()) {
      setErrorMessage(tx("Restaurant name is required."));
      return;
    }
    const link = linkFrom(websiteUrl);
    if (!isClosed && link && link !== place?.websiteUrl && !isLink(link)) {
      setErrorMessage(tx("Write the whole link, or the name of their Instagram with an @."));
      return;
    }
    if (!isClosed && openingHours.trim() && openingHours.trim() !== shownHours && !normalizeOpeningHours(openingHours)) {
      setErrorMessage(tx("We do not understand these opening hours. Write them like this: Mon-Fri 13:00-16:00, 20:00-23:00; Sat 13:00-17:00; Sun closed"));
      return;
    }
    const edit = place && changesOf(place);
    if (edit && Object.keys(edit).length === 0) {
      setErrorMessage(tx("You have not changed anything."));
      return;
    }

    setIsSending(true);
    try {
      if (place && edit) {
        if (notes.trim()) edit.notes = notes.trim();
        const result = await submitRestaurantEdit(place.id, edit);
        // Closed meanwhile: it is saved all the same, and the page has to say so.
        if (dialogRef.current) setSaved(result);
        else onSaved?.(result.restaurant, result.closed);
      } else {
        const added = await createCustomRestaurant({
          name: name.trim(),
          address: address.trim(),
          websiteUrl: linkFrom(websiteUrl) || undefined,
        });
        // Closed meanwhile: the place is there, but the map does not jump to it.
        if (!dialogRef.current) return;
        onSaved?.(added, false);
        onClose();
      }
    } catch (error) {
      setErrorMessage(saveErrorText(error));
    } finally {
      setIsSending(false);
    }
  };

  // Out of the map's panel: its blur filter would trap a fixed dialog inside it, under the header.
  return createPortal(
    <div ref={dialogRef} tabIndex={-1} className="sheet-backdrop" role="dialog" aria-modal="true" aria-labelledby="place-form-title">
      <div className="sheet">
        <div className="sheet-head">
          <div>
            <h2 id="place-form-title">{place ? tx("Correct the details") : tx("Add a restaurant")}</h2>
            <p>{place ? place.name : tx("Everyone will see it on the map.")}</p>
          </div>
          <button type="button" className="sheet-close" onClick={close} aria-label={tx("Close")}>
            <X size={24} aria-hidden="true" />
          </button>
        </div>

        <form className="sheet-form" onSubmit={(event) => void handleSubmit(event)}>
          <div className="sheet-body place-form">
            {!isClosed && (
              <>
                <label className="field">
                  <span>{tx("Name")}</span>
                  <input type="text" value={name} onChange={(event) => setName(event.target.value)} required />
                </label>
                <label className="field">
                  <span>{tx("Address")}</span>
                  <input type="text" value={address} onChange={(event) => setAddress(event.target.value)} placeholder={tx("Street and number, town")} required={!place} />
                </label>
                <label className="field">
                  <span>{place ? tx("Website or Instagram") : tx("Website or link to the menu (optional)")}</span>
                  <input
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={websiteUrl}
                    onChange={(event) => setWebsiteUrl(event.target.value)}
                    placeholder="https://"
                  />
                </label>
              </>
            )}
            {place && !isClosed && (
              <>
                <label className="field">
                  <span>{tx("Opening hours")}</span>
                  <input type="text" value={openingHours} onChange={(event) => setOpeningHours(event.target.value)} placeholder={tx("Mon-Sat 13:00-16:00, 20:00-23:00")} />
                </label>
                <h3 id="place-form-diet">{tx("What do they serve?")}</h3>
                <Choice options={DIETS} value={diet} onChange={setDiet} labelledBy="place-form-diet" />
              </>
            )}
            {place && (
              <>
                <label className="field">
                  <span>{tx("How do you know? (optional)")}</span>
                  <textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={tx("I have been there, they say it on Instagram…")} />
                </label>
                <label className="switch">
                  <input type="checkbox" role="switch" checked={isClosed} onChange={(event) => setIsClosed(event.target.checked)} />
                  <span>
                    <b>{tx("It has closed for good")}</b>
                    {isClosed && <small>{tx("It will disappear from the map and the search for everyone.")}</small>}
                  </span>
                </label>
              </>
            )}
          </div>

          <div className="sheet-actions">
            {errorMessage && <p className="sheet-alert" role="alert">{errorMessage}</p>}
            {saved && (
              <p className="sheet-notice" role="status">
                {saved.closed ? tx("Saved. It will no longer appear for anyone.") : tx("Saved. Everyone will see the change.")}
              </p>
            )}
            <button type="button" className="secondary-button" onClick={close} disabled={isSending}>{saved ? tx("Close") : tx("Cancel")}</button>
            <button type="submit" className="primary-button" disabled={isSending || Boolean(saved) || (!place && (!name.trim() || !address.trim()))}>
              {isSending ? tx("Saving…") : !place ? tx("Add it") : isClosed ? tx("Report closed venue") : tx("Save changes")}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
