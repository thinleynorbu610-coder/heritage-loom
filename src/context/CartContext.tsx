"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest } from "@/lib/api";
import { createPersistentStore, useStore } from "@/lib/persistent-store";
import { useAuth } from "@/context/AuthContext";
import { getProductById } from "@/services/catalog";
import { DELIVERY_FEE, FREE_DELIVERY_THRESHOLD } from "@/services/payments";
import { useToast } from "@/context/ToastContext";
import { usePublishedProducts } from "@/context/PublishedProductsContext";
import type { CartItem, Product } from "@/types";

const cartStore = createPersistentStore<CartItem[]>("hl.cart", []);

export interface CartLine {
  product: Product;
  quantity: number;
  lineTotal: number;
}

interface CartContextValue {
  items: CartItem[];
  lines: CartLine[];
  count: number;
  subtotal: number;
  delivery: number;
  total: number;
  add: (productId: string, quantity?: number, product?: Product) => void;
  update: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
  isOpen: boolean;
  open: () => void;
  close: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const items = useStore(cartStore);
  const { user } = useAuth();
  const { toast } = useToast();
  const { getById: getPublishedById } = usePublishedProducts();
  const [isOpen, setIsOpen] = useState(false);
  const [addedProducts, setAddedProducts] = useState<Record<string, Product>>({});
  const [deliverySettings, setDeliverySettings] = useState({ deliveryFee: DELIVERY_FEE, freeThreshold: FREE_DELIVERY_THRESHOLD });

  useEffect(() => {
    if (!user) return;
    void apiRequest<{ items: CartItem[] }>("/api/cart")
      .then(({ items: serverItems }) => cartStore.set(serverItems))
      .catch((error: unknown) => toast({
        title: "Unable to load your cart",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      }));
  }, [user?.id, toast]);

  useEffect(() => {
    let active = true;
    void apiRequest<{ deliveryFee: number; freeThreshold: number }>("/api/settings/public")
      .then((settings) => { if (active) setDeliverySettings(settings); })
      .catch((error: unknown) => {
        if (active) toast({
          title: "Unable to load delivery settings",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      });
    return () => { active = false; };
  }, [toast]);

  const persist = useCallback((next: CartItem[]) => {
    if (!user) return;
    void apiRequest("/api/cart", { method: "PUT", body: JSON.stringify({ items: next }) }).catch((error: unknown) => {
      toast({
        title: "Unable to save your cart",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    });
  }, [user, toast]);

  const lines = useMemo<CartLine[]>(
    () =>
      items.flatMap((item) => {
        const product = getProductById(item.productId) ?? getPublishedById(item.productId) ?? addedProducts[item.productId];
        return product ? [{ product, quantity: item.quantity, lineTotal: product.price * item.quantity }] : [];
      }),
    [items, getPublishedById, addedProducts],
  );

  const count = lines.reduce((n, l) => n + l.quantity, 0);
  const subtotal = lines.reduce((n, l) => n + l.lineTotal, 0);
  const delivery = subtotal === 0 ? 0 : subtotal >= deliverySettings.freeThreshold ? 0 : deliverySettings.deliveryFee;

  const add = useCallback((productId: string, quantity = 1, productOverride?: Product) => {
    const product = productOverride ?? getProductById(productId) ?? getPublishedById(productId);
    if (!product || product.stock === 0) return;
    setAddedProducts((current) => ({ ...current, [productId]: product }));
    cartStore.set((prev) => {
      const existing = prev.find((i) => i.productId === productId);
      if (existing) {
        const next = prev.map((i) =>
          i.productId === productId ? { ...i, quantity: Math.min(product.stock, i.quantity + quantity) } : i,
        );
        persist(next);
        return next;
      }
      const next = [...prev, { productId, quantity: Math.min(product.stock, quantity) }];
      persist(next);
      return next;
    });
  }, [persist, getPublishedById]);

  const update = useCallback((productId: string, quantity: number) => {
    const product = getProductById(productId) ?? getPublishedById(productId) ?? addedProducts[productId];
    const max = product?.stock ?? 99;
    cartStore.set((prev) => {
      const next = quantity <= 0
        ? prev.filter((i) => i.productId !== productId)
        : prev.map((i) => (i.productId === productId ? { ...i, quantity: Math.min(max, quantity) } : i));
      persist(next);
      return next;
    });
  }, [persist, getPublishedById, addedProducts]);

  const remove = useCallback((productId: string) => {
    cartStore.set((prev) => {
      const next = prev.filter((i) => i.productId !== productId);
      persist(next);
      return next;
    });
  }, [persist]);

  const clear = useCallback(() => {
    cartStore.set([]);
    persist([]);
  }, [persist]);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  const value = useMemo(
    () => ({
      items,
      lines,
      count,
      subtotal,
      delivery,
      total: subtotal + delivery,
      add,
      update,
      remove,
      clear,
      isOpen,
      open,
      close,
    }),
    [items, lines, count, subtotal, delivery, add, update, remove, clear, isOpen, open, close],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
