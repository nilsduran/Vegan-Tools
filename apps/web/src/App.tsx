/**
 * @file App.tsx
 * @description Root application shell and routing architecture.
 * Configures lazy-loaded page routes, suspense boundaries, navigation bar, header language switcher,
 * and authentication context.
 */

import { lazy, Suspense, useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { CookingPot, Home, Leaf, MapPin, ScanBarcode, Settings, User } from "lucide-react";
import { NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { t, tx, useLanguage } from "./i18n";
import { AuthProvider, useAuth } from "./auth";
import { useTheme } from "./theme";
import { OnboardingModal } from "./components/OnboardingModal";
import { LanguageSwitcher } from "./components/LanguageSwitcher";
import { RECIPES_ENABLED } from "./features";
import { Announcer } from "./utils/announce";

/** An address that matches no page used to show an empty screen. */
function NotFoundPage() {
  return (
    <div className="page" style={{ textAlign: "center", padding: "4rem 1.5rem" }}>
      <h1 style={{ marginBottom: "0.5rem", fontSize: "1.6rem" }}>{tx("Page not found")}</h1>
      <p style={{ color: "var(--muted)", marginBottom: "1.5rem" }}>
        {tx("This address does not exist, or it has moved.")}
      </p>
      <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap" }}>
        <NavLink to="/" className="primary-button">{tx("Back to Home")}</NavLink>
        <NavLink to="/map" className="secondary-button">{tx("Find restaurants")}</NavLink>
      </div>
    </div>
  );
}

const HomePage = lazy(() => import("./pages/HomePage").then((m) => ({ default: m.HomePage })));
const MenuReaderPage = lazy(() => import("./pages/MenuReaderPage").then((m) => ({ default: m.MenuReaderPage })));
const ProductScannerPage = lazy(() => import("./pages/ProductScannerPage").then((m) => ({ default: m.ProductScannerPage })));
const PublicMenuPage = lazy(() => import("./pages/PublicMenuPage").then((m) => ({ default: m.PublicMenuPage })));
const RecipeVeganizerPage = lazy(() => import("./pages/RecipeVeganizerPage").then((m) => ({ default: m.RecipeVeganizerPage })));
const ProfilePage = lazy(() => import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage })));
const RestaurantDetailPage = lazy(() => import("./pages/RestaurantDetailPage").then((m) => ({ default: m.RestaurantDetailPage })));
const RestaurantMenuPage = lazy(() => import("./pages/RestaurantMenuPage").then((m) => ({ default: m.RestaurantMenuPage })));
const ValuesPage = lazy(() => import("./pages/ValuesPage").then((m) => ({ default: m.ValuesPage })));
const ResourcesPage = lazy(() => import("./pages/ResourcesPage").then((m) => ({ default: m.ResourcesPage })));
const RecipeDetailPage = lazy(() => import("./pages/RecipeDetailPage").then((m) => ({ default: m.RecipeDetailPage })));
const AboutPage = lazy(() => import("./pages/AboutPage").then((m) => ({ default: m.AboutPage })));
const PrivacyPage = lazy(() => import("./pages/PrivacyPage").then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => import("./pages/TermsPage").then((m) => ({ default: m.TermsPage })));
const ScannedMenuPage = lazy(() => import("./pages/ScannedMenuPage").then((m) => ({ default: m.ScannedMenuPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));

function PageLoader() {
  return (
    <div className="page-loading-skeleton" role="status" aria-live="polite">
      <div className="page-loading-spinner" />
      <span className="sr-only">{tx("Loading…")}</span>
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);

  return null;
}

function OnboardingGate() {
  const { user } = useAuth();
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    if (!user) {
      setShowModal(false);
      return;
    }
    const isDone = localStorage.getItem(`vegan_tools_onboarding_done_${user.id}`);
    const isNew = localStorage.getItem(`vegan_tools_new_signup_${user.id}`);
    if (isNew && !isDone) {
      setShowModal(true);
    } else {
      setShowModal(false);
    }
  }, [user]);

  if (!user || !showModal) return null;

  const handleDismiss = () => {
    localStorage.setItem(`vegan_tools_onboarding_done_${user.id}`, "true");
    localStorage.removeItem(`vegan_tools_new_signup_${user.id}`);
    setShowModal(false);
  };

  return (
    <OnboardingModal
      user={user}
      isOpen={showModal}
      onClose={handleDismiss}
      onComplete={handleDismiss}
    />
  );
}

