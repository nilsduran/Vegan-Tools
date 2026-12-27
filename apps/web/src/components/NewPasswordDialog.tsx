/** After the link of «Forgot password?»: it signs the person in, and here they choose another one. */
import { useState, type FormEvent } from "react";
import { Leaf, X } from "lucide-react";
import { useAuth } from "../auth";
import { tx, useLanguage } from "../i18n";
import { useDialog } from "../utils/dialog";
import { PasswordField } from "./PasswordField";
import "./AuthDialog.css";

export default function NewPasswordDialog({ onClose }: { onClose: (isSaved: boolean) => void }) {
  useLanguage();
  const { setNewPassword } = useAuth();
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>();
  const dialogRef = useDialog(true, () => onClose(false));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setErrorMsg(undefined);
    const { error } = (await setNewPassword?.(password)) ?? {};
    setSaving(false);
    if (error) setErrorMsg(error);
    else onClose(true);
  };

  return (
    <div ref={dialogRef} tabIndex={-1} className="sheet-backdrop" role="dialog" aria-modal="true" aria-labelledby="new-password-title">
      <div className="sheet">
        <div className="sheet-scroll">
          <header className="sheet-poster">
            <div>
              <Leaf size={28} aria-hidden="true" />
              <button type="button" className="sheet-close" onClick={() => onClose(false)} aria-label={tx("Close")}>
                <X size={24} aria-hidden="true" />
              </button>
            </div>
            <h2 id="new-password-title">{tx("Choose another password")}</h2>
          </header>
          <div className="auth">
            {errorMsg && <p className="sheet-alert" role="alert">{errorMsg}</p>}
            <form onSubmit={(event) => void handleSubmit(event)}>
              <PasswordField label={tx("New password")} value={password} onChange={setPassword} isNew />
              <button type="submit" className="primary-button" disabled={saving}>{saving ? tx("Saving…") : tx("Save")}</button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
