"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest, ApiError, getApiToken, setApiToken } from "@/lib/api";
import { createPersistentStore, useStore } from "@/lib/persistent-store";
import { useToast } from "@/context/ToastContext";
import type { SessionUser, UserRole } from "@/types";

export const DEMO_ACCOUNTS: Record<Exclude<UserRole, "artisan">, SessionUser> = {
  customer: { id: "usr-1", name: "Tenzin Norbu", email: "tenzin@example.bt", phone: "17 12 34 56", role: "customer" },
  admin: { id: "usr-7", name: "Admin Team", email: "admin@heritageloom.bt", role: "admin" },
};

const sessionStore = createPersistentStore<SessionUser | null>("hl.session", null);

interface AuthContextValue {
  user: SessionUser | null;
  ready: boolean;
  loginAs: (role: Exclude<UserRole, "artisan">) => Promise<SessionUser>;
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
  const { toast } = useToast();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    sessionStore.get();
    let active = true;
    let requestId = 0;

    const restoreSession = async () => {
      const currentRequestId = ++requestId;
      const token = getApiToken();
      setReady(false);

      if (!token) {
        sessionStore.set(null);
        if (active && currentRequestId === requestId) setReady(true);
        return;
      }

      try {
        const { user: currentUser } = await apiRequest<{ user: SessionUser }>("/api/auth/me");
        if (active && currentRequestId === requestId && getApiToken() === token) {
          sessionStore.set(currentUser);
        }
      } catch (error: unknown) {
        if (!active || currentRequestId !== requestId || getApiToken() !== token) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          setApiToken(null);
          sessionStore.set(null);
          return;
        }
        toast({
          title: "Unable to restore login session",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      } finally {
        if (active && currentRequestId === requestId) setReady(true);
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key === "hl.api.token") void restoreSession();
    };

    void restoreSession();
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      window.removeEventListener("storage", onStorage);
    };
  }, [toast]);

  const loginAs = useCallback(async (role: Exclude<UserRole, "artisan">) => {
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
    const { user, token } = await apiRequest<{ user: SessionUser; token?: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
    });
    if (token) {
      setApiToken(token);
      sessionStore.set(user);
    }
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
