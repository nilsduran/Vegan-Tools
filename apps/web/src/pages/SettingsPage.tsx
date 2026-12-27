/** The account, how the person identifies, the language, the theme and their data. */
import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronRight, Download, Eraser, LogOut, Mail, Monitor, Moon, Pencil, Sun, Trash2, User } from "lucide-react";
import { isCloudAuthEnabled, useAuth } from "../auth";
import { deleteAccountApi, exportAccountApi } from "../api";
import { AuthDialog } from "../components/AuthDialog";
import { LanguageChoice } from "../components/LanguageChoice";
import { Choice, LIFESTYLES } from "../components/Choice";
import { tx, useLanguage } from "../i18n";
import { useLifestyle } from "../lifestyle";
import { useTheme } from "../theme";
import { useAnnouncement } from "../utils/announce";
import { clearLocalDiaryData, getDiaryLogs, getUserTop4 } from "../utils/diary";
import { useDocumentHead } from "../utils/seo";
import { clearUserLists, loadUserLists } from "../utils/userLists";
import "./SettingsPage.css";

const THEMES = [
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
  { id: "system", label: "System", Icon: Monitor },
] as const;

export function SettingsPage() {
  useLanguage();
  useDocumentHead({
    title: tx("Settings"),
    description: tx("Manage your Vegan Tools account, dietary preferences, language, and privacy settings."),
    path: "/settings",
    type: "website",
  });
  const navigate = useNavigate();
  const { user, token, signOut, updateUsername } = useAuth();
  const { theme, setTheme } = useTheme();
  const { lifestyle, setLifestyle } = useLifestyle();

  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isEditingUsername, setIsEditingUsername] = useState(false);
  const [newUsername, setNewUsername] = useState(user?.username || "");
  const [usernameSaving, setUsernameSaving] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [isCacheCleared, setIsCacheCleared] = useState(false);
  // For screen readers: on the screen it can already be seen.
  const [message, setMessage] = useState("");
  useAnnouncement(message);
  const accountRef = useRef<HTMLHeadingElement>(null);

  const closeUsernameForm = () => {
    setIsEditingUsername(false);
    setUsernameError(null);
    // The form had the focus.
    accountRef.current?.focus();
  };

  const handleUsernameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || newUsername.trim() === user?.username) {
      closeUsernameForm();
      return;
    }
    setUsernameSaving(true);
    setUsernameError(null);
    try {
      const res = await updateUsername(newUsername.trim());
      if (res?.error) {
        setUsernameError(res.error);
      } else {
        closeUsernameForm();
        setMessage(tx("Username updated successfully!"));
      }
    } catch (err) {
      setUsernameError(err instanceof Error ? err.message : tx("Your profile could not be saved. Please try again."));
    } finally {
      setUsernameSaving(false);
    }
  };

  const [accountError, setAccountError] = useState<string | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const handleExportData = async () => {
    setAccountError(null);
    try {
      const cloud = isCloudAuthEnabled && user && token ? await exportAccountApi(token) : null;
      const exportPayload = {
        exportedAt: new Date().toISOString(),
        user: {
          id: user?.id,
          username: user?.username,
          email: user?.email,
        },
        lifestyle: localStorage.getItem("vegan_tools_lifestyle_identity") || "vegan",
        theme: localStorage.getItem("vegan-tools-theme") || "system",
        language: localStorage.getItem("vegan-tools-language") || "ca",
        top4Restaurants: getUserTop4(user?.id),
        diaryLogs: getDiaryLogs(user?.id),
        userLists: loadUserLists(),
        cloud,
      };
      const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `vegan-tools-${user?.username || "user"}-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setAccountError(tx("Your data could not be exported. Please try again."));
    }
  };

  const handleDeleteAccount = async () => {
    const confirmation = confirm(
      tx("Are you sure you want to delete your account? All your personal logs and reviews will be permanently deleted.")
    );
    if (!confirmation) return;

    setAccountError(null);
    setDeletingAccount(true);
    try {
      // Server first: if it fails, nothing is cleared on this device and the person is told.
      if (isCloudAuthEnabled && token) await deleteAccountApi(token);
      if (user?.id) clearLocalDiaryData(user.id);
      clearUserLists();
      await signOut();
      navigate("/");
    } catch {
      setAccountError(tx("Your account could not be fully deleted. Please try again."));
    } finally {
      setDeletingAccount(false);
    }
  };

  const clearCache = () => {
    localStorage.removeItem("restaurant_menus_cache");
    localStorage.removeItem("recent_product_scans_v1");
    setIsCacheCleared(true);
    setMessage(tx("Local cache cleared successfully!"));
  };

  return (
    <div className="page settings-page">
      <Link to="/profile" className="detail-back-link">
        <ArrowLeft size={20} aria-hidden="true" />
        {tx("Profile")}
      </Link>
      <h1>{tx("Settings")}</h1>

      <section>
        <h2 ref={accountRef} tabIndex={-1}>{tx("Account")}</h2>
        {!user ? (
          <ul className="card-list card-rows">
            <li>
              <button type="button" onClick={() => setIsSigningIn(true)}>
                <User size={21} aria-hidden="true" />
                <span>{tx("Sign in / Create account")}</span>
                <ChevronRight size={19} aria-hidden="true" />
              </button>
            </li>
          </ul>
        ) : (
          <ul className="card-list card-rows">
            <li>
              {isEditingUsername ? (
                <form className="field username-form" onSubmit={(event) => void handleUsernameSubmit(event)}>
                  <label htmlFor="settings-username-input">{tx("Username")}</label>
                  <input
                    id="settings-username-input"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    aria-describedby="settings-username-hint"
                    required
                    autoFocus
                    value={newUsername}
                    onChange={(event) => setNewUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ""))}
                    minLength={3}
                    maxLength={25}
                  />
                  <p id="settings-username-hint">{tx("Letters, numbers, underscores and dots. Maximum 2 changes per month.")}</p>
                  {usernameError && <p className="sheet-alert" role="alert">{usernameError}</p>}
                  <div>
                    <button type="button" className="secondary-button" onClick={closeUsernameForm} disabled={usernameSaving}>{tx("Cancel")}</button>
                    <button type="submit" className="primary-button" disabled={usernameSaving || newUsername.trim().length < 3 || newUsername.trim() === user.username}>
                      {usernameSaving ? tx("Saving…") : tx("Save")}
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setNewUsername(user.username);
                    setIsEditingUsername(true);
                  }}
                >
                  <User size={21} aria-hidden="true" />
                  <span>{tx("Username")}</span>
                  <em>{user.username}</em>
                  <Pencil size={18} aria-hidden="true" />
                </button>
              )}
            </li>
            {user.email && (
              <li>
                <p>
                  <Mail size={21} aria-hidden="true" />
                  <span>{tx("Email")}</span>
                  <em>{user.email}</em>
                </p>
              </li>
            )}
          </ul>
        )}
      </section>

      <section>
        <h2 id="settings-lifestyle">{tx("How do you identify?")}</h2>
        <Choice options={LIFESTYLES} value={lifestyle} onChange={setLifestyle} labelledBy="settings-lifestyle" />
      </section>

      <section>
        <h2 id="settings-language">{tx("Language")}</h2>
        <LanguageChoice labelledBy="settings-language" />
      </section>

      <section>
        <h2 id="settings-theme">{tx("Theme")}</h2>
        <div className="segmented" role="group" aria-labelledby="settings-theme">
          {THEMES.map(({ id, label, Icon }) => (
            <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)}>
              <Icon size={19} aria-hidden="true" />
              {tx(label)}
            </button>
          ))}
        </div>
      </section>

      <section>
        <h2>{tx("Your data")}</h2>
        <ul className="card-list card-rows">
          <li>
            <button type="button" onClick={() => void handleExportData()}>
              <Download size={21} aria-hidden="true" />
              <span>{tx("Download it all")}</span>
              <em>JSON</em>
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          </li>
          <li>
            <button type="button" onClick={clearCache}>
              <Eraser size={21} aria-hidden="true" />
              <span>{tx("Clear local cache")}</span>
              {isCacheCleared && <em>{tx("Done")}</em>}
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          </li>
        </ul>
      </section>

      {user && (
        <ul className="card-list card-rows settings-leave">
          <li>
            <button type="button" onClick={() => void signOut()}>
              <LogOut size={21} aria-hidden="true" />
              <span>{tx("Sign out")}</span>
            </button>
          </li>
          <li>
            <button type="button" className="is-dangerous" onClick={() => void handleDeleteAccount()} disabled={deletingAccount}>
              <Trash2 size={21} aria-hidden="true" />
              <span>{tx("Delete account and data")}</span>
            </button>
          </li>
        </ul>
      )}
      {accountError && <p className="sheet-alert" role="alert">{accountError}</p>}

      <AuthDialog isOpen={isSigningIn} onClose={() => setIsSigningIn(false)} />
    </div>
  );
}
