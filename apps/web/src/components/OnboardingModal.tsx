/** The welcome of a new account: language, username and how the person identifies. */
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { tx, useLanguage } from "../i18n";
import { useLifestyle, type LifestyleIdentity } from "../lifestyle";
import { useAuth, type AuthUser } from "../auth";
import { useDialog } from "../utils/dialog";
import { LanguageChoice } from "./LanguageChoice";
import { Choice, LIFESTYLES } from "./Choice";
import "./OnboardingModal.css";

export interface OnboardingModalProps {
  user: AuthUser;
  isOpen?: boolean;
  onClose: () => void;
  onComplete?: () => void;
  initialStep?: 1 | 2 | 3;
}

export function OnboardingModal({ user, isOpen = true, onClose, onComplete, initialStep = 1 }: OnboardingModalProps) {
  useLanguage();
  const { updateUsername } = useAuth();
  const { lifestyle, setLifestyle } = useLifestyle();

  const [step, setStep] = useState<1 | 2 | 3>(initialStep);
  const [chosenUsername, setChosenUsername] = useState(
    user.username && !user.username.startsWith("vegi_") ? user.username : ""
  );
  const [selectedLifestyle, setSelectedLifestyle] = useState<LifestyleIdentity>(lifestyle || "vegan");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSkip = () => {
    localStorage.setItem(`vegan_tools_onboarding_done_${user.id}`, "true");
    onClose();
  };

  const dialogRef = useDialog(isOpen, handleSkip);

  // The button that changes the step goes away with it: without this the focus
  // would be lost and a screen reader would not read the new question.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true });
  }, [step, dialogRef]);

  if (!isOpen) return null;

  const handleFinish = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      if (chosenUsername.trim() && chosenUsername.trim() !== user.username) {
        const res = await updateUsername(chosenUsername.trim());
        if (res?.error) {
          setErrorMsg(res.error);
          setStep(2);
          setSaving(false);
          return;
        }
      }
      setLifestyle(selectedLifestyle);
      localStorage.setItem(`vegan_tools_onboarding_done_${user.id}`, "true");
      onComplete?.();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tx("Your profile could not be saved. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (step === 1) setStep(2);
    else if (step === 2) setStep(3);
    else void handleFinish();
  };

  const heading = step === 1 ? tx("Choose the language") : step === 2 ? tx("Choose your username") : tx("How do you identify?");
  const reason =
    step === 1
      ? undefined
      : step === 2
        ? tx("Everyone will see it next to your reviews.")
        : tx("It stays on this device. You can change it whenever you want.");

  return (
    <div ref={dialogRef} tabIndex={-1} className="sheet-backdrop welcome-backdrop" onClick={handleSkip} role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className="sheet" onClick={(event) => event.stopPropagation()}>
        <div className="sheet-scroll">
          <header className="sheet-poster">
            <div>
              {step > 1 && (
                <button type="button" className="welcome-back" aria-label={tx("Back")} disabled={saving} onClick={() => setStep(step === 3 ? 2 : 1)}>
                  <ArrowLeft size={24} aria-hidden="true" />
                </button>
              )}
              <span className="welcome-steps" role="img" aria-label={`${step} / 3`}>
                {[1, 2, 3].map((number) => <i key={number} className={number <= step ? "is-done" : undefined} />)}
              </span>
              <button type="button" className="welcome-skip" onClick={handleSkip}>{tx("Skip it")}</button>
            </div>
            <h2 id="onboarding-title">{heading}</h2>
            {reason && <p>{reason}</p>}
          </header>

          <form className="welcome" onSubmit={handleSubmit}>
            <div className="welcome-answer">
              {errorMsg && <p className="sheet-alert" role="alert">{errorMsg}</p>}

              {step === 1 && <LanguageChoice labelledBy="onboarding-title" isLarge />}

              {step === 2 && (
                <div className="field">
                  <input
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    aria-labelledby="onboarding-title"
                    aria-describedby="onboarding-username-hint"
                    required
                    autoFocus
                    value={chosenUsername}
                    onChange={(event) => setChosenUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ""))}
                    placeholder={tx("username (e.g. carla_vegan)")}
                    minLength={3}
                    maxLength={25}
                  />
                  <p id="onboarding-username-hint">{tx("Letters, numbers, underscores and dots. 3 to 25 characters.")}</p>
                </div>
              )}

              {step === 3 && <Choice options={LIFESTYLES} value={selectedLifestyle} onChange={setSelectedLifestyle} labelledBy="onboarding-title" isLarge />}
            </div>

            <button type="submit" className="primary-button" disabled={saving || (step === 2 && chosenUsername.trim().length < 3)}>
              {step < 3 ? tx("Continue") : saving ? tx("Saving…") : tx("Done")}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
