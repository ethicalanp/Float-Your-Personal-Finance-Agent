import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import * as SecureStore from "expo-secure-store";
import { DARK_PALETTE, LIGHT_PALETTE, type FloatPalette, type ThemeMode } from "@float/ui-tokens";
import type { AuthCapabilitiesResponse } from "@float/api-client";
import {
  clearTokens,
  fetchClientConfig,
  getAccessToken,
  getAppVersion,
  getMobileApiClient,
  getRefreshToken,
  isVersionBelow,
  setSessionExpiredHandler,
  setUpdateRequiredHandler,
  type UpdateRequiredInfo,
} from "@/lib/api";
import { getTranslation, type Language } from "@/lib/i18n";
import { applyScreenCaptureProtection } from "@/lib/security";
import { clearLastGoodCache } from "@/lib/cache";
import { setHapticsEnabled as setNativeHapticsEnabled } from "@/lib/haptics";
import { useAppActive, useReduceMotion } from "@/lib/motion";

const ONBOARDING_KEY = "float_onboarding_done";
const THEME_KEY = "float_theme_mode";
const LANG_KEY = "float_lang";
const PRIVACY_KEY = "float_hide_amounts";
const CAPTURE_KEY = "float_screen_capture_block";
const HAPTICS_KEY = "float_haptics_enabled";

