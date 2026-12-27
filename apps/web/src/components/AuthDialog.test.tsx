// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { AuthDialog } from "./AuthDialog";
import { AuthProvider } from "../auth";
import { setLanguage } from "../i18n";
import * as authModule from "../auth";

describe("AuthDialog Component", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    setLanguage("ca");
  });

  afterEach(() => {
    cleanup();
  });

  it("starts with the sign-in form, and changes to creating an account and to recovering the password", () => {
    render(
      <AuthProvider>
        <AuthDialog isOpen={true} onClose={vi.fn()} />
      </AuthProvider>
    );

    expect(screen.getByRole("dialog", { name: "Hola de nou" })).toBeDefined();
    expect(screen.getByLabelText("Correu electrònic")).toBeDefined();
    expect(screen.getByLabelText("Contrasenya")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Crea'n un" }));
    expect(screen.getByRole("dialog", { name: "Crea un compte" })).toBeDefined();
    expect(screen.getByLabelText("Nom d'usuari")).toBeDefined();
    // The link that was pressed is gone, and the focus is still in the dialog.
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Inicia sessió" }));
    fireEvent.click(screen.getByRole("button", { name: "Has oblidat la contrasenya?" }));
    expect(screen.queryByLabelText("Contrasenya")).toBeNull();
    expect(screen.getByRole("button", { name: "Envia l'enllaç" })).toBeDefined();
  });

  it("says the minimum age wherever an account can be created", () => {
    render(<AuthProvider><AuthDialog isOpen onClose={vi.fn()} /></AuthProvider>);
    // Google creates the account from here too.
    expect(screen.getByText(/has de tenir 16 anys/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Crea'n un" }));
    expect(screen.getByText(/has de tenir 16 anys/)).toBeDefined();
    expect(screen.getByRole("link", { name: "Condicions" }).getAttribute("href")).toBe("/terms");
  });

  it("shows the password only when asked", () => {
    render(<AuthProvider><AuthDialog isOpen onClose={vi.fn()} /></AuthProvider>);
    const password = screen.getByLabelText<HTMLInputElement>("Contrasenya");
    expect(password.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "Mostra el que escrius" }));
    expect(password.type).toBe("text");
  });

  it("forgets what was written when it closes", () => {
    const { rerender } = render(<AuthProvider><AuthDialog isOpen onClose={vi.fn()} /></AuthProvider>);
    fireEvent.change(screen.getByLabelText("Contrasenya"), { target: { value: "secret-1" } });
    rerender(<AuthProvider><AuthDialog isOpen={false} onClose={vi.fn()} /></AuthProvider>);
    rerender(<AuthProvider><AuthDialog isOpen onClose={vi.fn()} /></AuthProvider>);
    expect(screen.getByLabelText<HTMLInputElement>("Contrasenya").value).toBe("");
  });

  it("stays open to say that there is a link in the email, because there is no session yet", async () => {
    const onClose = vi.fn();
    const onSuccess = vi.fn();
    vi.spyOn(authModule, "useAuth").mockReturnValue({
      signUpWithPassword: vi.fn().mockResolvedValue({ message: "Mira el correu", needsEmail: true }),
    } as unknown as authModule.AuthContextValue);
    render(<AuthDialog isOpen onClose={onClose} onSuccess={onSuccess} />);
    fireEvent.click(screen.getByRole("button", { name: "Crea'n un" }));
    fireEvent.change(screen.getByLabelText("Nom d'usuari"), { target: { value: "carla" } });
    fireEvent.change(screen.getByLabelText("Correu electrònic"), { target: { value: "carla@example.com" } });
    fireEvent.change(screen.getByLabelText("Contrasenya"), { target: { value: "secret-1" } });
    vi.useFakeTimers();
    fireEvent.submit(document.querySelector("form")!);
    await act(() => vi.advanceTimersByTimeAsync(3000));
    vi.useRealTimers();
    expect(screen.getByText("Mira el correu")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Crea el compte" })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("shows error when Google login is attempted without Supabase", async () => {
    vi.spyOn(authModule, "useAuth").mockReturnValue({
      user: null,
      session: null,
      token: null,
      loading: false,
      signInWithGoogle: vi.fn().mockResolvedValue({
        error: "Social login is unavailable without Supabase credentials.",
      }),
      signInWithApple: vi.fn().mockResolvedValue({}),
      signInWithMagicLink: vi.fn().mockResolvedValue({}),
      signInWithPassword: vi.fn().mockResolvedValue({}),
      signUpWithPassword: vi.fn().mockResolvedValue({}),
      signOut: vi.fn().mockResolvedValue(undefined),
      loginWithUsername: vi.fn(),
      updateUsername: vi.fn().mockResolvedValue({}),
      loginAsDemoUser: vi.fn(),
    });

    render(
      <AuthProvider>
        <AuthDialog isOpen={true} onClose={vi.fn()} />
      </AuthProvider>
    );

    const googleBtn = screen.getByRole("button", { name: /Continua amb Google|Continue with Google/i });
    fireEvent.click(googleBtn);

    await waitFor(() => {
      expect(
        screen.getByText(/L'inici de sessió social no està disponible|Social login is unavailable/i)
      ).toBeDefined();
    });
  });

  it("displays validation error when submitting incomplete login form", async () => {
    render(
      <AuthProvider>
        <AuthDialog isOpen={true} onClose={vi.fn()} />
      </AuthProvider>
    );

    // Submit without typing password
    const emailInput = screen.getByLabelText(/Correu electrònic|Email/i);
    fireEvent.change(emailInput, { target: { value: "test@exemple.cat" } });

    const form = document.querySelector("form")!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(
        screen.getByText(/Correu electrònic o contrasenya incorrectes|Invalid email or password/i)
      ).toBeDefined();
    });
  });
});
