"use client";

import { createContext, useCallback, useContext, useMemo, useEffect } from "react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { createPersistentStore, useStore } from "@/lib/persistent-store";
import { useToast } from "@/context/ToastContext";

const wishlistStore = createPersistentStore<string[]>("hl.wishlist", []);

interface WishlistContextValue {
  ids: string[];
  has: (productId: string) => boolean;
  toggle: (productId: string) => boolean; // returns new state
  remove: (productId: string) => void;
}

const WishlistContext = createContext<WishlistContextValue | null>(null);

export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const ids = useStore(wishlistStore);
  const { user } = useAuth();
  const { toast } = useToast();
  useEffect(() => {
    if (!user) return;
    void apiRequest<{ ids: string[] }>("/api/wishlist")
      .then(({ ids }) => wishlistStore.set(ids))
      .catch((error: unknown) => {
        wishlistStore.set([]);
        toast({
          title: "Unable to load your wishlist",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      });
  }, [user?.id, toast]);

  const has = useCallback((id: string) => ids.includes(id), [ids]);

  const toggle = useCallback((id: string) => {
    const willAdd = !wishlistStore.get().includes(id);
    wishlistStore.set((prev) => {
      const next = willAdd ? [...prev, id] : prev.filter((x) => x !== id);
      if (user) void apiRequest("/api/wishlist", { method: "PUT", body: JSON.stringify({ ids: next }) }).catch((error: unknown) => toast({
        title: "Unable to save your wishlist",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      }));
      return next;
    });
    return willAdd;
  }, [user, toast]);

  const remove = useCallback((id: string) => {
    wishlistStore.set((prev) => {
      const next = prev.filter((x) => x !== id);
      if (user) void apiRequest("/api/wishlist", { method: "PUT", body: JSON.stringify({ ids: next }) }).catch((error: unknown) => toast({
        title: "Unable to save your wishlist",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      }));
      return next;
    });
  }, [user, toast]);

  const value = useMemo(() => ({ ids, has, toggle, remove }), [ids, has, toggle, remove]);
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error("useWishlist must be used inside <WishlistProvider>");
  return ctx;
}
