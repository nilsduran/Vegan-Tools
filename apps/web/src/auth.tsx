import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { SupabaseClient, User, Session } from "@supabase/supabase-js";
import { accountUsername, normalizeUsername, validateUsername } from "@vegan-tools/domain";
import { generateSafeUUID } from "./utils/uuid";
import { tx } from "./i18n";
import { setAuthToken } from "./api";
import { refreshTheme } from "./theme";
import { markNewAccount } from "./utils/onboarding";
// Not used here, but it has to read the address before Supabase cleans it.
import "./utils/afterSignIn";

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  usernameChanges?: number[];
}

export { normalizeUsername, validateUsername };

export interface AuthContextValue {
  user: AuthUser | null;
  session: Session | null;
  token: string | null;
  loading: boolean;
  signInWithGoogle: (chosenUsername?: string) => Promise<{ error?: string }>;
  signInWithApple: (chosenUsername?: string) => Promise<{ error?: string }>;
  signInWithMagicLink: (email: string, chosenUsername?: string) => Promise<{ error?: string; message?: string }>;
  signInWithPassword: (email: string, password: string) => Promise<{ error?: string }>;
  signUpWithPassword: (
    email: string,
    password: string,
    username: string
  ) => Promise<{ error?: string; message?: string; /** The account waits for the link sent by email. */ needsEmail?: boolean }>;
  requestPasswordReset?: (email: string) => Promise<{ error?: string; message?: string }>;
  /** The person comes from the link of «Forgot password?», and has to choose another one. */
  isRecovering?: boolean;
  endRecovery?: () => void;
  setNewPassword?: (password: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  updateUsername: (newUsername: string) => Promise<{ error?: string }>;
  loginWithUsername: (username: string) => void;
  loginAsDemoUser: (name?: string) => void;
}

/** Kept until there is a new password, also if the page reloads. */
const RECOVERY_KEY = "vegan_tools_recovering";
// Read now: Supabase takes it out of the address when it starts.
const cameFromRecoveryLink = typeof window !== "undefined" && window.location.hash.includes("type=recovery");

const AuthContext = createContext<AuthContextValue | null>(null);

const supabaseUrl = (
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ||
  "https://ictqmbgzaxmixhkazdce.supabase.co"
);
const supabaseKey = (
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)
)?.trim();

const hasSupabase = Boolean(supabaseUrl && supabaseKey);

/** True when accounts live in Supabase (production); false in the local demo mode. */
export const isCloudAuthEnabled = hasSupabase;

// The Supabase SDK is large, so it is loaded on demand in its own chunk.
let supabasePromise: Promise<SupabaseClient> | null = null;
let supabaseWanted: () => void = () => {};
const supabaseAsked = new Promise<void>((resolve) => { supabaseWanted = resolve; });
/** How long after the page has loaded a visitor without an account downloads the SDK. */
const IDLE_SDK_DELAY_MS = 3_000;

/**
 * Whether someone may be signed in, or is coming back from a sign-in or an email link: then the SDK cannot wait.
 * For everyone else it would only compete with the page's own files (the map draws later), so it waits.
 */
function mayHaveSession(): boolean {
  if (/[#&](access_token|error|type)=/.test(window.location.hash) || /[?&](code|error)=/.test(window.location.search)) return true;
  try {
    return getStoredLocalSession() !== null || Object.keys(localStorage).some((key) => /^sb-.+-auth-token/.test(key));
  } catch {
    return true;
  }
}

/** Resolves a moment after the page has loaded, or as soon as something needs the SDK. */
function whenSupabaseCanStart(): Promise<void> {
  const settled = new Promise<void>((resolve) => {
    const wait = () => setTimeout(resolve, IDLE_SDK_DELAY_MS);
    if (document.readyState === "complete") wait();
    else window.addEventListener("load", wait, { once: true });
  });
  return Promise.race([supabaseAsked, settled]);
}

function loadSupabase(): Promise<SupabaseClient> {
  supabaseWanted();
  supabasePromise ??= import("@supabase/supabase-js")
    .then(({ createClient }) => createClient(supabaseUrl, supabaseKey!))
    .catch((error: unknown) => {
      supabasePromise = null;
      throw error;
    });
  return supabasePromise;
}

/** Starts the SDK download before it is needed, as when the sign-in dialog opens. */
export function prefetchSupabase(): void {
  if (hasSupabase) void loadSupabase().catch(() => {});
}

function userFromSupabaseUser(user: User): AuthUser {
  const metadata = user.user_metadata || {};
  // The API signs the reviews with this same handle.
  const cleanUser = accountUsername(user);

  const name = metadata.full_name?.replace(/^@+/, "") || cleanUser;
  const avatarUrl = metadata.avatar_url || metadata.picture || undefined;

  return {
    id: user.id,
    username: cleanUser,
    email: user.email,
    name,
    avatarUrl,
  };
}

/** Signing up with an email leaves its own mark. With Google, the age of the account says it. */
function markIfBrandNew(user: User) {
  if (Math.abs(Date.now() - new Date(user.created_at).getTime()) < 60_000) markNewAccount(user.id);
}

interface LocalUserRecord {
  id: string;
  email: string;
  username: string;
  passwordHash: string;
  createdAt: string;
  usernameChanges: number[];
}

const USERS_STORAGE_KEY = "vegan_tools_users_store";
const SESSION_STORAGE_KEY = "vegan_tools_auth_session";
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function getStoredUsers(): LocalUserRecord[] {
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as LocalUserRecord[]) : [];
  } catch {
    return [];
  }
}

