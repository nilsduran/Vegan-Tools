/** To give the menu of a place: photos, a PDF or a link. On the map, and where a menu could not be found. */
import { useRef, useState, type FormEvent } from "react";
import { Camera, FileImage, FileText, Link2, Plus, X } from "lucide-react";
import { useAuth } from "../auth";
import { tx } from "../i18n";
import "./MenuUpload.css";

/** The API reads up to eight pages at once. */
const MAX_FILES = 8;

interface MenuUploadProps {
  title: string;
  /** Whose menu it is, when the page does not say it already. */
  placeName?: string;
  files: File[];
  onFilesChange: (files: File[]) => void;
  onReadFiles: (files: File[]) => Promise<void>;
  onReadLink: (url: string) => Promise<void>;
  error?: string;
}

export function MenuUpload({ title, placeName, files, onFilesChange, onReadFiles, onReadLink, error }: MenuUploadProps) {
  const { user } = useAuth();
  const [link, setLink] = useState("");
  const [reading, setReading] = useState<"files" | "link">();
  const [hasTooMany, setHasTooMany] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLButtonElement>(null);

  const read = async (what: "files" | "link", action: () => Promise<void>) => {
    if (reading) return;
    setReading(what);
    try {
      await action();
    } finally {
      setReading(undefined);
    }
  };

  const addFiles = (chosen: File[]) => {
    setHasTooMany(files.length + chosen.length > MAX_FILES);
    onFilesChange([...files, ...chosen].slice(0, MAX_FILES));
  };

  const handleLink = (event: FormEvent) => {
    event.preventDefault();
    const url = link.trim();
    if (url) void read("link", () => onReadLink(/^https?:\/\//i.test(url) ? url : `https://${url}`));
  };

  return (
    <div className="menu-give">
      <div className="menu-give-card">
        <svg viewBox="30 8 140 108" aria-hidden="true">
          <g transform="rotate(-4 100 62)">
            <rect x="42" y="16" width="116" height="92" rx="4" />
            <text x="100" y="46" textAnchor="middle">{tx("Menu")}</text>
            <path d="M56 62h66M134 62h12M56 77h54M134 77h12M56 92h66M134 92h12" />
          </g>
        </svg>
        <h2>{title}</h2>
        {placeName && <p><b>{placeName}</b></p>}
        <p>{tx("If you have it at hand, we read it and tell you what is vegan.")}</p>
        {!user && <p>{tx("Without an account, only you will see the menu you upload.")}</p>}

        {files.length > 0 && (
          <ol className="menu-give-files">
            {files.map((file, index) => (
              <li key={`${file.name}-${file.lastModified}-${index}`}>
                {file.type === "application/pdf" ? <FileText size={20} aria-hidden="true" /> : <FileImage size={20} aria-hidden="true" />}
                <span>{file.name}</span>
                <button
                  type="button"
                  disabled={Boolean(reading)}
                  aria-label={`${tx("Remove")}: ${file.name}`}
                  onClick={() => {
                    setHasTooMany(false);
                    onFilesChange(files.filter((_, other) => other !== index));
                    mainRef.current?.focus();
                  }}
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
        )}
        {hasTooMany && <p role="alert">{tx("Maximum limit of 8 files reached.")}</p>}

        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          accept="application/pdf,image/jpeg,image/png,image/webp"
          multiple
          onChange={(event) => {
            const chosen = [...(event.target.files ?? [])];
            event.target.value = "";
            if (chosen.length > 0) addFiles(chosen);
          }}
        />
        {files.length > 0 && files.length < MAX_FILES && (
          <button type="button" className="menu-give-more" disabled={Boolean(reading)} onClick={() => inputRef.current?.click()}>
            <Plus size={20} aria-hidden="true" />
            <span>{tx("Add another page")}</span>
          </button>
        )}
        {/* The same button in both steps, so that the keyboard does not lose its place. */}
        <button
          ref={mainRef}
          type="button"
          className="menu-give-main"
          disabled={Boolean(reading)}
          onClick={() => (files.length > 0 ? void read("files", () => onReadFiles(files)) : inputRef.current?.click())}
        >
          {files.length === 0 && <Camera size={20} aria-hidden="true" />}
          <span>{files.length === 0 ? tx("Take a photo or upload a PDF") : reading === "files" ? tx("Reading the menu…") : tx("Read the menu")}</span>
        </button>
      </div>

      <form className="field menu-give-link" onSubmit={handleLink}>
        <label htmlFor="menu-link">{tx("Or paste its link")}</label>
        <div className="search-field">
          <Link2 size={19} aria-hidden="true" />
          <input
            id="menu-link"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="https://"
            value={link}
            onChange={(event) => setLink(event.target.value)}
          />
          <button type="submit" className="text-button" disabled={Boolean(reading) || !link.trim()}>
            {reading === "link" ? tx("Searching…") : tx("Search")}
          </button>
        </div>
      </form>
      {error && <p className="sheet-alert" role="alert">{error}</p>}
    </div>
  );
}
