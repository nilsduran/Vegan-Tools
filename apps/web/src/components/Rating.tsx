import { useLanguage } from "../i18n";
import { formatRating } from "../utils/rating";

/** The leaf of a rating, drawn to be a little taller than the digits it follows. */
export function RatingLeafMark() {
  return (
    <svg className="rating-mark" viewBox="1 1 21 21" aria-hidden="true">
      <path d="M11 20A7 7 0 0 1 9.800 6.100C15.500 5 17 4.480 19 2c1 2 2 4.180 2 8 0 5.500-4.780 10-10 10Z" fill="currentColor" />
      <path d="M2 21c0-3 1.850-5.360 5.080-6C9.500 14.520 12 13 13 12" fill="none" />
    </svg>
  );
}

/** A place has a single rating, always in leaves. */
export function Rating({ value }: { value: number }) {
  const language = useLanguage();
  const text = formatRating(value, language);
  return (
    <span className="rating" role="img" aria-label={language === "ca" ? `${text} de 5 fulles` : `${text} out of 5 leaves`}>
      {text}
      <RatingLeafMark />
    </span>
  );
}
