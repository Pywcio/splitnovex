"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import {
  apiFetch,
  AuthResponse,
  clearTokens,
  getTokens,
  SESSION_EXPIRED_EVENT,
  setTokens,
  User,
} from "@/lib/api";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (
    name: string,
    email: string,
    password: string,
    locale: string,
    acceptTerms: boolean
  ) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  verifyEmail: (code: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  /** Kod z maila po rejestracji (bez logowania) — po sukcesie użytkownik jest zalogowany */
  verifyEmailCode: (email: string, code: string) => Promise<void>;
  resendVerificationCode: (email: string) => Promise<void>;
  updateLocale: (locale: string) => Promise<void>;
  updateName: (name: string) => Promise<void>;
  /** Podmiana danych zalogowanego użytkownika (np. po zmianie e-maila w Ustawieniach) */
  replaceUser: (user: User) => void;
  /** Nowe tokeny + użytkownik (np. po zmianie hasła, która wylogowuje inne urządzenia) */
  applyAuthResponse: (res: AuthResponse) => void;
  /** credential = ID token (gotowy przycisk Google), code = kod autoryzacyjny (własny przycisk) */
  /** acceptTerms = zaznaczony checkbox Regulaminu na ekranie rejestracji */
  loginWithGoogle: (
    proof: { credential: string } | { code: string },
    locale: string,
    acceptTerms?: boolean
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { access } = getTokens();
    if (!access) {
      setLoading(false);
      return;
    }

    apiFetch<User>("/auth/me")
      .then((u) => setUser(u))
      .catch(() => {
        clearTokens();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  // Admin zablokował konto albo wymusił zmianę hasła — wylogowujemy od razu,
  // AppShell przekieruje na /login, gdzie użytkownik zobaczy powód.
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<AuthResponse>(
      "/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ email, password }),
      },
      false
    );
    setTokens(res.access_token, res.refresh_token);
    setUser(res.user);
  }, []);

  const loginWithGoogle = useCallback(
    async (proof: { credential: string } | { code: string }, locale: string, acceptTerms = false) => {
    const res = await apiFetch<AuthResponse>(
      "code" in proof ? "/auth/google/code" : "/auth/google",
      { method: "POST", body: JSON.stringify({ ...proof, locale, accept_terms: acceptTerms }) },
      false
    );
    setTokens(res.access_token, res.refresh_token);
    setUser(res.user);
    },
    []
  );

  const register = useCallback(
    async (name: string, email: string, password: string, locale: string, acceptTerms: boolean) => {
      // Odpowiedź jest zawsze ta sama („sprawdź skrzynkę”) — nie zdradza, czy adres jest zajęty.
      // Logowanie następuje dopiero po wpisaniu kodu z maila (verifyEmailCode).
      await apiFetch<{ status: string }>(
        "/auth/register",
        {
          method: "POST",
          body: JSON.stringify({ name, email, password, locale, accept_terms: acceptTerms }),
        },
        false
      );
    },
    []
  );

  const refreshUser = useCallback(async () => {
    setUser(await apiFetch<User>("/auth/me"));
  }, []);

  const verifyEmail = useCallback(async (code: string) => {
    const updated = await apiFetch<User>("/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ code }),
    });
    setUser(updated);
  }, []);

  const resendVerification = useCallback(async () => {
    await apiFetch<{ status: string }>("/auth/resend-verification", {
      method: "POST",
    });
  }, []);

  const verifyEmailCode = useCallback(async (email: string, code: string) => {
    const res = await apiFetch<AuthResponse>(
      "/auth/verify-email-code",
      { method: "POST", body: JSON.stringify({ email, code }) },
      false
    );
    setTokens(res.access_token, res.refresh_token);
    setUser(res.user);
  }, []);

  const resendVerificationCode = useCallback(async (email: string) => {
    await apiFetch<{ status: string }>(
      "/auth/resend-verification-code",
      { method: "POST", body: JSON.stringify({ email }) },
      false
    );
  }, []);

  const updateLocale = useCallback(async (locale: string) => {
    setUser(
      await apiFetch<User>("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ locale }),
      })
    );
  }, []);

  const updateName = useCallback(async (name: string) => {
    setUser(
      await apiFetch<User>("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ name }),
      })
    );
  }, []);

  const replaceUser = useCallback((u: User) => setUser(u), []);

  const applyAuthResponse = useCallback((res: AuthResponse) => {
    setTokens(res.access_token, res.refresh_token);
    setUser(res.user);
  }, []);

  const logout = useCallback(() => {
    clearTokens();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{
        user,
        loading,
        login,
        register,
        logout,
        refreshUser,
        verifyEmail,
        resendVerification,
        verifyEmailCode,
        resendVerificationCode,
        updateLocale,
        loginWithGoogle,
        updateName,
        replaceUser,
        applyAuthResponse,
      }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}