/** Pages that belong to a section of the navigation without sharing its path. */
function navSectionFor(pathname: string): string | undefined {
  if (pathname.startsWith("/product/")) return "/scanner";
  if (pathname.startsWith("/restaurant/") || pathname.startsWith("/menu/")) return "/map";
  if (pathname === "/settings" || pathname === "/configuracio") return "/profile";
  return undefined;
}

export function App() {
  const native = Capacitor.isNativePlatform();
  const { pathname } = useLocation();
  const section = navSectionFor(pathname);
  const navClass = (to: string) => ({ isActive }: { isActive: boolean }) =>
    isActive || section === to ? "active" : "";
  const links = [
    { to: "/", label: t("home"), icon: Home },
    { to: "/scanner", label: t("scanner"), icon: ScanBarcode },
    { to: "/map", label: t("map"), icon: MapPin },
    ...(RECIPES_ENABLED ? [{ to: "/recipes", label: t("recipes"), icon: CookingPot }] : []),
    { to: "/profile", label: tx("Profile"), icon: User },
  ];
  return (
    <AuthProvider>
      <ScrollToTop />
      <OnboardingGate />
      <Announcer />
      <div className={`app-shell${native ? " native-app" : ""}`}>
        <header className="site-header">
          <NavLink to="/" className="brand">
            <span className="brand-mark"><Leaf aria-hidden="true" /></span>
            <span>{t("brand")}</span>
          </NavLink>
          {!native && (
            <nav className="desktop-nav" aria-label={tx("Primary navigation")}>
              <NavLink to="/scanner" className={navClass("/scanner")}>{t("scanner")}</NavLink>
              <NavLink to="/map" className={navClass("/map")}>{t("map")}</NavLink>
              {RECIPES_ENABLED && <NavLink to="/recipes">{t("recipes")}</NavLink>}
              <NavLink to="/resources">{tx("Resources")}</NavLink>
              <NavLink to="/profile" className={navClass("/profile")}>{tx("Profile")}</NavLink>
            </nav>
          )}
          <LanguageSwitcher />
        </header>

        <main>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/map" element={<MenuReaderPage />} />
              <Route path="/menus" element={<MenuReaderPage />} />
              <Route path="/scanner" element={<ProductScannerPage />} />
              <Route path="/product/:gtin" element={<ProductScannerPage />} />
              <Route path="/scan/menu" element={<ScannedMenuPage />} />
              <Route path="/recipes" element={RECIPES_ENABLED ? <RecipeVeganizerPage /> : <Navigate to="/" replace />} />
              <Route path="/recipes/:slug" element={RECIPES_ENABLED ? <RecipeDetailPage /> : <Navigate to="/" replace />} />
              <Route path="/receptes/:slug" element={RECIPES_ENABLED ? <RecipeDetailPage /> : <Navigate to="/" replace />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/configuracio" element={<SettingsPage />} />
              <Route path="/restaurant/:id" element={<RestaurantDetailPage />} />
              <Route path="/restaurant/:id/menu" element={<RestaurantMenuPage />} />
              <Route path="/menu/:id" element={<RestaurantMenuPage />} />
              <Route path="/resources" element={<ResourcesPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/sobre" element={<AboutPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/privacitat" element={<PrivacyPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/condicions" element={<TermsPage />} />
              <Route path="/m/:slug" element={<PublicMenuPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </main>

        {/* Mobile Bottom Navigation (icon and label) */}
        <nav className="mobile-bottom-nav" aria-label={tx("App navigation")}>
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={navClass(to)}
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <footer className="site-footer">
          <div className="site-footer-content">
            <div className="site-footer-links">
              <NavLink to="/resources" className="site-footer-link">
                {tx("Resources")}
              </NavLink>
              <span className="site-footer-dot" aria-hidden="true">•</span>
              <NavLink to="/about" className="site-footer-link">
                {tx("About")}
              </NavLink>
              <span className="site-footer-dot" aria-hidden="true">•</span>
              <NavLink to="/privacy" className="site-footer-link">
                {tx("Privacy")}
              </NavLink>
              <span className="site-footer-dot" aria-hidden="true">•</span>
              <NavLink to="/terms" className="site-footer-link">
                {tx("Terms")}
              </NavLink>
            </div>
            <a href="https://nilsduran.github.io" target="_blank" rel="noreferrer" className="site-footer-copy">
              © 2026 Nils Duran
            </a>
          </div>
        </footer>
      </div>
    </AuthProvider>
  );
}
