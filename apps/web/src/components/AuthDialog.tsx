/** To sign in, to create an account or to recover the password. */
import { createPortal } from "react-dom";
import { useEffect, useState, type FormEvent } from "react";
import { Leaf, LoaderCircle, X } from "lucide-react";
import { prefetchSupabase, useAuth } from "../auth";
import { tx, useLanguage } from "../i18n";
import { rememberAfterSignIn } from "../utils/afterSignIn";
import { useAnnouncement } from "../utils/announce";
import { useDialog } from "../utils/dialog";
import { PasswordField } from "./PasswordField";
import "./AuthDialog.css";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}

type Mode = "login" | "signup" | "reset";

const isLocal = () =>
  import.meta.env.DEV ||
  ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname) ||
  /^(192\.168|10)\./.test(window.location.hostname);

interface AuthDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  /** Why the person has to sign in, when it is for something in particular. */
  title?: string;
  subtitle?: string;
  /** What to go on with when coming back from Google, which leaves the page: `onSuccess` is not called then. */
  afterReturn?: Parameters<typeof rememberAfterSignIn>[0];
}

export function AuthDialog({ isOpen, onClose, onSuccess, title, subtitle, afterReturn }: AuthDialogProps) {
  useLanguage();
  const { signInWithGoogle, signInWithPassword, signUpWithPassword, requestPasswordReset, loginWithUsername } = useAuth();

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<Mode>("login");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const dialogRef = useDialog(isOpen, onClose);

  useEffect(() => {
    if (isOpen) prefetchSupabase();
  }, [isOpen]);

  // What was pressed can go away with the form: the focus must not be lost.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true });
  }, [mode, successMsg, dialogRef]);

  useAnnouncement(successMsg ?? undefined);

  // It stays mounted: whoever opens it next must not find what this person wrote.
  useEffect(() => {
    if (isOpen) return;
    setUsername("");
    setEmail("");
    setPassword("");
    setMode("login");
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const changeMode = (next: Mode) => {
    setMode(next);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleOAuth = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      rememberAfterSignIn(afterReturn);
      const res = await signInWithGoogle();
      // Without an error the page is leaving, and nobody has signed in yet: whoever goes back finds this dialog.
      if (res.error) {
        rememberAfterSignIn();
        setErrorMsg(res.error);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      if (mode === "login") {
        if (!email.trim() || !password) {
          setErrorMsg(tx("Invalid email or password."));
          return;
        }
        const res = await signInWithPassword(email, password);
        if (res.error) {
          setErrorMsg(res.error);
        } else {
          onSuccess?.();
          onClose();
        }
      } else if (mode === "signup") {
        if (!email.trim() || !username.trim() || !password) {
          setErrorMsg(tx("Please fill in all fields."));
          return;
        }
        const res = await signUpWithPassword(email, password, username);
        if (res.error) {
          setErrorMsg(res.error);
        } else {
          setSuccessMsg(res.message || tx("Account created successfully!"));
          // Until the link of the email is opened there is no session: the message has to stay.
          if (res.needsEmail) return;
          setTimeout(() => {
            onSuccess?.();
            onClose();
          }, 1500);
        }
      } else if (mode === "reset") {
        if (!email.trim()) {
          setErrorMsg(tx("Invalid email format."));
          return;
        }
        const res = requestPasswordReset
          ? await requestPasswordReset(email)
          : {
              message: tx(
                "If the account exists, we have sent instructions to reset your password."
              ),
            };
        if (res.error) {
          setErrorMsg(res.error);
        } else {
          setSuccessMsg(
            res.message ||
              tx("If the account exists, we have sent instructions to reset your password.")
          );
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const logInAs = (name: string) => {
    loginWithUsername(name);
    onClose();
    setTimeout(() => onSuccess?.(), 0);
  };

  const heading = mode === "login" ? (title ?? tx("Hello again")) : mode === "signup" ? tx("Create an account") : tx("Recover the password");
  const reason = mode === "reset" ? tx("We will send you a link to choose another one.") : (subtitle ?? tx("To rate, save places and log your visits."));

  // Out of the map's panel: its blur filter would trap a fixed dialog inside it, under the header.
  return createPortal(
    <div ref={dialogRef} tabIndex={-1} className="sheet-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="auth-dialog-title">
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-scroll">
          <header className="sheet-poster">
            <div>
              <Leaf size={28} aria-hidden="true" />
              <button type="button" className="sheet-close" onClick={onClose} aria-label={tx("Close")}>
                <X size={24} aria-hidden="true" />
              </button>
            </div>
            <h2 id="auth-dialog-title">{heading}</h2>
            <p>{reason}</p>
          </header>

          <div className="auth">
            {successMsg && <p className="sheet-notice">{successMsg}</p>}

            {isLocal() && !successMsg && (
              <div className="auth-localhost-box">
                <button type="button" onClick={() => logInAs("tester_local")}>{tx("Log in as")} <strong>tester_local</strong></button>
                <button type="button" onClick={() => logInAs("comunitat_veg")}>{tx("Log in as")} <strong>comunitat</strong></button>
              </div>
            )}

            {mode !== "reset" && !successMsg && (
              <>
                <button type="button" className="auth-google" disabled={loading} onClick={() => void handleOAuth()}>
                  <GoogleIcon />
                  {tx("Continue with Google")}
                </button>
                <p className="auth-or">{tx("or with email")}</p>
              </>
            )}

            {/* Once it is done there is nothing left to send. */}
            <form onSubmit={(event) => void handleSubmit(event)} hidden={Boolean(successMsg)}>
              {mode === "signup" && (
                <div className="field">
                  <label htmlFor="auth-username">{tx("Username")}</label>
                  <input
                    id="auth-username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    aria-describedby="auth-username-hint"
                    required
                    value={username}
                    onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ""))}
                    placeholder={tx("username (e.g. carla_vegan)")}
                    minLength={3}
                    maxLength={25}
                  />
                  <p id="auth-username-hint">{tx("Everyone will see it next to your reviews.")}</p>
                </div>
              )}

              <div className="field">
                <label htmlFor="auth-email">{tx("Email address")}</label>
                <input id="auth-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder={tx("you@example.com")} />
              </div>

              {mode !== "reset" && (
                <PasswordField label={tx("Password")} value={password} onChange={setPassword} isNew={mode === "signup"} />
              )}

              {mode === "login" && (
                <button type="button" className="auth-link auth-forgot" onClick={() => changeMode("reset")}>{tx("Forgot password?")}</button>
              )}

              {errorMsg && (
                <p ref={(alert) => alert?.scrollIntoView?.({ block: "nearest" })} className="sheet-alert" role="alert">{errorMsg}</p>
              )}

              <button type="submit" className="primary-button" disabled={loading}>
                {loading && <LoaderCircle size={20} className="spin" aria-hidden="true" />}
                {mode === "login" ? tx("Sign in") : mode === "signup" ? tx("Create account") : tx("Send the link")}
              </button>
            </form>

            {mode === "login" ? (
              <p className="auth-other">
                {tx("No account?")} <button type="button" className="auth-link" onClick={() => changeMode("signup")}>{tx("Create one")}</button>
              </p>
            ) : (
              <p className="auth-other">
                {mode === "signup" && `${tx("Already have one?")} `}
                <button type="button" className="auth-link" onClick={() => changeMode("login")}>{mode === "signup" ? tx("Sign in") : tx("Back to sign in")}</button>
              </p>
            )}

            {/* Also when signing in: Google creates the account if there was none. In a tab, not to lose what is written. */}
            {mode !== "reset" && (
              <p className="auth-privacy">
                {tx("You must be 16 or older to create an account.")}{" "}
                <a href="/terms" target="_blank" rel="noreferrer">{tx("Terms")}</a> · <a href="/privacy/" target="_blank" rel="noreferrer">{tx("Privacy")}</a>
              </p>
            )}
            <p className="auth-privacy">{tx("No trackers and no advertising cookies.")}</p>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