interface AppContextValue {
  ready: boolean;
  isAuthenticated: boolean;
  sessionExpired: boolean;
  updateRequired: UpdateRequiredInfo | null;
  onboardingDone: boolean;
  isOffline: boolean;
  themeMode: ThemeMode;
  palette: FloatPalette;
  language: Language;
  t: ReturnType<typeof getTranslation>;
  hideAmounts: boolean;
  screenCaptureProtected: boolean;
  hapticsEnabled: boolean;
  reduceMotion: boolean;
  isAppActive: boolean;
  capabilities: AuthCapabilitiesResponse;
  chatDraft: string;
  setChatDraft: (draft: string) => void;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setLanguage: (lang: Language) => Promise<void>;
  toggleHideAmounts: () => Promise<void>;
  setScreenCaptureProtected: (enabled: boolean) => Promise<void>;
  setHapticsEnabled: (enabled: boolean) => Promise<void>;
  completeOnboarding: () => Promise<void>;
  markAuthenticated: () => void;
  logout: () => Promise<void>;
  clearSessionExpired: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [ready, setReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [updateRequired, setUpdateRequired] = useState<UpdateRequiredInfo | null>(null);
  const [onboardingDone, setOnboardingDone] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [themeMode, setThemeModeState] = useState<ThemeMode>("system");
  const [language, setLanguageState] = useState<Language>("en");
  const [hideAmounts, setHideAmounts] = useState(false);
  const [screenCaptureProtected, setScreenCaptureState] = useState(false);
  const [hapticsEnabled, setHapticsState] = useState(true);
  const reduceMotion = useReduceMotion();
  const isAppActive = useAppActive();
  const [chatDraft, setChatDraft] = useState("");
  const [capabilities, setCapabilities] = useState<AuthCapabilitiesResponse>({
    email: true,
    google: false,
    phone: false,
  });

  useEffect(() => {
    setSessionExpiredHandler(() => {
      setIsAuthenticated(false);
      setSessionExpired(true);
    });
    setUpdateRequiredHandler((info) => {
      setUpdateRequired(info);
    });

    const unsubNet = NetInfo.addEventListener((state) => {
      setIsOffline(state.isConnected === false);
    });

    (async () => {
      try {
        const [token, onboard, savedTheme, savedLang, savedHide, savedCapture, savedHaptics] = await Promise.all([
          getAccessToken(),
          SecureStore.getItemAsync(ONBOARDING_KEY),
          SecureStore.getItemAsync(THEME_KEY),
          SecureStore.getItemAsync(LANG_KEY),
          SecureStore.getItemAsync(PRIVACY_KEY),
          SecureStore.getItemAsync(CAPTURE_KEY),
          SecureStore.getItemAsync(HAPTICS_KEY),
        ]);
        setIsAuthenticated(Boolean(token));
        setOnboardingDone(onboard === "true");
        if (savedTheme === "light" || savedTheme === "dark" || savedTheme === "system") {
          setThemeModeState(savedTheme);
        }
        if (savedLang === "en" || savedLang === "ml" || savedLang === "manglish") {
          setLanguageState(savedLang);
        }
        setHideAmounts(savedHide === "true");
        const captureEnabled = savedCapture === "true";
        setScreenCaptureState(captureEnabled);
        if (captureEnabled) await applyScreenCaptureProtection(true);
        const hapticsOn = savedHaptics !== "false";
        setHapticsState(hapticsOn);
        setNativeHapticsEnabled(hapticsOn);

        const [caps, clientCfg] = await Promise.all([
          getMobileApiClient().auth.getCapabilities().catch(() => null),
          fetchClientConfig(),
        ]);
        if (caps) setCapabilities(caps);
        if (clientCfg && isVersionBelow(getAppVersion(), clientCfg.min_supported_version)) {
          setUpdateRequired({
            updateUrl: clientCfg.update_url,
            minSupportedVersion: clientCfg.min_supported_version,
            latestVersion: clientCfg.latest_version,
          });
        }
      } finally {
        setReady(true);
      }
    })();

    return () => unsubNet();
  }, []);

  const palette = useMemo(() => {
    const resolved = themeMode === "system" ? (systemScheme === "dark" ? "dark" : "light") : themeMode;
    return resolved === "dark" ? DARK_PALETTE : LIGHT_PALETTE;
  }, [themeMode, systemScheme]);

  const setThemeMode = useCallback(async (mode: ThemeMode) => {
    setThemeModeState(mode);
    await SecureStore.setItemAsync(THEME_KEY, mode);
  }, []);

  const setLanguage = useCallback(async (lang: Language) => {
    setLanguageState(lang);
    await SecureStore.setItemAsync(LANG_KEY, lang);
  }, []);

  const toggleHideAmounts = useCallback(async () => {
    setHideAmounts((prev) => {
      const next = !prev;
      SecureStore.setItemAsync(PRIVACY_KEY, String(next)).catch(() => {});
      return next;
    });
  }, []);

  const setScreenCaptureProtected = useCallback(async (enabled: boolean) => {
    setScreenCaptureState(enabled);
    await SecureStore.setItemAsync(CAPTURE_KEY, String(enabled));
    await applyScreenCaptureProtection(enabled);
  }, []);

  const setHapticsEnabled = useCallback(async (enabled: boolean) => {
    setHapticsState(enabled);
    setNativeHapticsEnabled(enabled);
    await SecureStore.setItemAsync(HAPTICS_KEY, String(enabled));
  }, []);

  const completeOnboarding = useCallback(async () => {
    setOnboardingDone(true);
    await SecureStore.setItemAsync(ONBOARDING_KEY, "true");
  }, []);

  const markAuthenticated = useCallback(() => {
    void clearLastGoodCache();
    setIsAuthenticated(true);
    setSessionExpired(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      const rt = await getRefreshToken();
      await getMobileApiClient().auth.logout(rt ? { refresh_token: rt } : undefined);
    } catch {
      // Best-effort server revocation
    } finally {
      await Promise.all([clearTokens(), clearLastGoodCache()]);
      setIsAuthenticated(false);
    }
  }, []);

  const clearSessionExpired = useCallback(() => setSessionExpired(false), []);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      isAuthenticated,
      sessionExpired,
      updateRequired,
      onboardingDone,
      isOffline,
      themeMode,
      palette,
      language,
      t: getTranslation(language),
      hideAmounts,
      screenCaptureProtected,
      hapticsEnabled,
      reduceMotion,
      isAppActive,
      capabilities,
      chatDraft,
      setChatDraft,
      setThemeMode,
      setLanguage,
      toggleHideAmounts,
      setScreenCaptureProtected,
      setHapticsEnabled,
      completeOnboarding,
      markAuthenticated,
      logout,
      clearSessionExpired,
    }),
    [
      ready,
      isAuthenticated,
      sessionExpired,
      updateRequired,
      onboardingDone,
      isOffline,
      themeMode,
      palette,
      language,
      hideAmounts,
      screenCaptureProtected,
      hapticsEnabled,
      reduceMotion,
      isAppActive,
      capabilities,
      chatDraft,
      setThemeMode,
      setLanguage,
      toggleHideAmounts,
      setScreenCaptureProtected,
      setHapticsEnabled,
      completeOnboarding,
      markAuthenticated,
      logout,
      clearSessionExpired,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
