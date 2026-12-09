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
    locale: string
  ) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  verifyEmail: (code: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  updateLocale: (locale: string) => Promise<void>;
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

  const register = useCallback(
    async (name: string, email: string, password: string, locale: string) => {
      const res = await apiFetch<AuthResponse>(
        "/auth/register",
        {
          method: "POST",
          body: JSON.stringify({ name, email, password, locale }),
        },
        false
      );
      setTokens(res.access_token, res.refresh_token);
      setUser(res.user);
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

  const updateLocale = useCallback(async (locale: string) => {
    setUser(
      await apiFetch<User>("/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ locale }),
      })
    );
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
        updateLocale,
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