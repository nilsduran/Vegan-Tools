import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { tx } from "../i18n";

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** To choose one, not to write the one there is. */
  isNew?: boolean;
}

export function PasswordField({ label, value, onChange, isNew = false }: PasswordFieldProps) {
  const [isShown, setIsShown] = useState(false);
  return (
    <div className="field auth-password">
      <label htmlFor="auth-password">{label}</label>
      <input
        id="auth-password"
        type={isShown ? "text" : "password"}
        autoComplete={isNew ? "new-password" : "current-password"}
        aria-describedby={isNew ? "auth-password-hint" : undefined}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        minLength={6}
      />
      <button type="button" className="icon-button" aria-pressed={isShown} aria-label={tx("Show what is typed")} onClick={() => setIsShown(!isShown)}>
        {isShown ? <EyeOff size={22} aria-hidden="true" /> : <Eye size={22} aria-hidden="true" />}
      </button>
      {isNew && <p id="auth-password-hint">{tx("At least 6 characters.")}</p>}
    </div>
  );
}
