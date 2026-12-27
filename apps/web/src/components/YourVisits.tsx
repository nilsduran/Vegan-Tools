/** The visits of the person to a place, behind their own rating. */
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { RestaurantReview } from "@vegan-tools/domain";
import { tx, useLanguage } from "../i18n";
import { formatDay } from "../utils/date";
import { useDialog } from "../utils/dialog";
import type { RestaurantVisitLog } from "../utils/diary";
import { PhotoStrip } from "./PhotoStrip";
import { Rating } from "./Rating";

interface YourVisitsProps {
  placeName: string;
  visits: RestaurantVisitLog[];
  /** The published review: the only thing to show when its visit is not known. */
  review?: RestaurantReview;
  onClose: () => void;
  /** Without a visit, the review alone. */
  onEdit: (visit?: RestaurantVisitLog) => void;
  onLogAnother: () => void;
  onDelete: (visit: RestaurantVisitLog) => void;
  onDeleteReview: () => void;
}

export function YourVisits({ placeName, visits, review, onClose, onEdit, onLogAnother, onDelete, onDeleteReview }: YourVisitsProps) {
  const language = useLanguage();
  const dialogRef = useDialog(true, onClose);

  // Out of the map's panel, like the dialog to log a visit.
  return createPortal(
    <div ref={dialogRef} tabIndex={-1} className="sheet-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="your-visits-title your-visits-subtitle">
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-head">
          <div>
            <h2 id="your-visits-title">{placeName}</h2>
            <p id="your-visits-subtitle">{visits.length > 0 ? tx("Your visits") : tx("Your review")}</p>
          </div>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={tx("Close")}>
            <X size={24} aria-hidden="true" />
          </button>
        </div>

        <div className="sheet-form">
          <div className="sheet-body">
            <ul className="restaurant-visits-list card-list">
              {visits.map((visit) => (
                <li key={visit.id} className="visit">
                  <header>
                    <strong>{visit.visitDate ? formatDay(visit.visitDate, language) : tx("No date")}</strong>
                    <Rating value={visit.rating} />
                  </header>
                  {visit.notes && <p>{visit.notes}</p>}
                  {visit.dishesTried && visit.dishesTried.length > 0 && <p className="visit-dishes">{visit.dishesTried.join(" · ")}</p>}
                  {visit.photos && visit.photos.length > 0 && <PhotoStrip photos={visit.photos} />}
                  <div className="visit-actions">
                    <button type="button" onClick={() => onEdit(visit)}>{tx("Edit")}</button>
                    <button type="button" onClick={() => onDelete(visit)}>{tx("Delete visit")}</button>
                  </div>
                </li>
              ))}
              {visits.length === 0 && review && (
                <li className="visit">
                  <header>
                    <strong>{formatDay(review.createdAt, language)}</strong>
                    <Rating value={review.leavesScore} />
                  </header>
                  {review.comment && <p>{review.comment}</p>}
                  <div className="visit-actions">
                    <button type="button" onClick={() => onEdit()}>{tx("Edit")}</button>
                  </div>
                </li>
              )}
            </ul>
            {review && (
              <button type="button" className="visit-delete-review" onClick={onDeleteReview}>{tx("Delete my public review")}</button>
            )}
          </div>
          <div className="sheet-actions">
            <button type="button" className="primary-button" onClick={onLogAnother}>{tx("Log another visit")}</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
