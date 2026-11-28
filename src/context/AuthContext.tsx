"use client";

import { createContext, useCallback, useContext, useMemo } from "react";
import { apiRequest, setApiToken } from "@/lib/api";
import { createPersistentStore, useIsClient, useStore } from "@/lib/persistent-store";
import type { SessionUser, UserRole } from "@/types";

export const DEMO_ACCOUNTS: Record<UserRole, SessionUser> = {
  customer: { id: "usr-1", name: "Tenzin Norbu", email: "tenzin@example.bt", phone: "17 12 34 56", role: "customer" },
  artisan: { id: "usr-3", name: "Pema Choden", email: "pema@example.bt", phone: "17 55 66 77", role: "artisan", artisanId: "art-001" },
  admin: { id: "usr-7", name: "Admin Team", email: "admin@heritageloom.bt", role: "admin" },
};

const sessionStore = createPersistentStore<SessionUser | null>("hl.session", null);

interface AuthContextValue {
  user: SessionUser | null;
  ready: boolean;
  loginAs: (role: UserRole) => Promise<SessionUser>;
  loginWithEmail: (email: string, password: string) => Promise<SessionUser>;
  register: (input: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    role?: Exclude<UserRole, "admin">;
    artisanApplication?: { region: string; craft: string; about: string };
  }) => Promise<SessionUser>;
  updateProfile: (patch: Partial<Pick<SessionUser, "name" | "email" | "phone">>) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const user = useStore(sessionStore);
  const ready = useIsClient();

  const loginAs = useCallback(async (role: UserRole) => {
    const { user, token } = await apiRequest<{ user: SessionUser; token: string }>("/api/auth/login-role", {
      method: "POST",
      body: JSON.stringify({ role }),
    });
    setApiToken(token);
    sessionStore.set(user);
    return user;
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    setApiToken(null);
    sessionStore.set(null);
    const { user: u, token } = await apiRequest<{ user: SessionUser; token: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setApiToken(token);
    sessionStore.set(u);
    return u;
  }, []);

  const register = useCallback<AuthContextValue["register"]>(async (input) => {
    setApiToken(null);
    sessionStore.set(null);
    const { user, token } = await apiRequest<{ user: SessionUser; token: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
    });
    setApiToken(token);
    sessionStore.set(user);
    return user;
  }, []);

  const updateProfile = useCallback<AuthContextValue["updateProfile"]>(async (patch) => {
    const { user } = await apiRequest<{ user: SessionUser }>("/api/auth/me", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    sessionStore.set(user);
  }, []);

  const logout = useCallback(() => {
    setApiToken(null);
    sessionStore.set(null);
  }, []);

  const value = useMemo(
    () => ({ user, ready, loginAs, loginWithEmail, register, updateProfile, logout }),
    [user, ready, loginAs, loginWithEmail, register, updateProfile, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

export function dashboardPathFor(role: UserRole) {
  return role === "admin" ? "/admin" : role === "artisan" ? "/seller" : "/account";
}