function saveStoredUsers(users: LocalUserRecord[]) {
  localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
}

async function hashPassword(password: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(`vtools_salt_${password}`);
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return btoa(password);
}

function getStoredLocalSession(): { user: AuthUser; token: string } | null {
  if (typeof localStorage === "undefined") return null;
  const stored = localStorage.getItem(SESSION_STORAGE_KEY);
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored) as { user?: AuthUser; token?: string };
    if (
      parsed.user?.username?.toLowerCase() === "nils" &&
      parsed.user.email?.includes("@localhost.local")
    ) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    if (parsed.user && parsed.user.username) {
      return {
        user: parsed.user,
        token: parsed.token || "authenticated_token",
      };
    }
  } catch {
    // Ignore invalid JSON
  }
  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => getStoredLocalSession()?.user ?? null);
  const [session, setSession] = useState<Session | null>(null);
  const [token, setToken] = useState<string | null>(() => getStoredLocalSession()?.token ?? null);
  const [loading, setLoading] = useState(true);
  const [isRecovering, setIsRecovering] = useState(() => sessionStorage.getItem(RECOVERY_KEY) !== null);

  useEffect(() => {
    setAuthToken(token);
  }, [token]);

  // Synchronize visual theme when authentication state changes
  useEffect(() => {
    refreshTheme();
  }, [user]);

  // Initialize Supabase session or restore persistent user session from localStorage
  useEffect(() => {
    if (!hasSupabase) {
      // Local persistent session restore
      const local = getStoredLocalSession();
      if (local) {
        setUser(local.user);
        setToken(local.token);
      }
      setLoading(false);
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    // Nobody to restore: the page is signed out already, and the SDK comes later.
    const now = mayHaveSession();
    if (!now) setLoading(false);

    void (now ? loadSupabase() : whenSupabaseCanStart().then(loadSupabase)).then((supabase) => {
      if (cancelled) return;

      void supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
        if (cancelled) return;
        if (currentSession?.user) {
          markIfBrandNew(currentSession.user);
          setSession(currentSession);
          setToken(currentSession.access_token);
          setUser(userFromSupabaseUser(currentSession.user));
        } else {
          const local = getStoredLocalSession();
          if (local) {
            setUser(local.user);
            setToken(local.token);
          }
        }
        setLoading(false);
      });

      const { data: authListener } = supabase.auth.onAuthStateChange(
        (event, newSession) => {
          // Supabase tells every open tab, and only the one the link opened has to ask.
          if (event === "PASSWORD_RECOVERY" && cameFromRecoveryLink) {
            sessionStorage.setItem(RECOVERY_KEY, "true");
            setIsRecovering(true);
          }
          if (newSession?.user) {
            markIfBrandNew(newSession.user);
            setSession(newSession);
            setToken(newSession.access_token);
            setUser(userFromSupabaseUser(newSession.user));
          } else {
            setSession(null);
            const local = event === "SIGNED_OUT" ? null : getStoredLocalSession();
            if (local) {
              setUser(local.user);
              setToken(local.token);
            } else {
              setToken(null);
              setUser(null);
            }
          }
          setLoading(false);
        }
      );
      unsubscribe = () => authListener.subscription.unsubscribe();
    }).catch(() => {
      // Supabase chunk failed to load (e.g. offline): fall back to the local session.
      if (cancelled) return;
      const local = getStoredLocalSession();
      if (local) {
        setUser(local.user);
        setToken(local.token);
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const signInWithGoogle = async (): Promise<{ error?: string }> => {
    if (!hasSupabase) {
      return { error: tx("Social login is unavailable without Supabase credentials.") };
    }
    const { error } = await (await loadSupabase()).auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.href,
      },
    });
    return error ? { error: error.message } : {};
  };

  const signInWithApple = async (): Promise<{ error?: string }> => {
    if (!hasSupabase) {
      return { error: tx("Social login is unavailable without Supabase credentials.") };
    }
    const { error } = await (await loadSupabase()).auth.signInWithOAuth({
      provider: "apple",
      options: {
        redirectTo: window.location.href,
      },
    });
    return error ? { error: error.message } : {};
  };

  const signInWithMagicLink = async (
    email: string,
  ): Promise<{ error?: string; message?: string }> => {
    if (!hasSupabase) {
      return requestPasswordReset(email);
    }
    const { error } = await (await loadSupabase()).auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: window.location.href,
      },
    });
    if (error) return { error: error.message };
    return { message: tx("We sent an access link to your email.") };
  };

  const signInWithPassword = async (
    email: string,
    password: string
  ): Promise<{ error?: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      return { error: tx("Invalid email or password.") };
    }

    if (!hasSupabase) {
      const users = getStoredUsers();
      const existing = users.find((u) => u.email.toLowerCase() === cleanEmail);
      if (!existing) {
        return { error: tx("Invalid email or password.") };
      }

      const inputHash = await hashPassword(password);
      if (existing.passwordHash !== inputHash) {
        return { error: tx("Invalid email or password.") };
      }

      const authenticatedUser: AuthUser = {
        id: existing.id,
        email: existing.email,
        username: existing.username,
        name: existing.username,
        usernameChanges: existing.usernameChanges,
      };

      const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
      const payload = btoa(
        JSON.stringify({
          sub: existing.id,
          email: existing.email,
          user_metadata: { full_name: existing.username, username: existing.username },
        })
      );
      const generatedToken = `${header}.${payload}.sig`;

      localStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ user: authenticatedUser, token: generatedToken })
      );
      setUser(authenticatedUser);
      setToken(generatedToken);
      return {};
    }

    const { data, error } = await (await loadSupabase()).auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error) return { error: tx(error.message) };
    if (data.user) {
      const authUser = userFromSupabaseUser(data.user);
      setUser(authUser);
      setSession(data.session);
      setToken(data.session?.access_token || null);
    }
    return {};
  };

  const signUpWithPassword = async (
    email: string,
    password: string,
    username: string
  ): Promise<{ error?: string; message?: string; needsEmail?: boolean }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password || !username.trim()) {
      return { error: tx("Please fill in all fields.") };
    }

    const validation = validateUsername(username, { email: cleanEmail });
    if (!validation.valid) {
      return { error: tx(validation.error || "Invalid username.") };
    }

    const cleanUser = normalizeUsername(username);

    if (!hasSupabase) {
      const users = getStoredUsers();
      if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        return { error: tx("An account with this email already exists.") };
      }
      if (users.some((u) => u.username.toLowerCase() === cleanUser.toLowerCase())) {
        return { error: tx("This username is already taken.") };
      }

      const inputHash = await hashPassword(password);
      const newUser: LocalUserRecord = {
        id: `user-${generateSafeUUID()}`,
        email: cleanEmail,
        username: cleanUser,
        passwordHash: inputHash,
        createdAt: new Date().toISOString(),
        usernameChanges: [],
      };

      users.push(newUser);
      saveStoredUsers(users);

      const authenticatedUser: AuthUser = {
        id: newUser.id,
        email: newUser.email,
        username: newUser.username,
        name: newUser.username,
        usernameChanges: [],
      };

      const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
      const payload = btoa(
        JSON.stringify({
          sub: newUser.id,
          email: newUser.email,
          user_metadata: { full_name: newUser.username, username: newUser.username },
        })
      );
      const generatedToken = `${header}.${payload}.sig`;

      localStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ user: authenticatedUser, token: generatedToken })
      );
      markNewAccount(newUser.id);
      setUser(authenticatedUser);
      setToken(generatedToken);

      return { message: tx("Account created successfully!") };
    }

    const { data, error } = await (await loadSupabase()).auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          username: cleanUser,
          full_name: cleanUser,
        },
      },
    });

    if (error) return { error: error.message };
    if (data.user) {
      markNewAccount(data.user.id);
    }
    if (!data.session) {
      return { message: tx("We sent an access link to your email."), needsEmail: true };
    }
    return {};
  };

  const requestPasswordReset = async (
    email: string
  ): Promise<{ error?: string; message?: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@")) {
      return { error: tx("Invalid email format.") };
    }

    if (hasSupabase) {
      const { error } = await (await loadSupabase()).auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: window.location.href,
      });
      if (error) return { error: error.message };
      return {
        message: tx("If the account exists, we have sent instructions to reset your password."),
      };
    }

    // Local mode: acknowledge without leaking account existence
    return {
      message: tx("If the account exists, we have sent instructions to reset your password."),
    };
  };

  const endRecovery = () => {
    sessionStorage.removeItem(RECOVERY_KEY);
    setIsRecovering(false);
  };

  const setNewPassword = async (password: string): Promise<{ error?: string }> => {
    try {
      const { error } = await (await loadSupabase()).auth.updateUser({ password });
      return error ? { error: tx(error.message) } : {};
    } catch {
      return { error: tx("The password could not be saved. Please try again.") };
    }
  };

  const updateUsername = async (newUsername: string): Promise<{ error?: string }> => {
    if (!user) return { error: "Not logged in" };

    const validation = validateUsername(newUsername, { email: user.email });
    if (!validation.valid) {
      return { error: tx(validation.error || "Username must be at least 3 characters.") };
    }
    const cleanUser = normalizeUsername(newUsername);

    if (user.username.toLowerCase() === cleanUser.toLowerCase()) {
      return {};
    }

    // Check rate limit: max 2 changes per 30 days
    const now = Date.now();
    const cutoff = now - THIRTY_DAYS_MS;
    const pastChanges = (user.usernameChanges || []).filter((ts) => ts > cutoff);

    if (pastChanges.length >= 2) {
      return { error: tx("Rate limit exceeded: maximum 2 username changes per month.") };
    }

    if (!hasSupabase) {
      const users = getStoredUsers();
      if (
        users.some(
          (u) => u.id !== user.id && u.username.toLowerCase() === cleanUser.toLowerCase()
        )
      ) {
        return { error: tx("Username is already taken.") };
      }

      const updatedHistory = [...pastChanges, now];
      const updatedUsers = users.map((u) =>
        u.id === user.id
          ? { ...u, username: cleanUser, usernameChanges: updatedHistory }
          : u
      );
      saveStoredUsers(updatedUsers);

      const updatedUser: AuthUser = {
        ...user,
        username: cleanUser,
        name: cleanUser,
        usernameChanges: updatedHistory,
      };

      const currentToken = token || "authenticated_token";
      localStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ user: updatedUser, token: currentToken })
      );
      setUser(updatedUser);
      return {};
    }

    const { error } = await (await loadSupabase()).auth.updateUser({
      data: {
        username: cleanUser,
        full_name: cleanUser,
      },
    });

    if (error) return { error: error.message };

    setUser((prev) =>
      prev
        ? {
            ...prev,
            username: cleanUser,
            name: cleanUser,
            usernameChanges: [...pastChanges, now],
          }
        : null
    );
    return {};
  };

  const signOut = async (): Promise<void> => {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    localStorage.removeItem("vegan_tools_public_user");
    localStorage.removeItem("vegan_tools_public_username");
    localStorage.removeItem("vegan_tools_demo_user");
    endRecovery();
    setUser(null);
    setSession(null);
    setToken(null);
    if (hasSupabase) {
      await loadSupabase().then((supabase) => supabase.auth.signOut()).catch(() => {});
    }
  };

  // Compatibility helpers & Local Dev Login
  const loginWithUsername = (chosenUsername: string) => {
    let clean = normalizeUsername(chosenUsername) || "tester_local";
    if (clean.toLowerCase() === "nils") {
      clean = "tester_local";
    }
    const lower = clean.toLowerCase();
    const userId =
      lower === "tester_local"
        ? "00000000-0000-4000-8000-000000000001"
        : lower === "comunitat_veg" || lower === "comunitat"
        ? "00000000-0000-4000-8000-000000000002"
        : `user-dev-${generateSafeUUID()}`;
    const newUser: AuthUser = {
      id: userId,
      username: clean,
      name: clean,
      email: `${clean}@localhost.local`,
      usernameChanges: [],
    };
    const toBase64Url = (str: string) =>
      btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const header = toBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const payload = toBase64Url(
      JSON.stringify({
        sub: userId,
        email: newUser.email,
        user_metadata: { full_name: clean, username: clean },
      })
    );
    const devToken = `${header}.${payload}.sig`;
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ user: newUser, token: devToken })
    );
    setUser(newUser);
    setToken(devToken);
    setLoading(false);
  };

  const loginAsDemoUser = (name = "usuari_comunitat") => {
    loginWithUsername(name);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        token,
        loading,
        signInWithGoogle,
        signInWithApple,
        signInWithMagicLink,
        signInWithPassword,
        signUpWithPassword,
        isRecovering,
        endRecovery,
        setNewPassword,
        requestPasswordReset,
        signOut,
        updateUsername,
        loginWithUsername,
        loginAsDemoUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

const defaultAuthValue: AuthContextValue = {
  user: null,
  session: null,
  token: null,
  loading: false,
  signInWithGoogle: async () => ({}),
  signInWithApple: async () => ({}),
  signInWithMagicLink: async () => ({}),
  signInWithPassword: async () => ({}),
  signUpWithPassword: async () => ({}),
  requestPasswordReset: async () => ({}),
  signOut: async () => {},
  updateUsername: async () => ({}),
  loginWithUsername: () => {},
  loginAsDemoUser: () => {},
};

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  return context || defaultAuthValue;
}
