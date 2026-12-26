import { tx } from "../i18n";

export function PhotoStrip({ photos }: { photos: string[] }) {
  return (
    <div className="photo-strip">
      {photos.map((src, index) => (
        <a key={index} href={src} target="_blank" rel="noreferrer">
          <img src={src} alt={`${tx("Photo")} ${index + 1}`} />
        </a>
      ))}
    </div>
  );
}
