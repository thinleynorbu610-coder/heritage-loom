"use client";

import { createContext, useCallback, useContext, useMemo, useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { createPersistentStore, useStore } from "@/lib/persistent-store";
import { apiRequest } from "@/lib/api";
import { useToast } from "@/context/ToastContext";
import type { DeliveryAddress, Order, OrderLine, PaymentMethodId, PaymentProof } from "@/types";

const placedStore = createPersistentStore<Order[]>("hl.orders", []);

interface PlaceOrderInput {
  customerName: string;
  lines: OrderLine[];
  subtotal: number;
  delivery: number;
  address: DeliveryAddress;
  paymentMethod: PaymentMethodId;
  paymentProof?: PaymentProof;
}

interface OrdersContextValue {
  orders: Order[];
  getByNumber: (number: string) => Order | undefined;
  placeOrder: (input: PlaceOrderInput) => Promise<Order>;
  /** Admin action: verifies payment evidence (if any) and confirms the order. */
  confirmOrder: (orderId: string) => Promise<void>;
}

const OrdersContext = createContext<OrdersContextValue | null>(null);

export function OrdersProvider({ children }: { children: React.ReactNode }) {
  const orders = useStore(placedStore);
  const { user } = useAuth();
  const { toast } = useToast();
  useEffect(() => {
    let active = true;
    placedStore.set([]);
    if (!user) return () => { active = false; };
    const endpoint = user.role === "admin" ? "/api/admin/orders" : "/api/orders";
    void apiRequest<{ orders: Order[] }>(endpoint)
      .then(({ orders: serverOrders }) => {
        if (active) placedStore.set(serverOrders);
      })
      .catch((error: unknown) => {
        if (active) toast({
          title: "Unable to load orders",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      });
    return () => { active = false; };
  }, [user?.id, user?.role, toast]);

  const getByNumber = useCallback(
    (number: string) => orders.find((o) => o.number.toLowerCase() === number.replace(/^#/, "").toLowerCase()),
    [orders],
  );

  const placeOrder = useCallback(async (input: PlaceOrderInput) => {
    const { order } = await apiRequest<{ order: Order }>("/api/orders", {
      method: "POST",
      body: JSON.stringify(input),
    });
    placedStore.set((prev) => [order, ...prev.filter((item) => item.id !== order.id)]);
    return order;
  }, []);

  const confirmOrder = useCallback(async (orderId: string) => {
    const { order } = await apiRequest<{ order: Order }>(`/api/orders/${orderId}/confirm`, { method: "PATCH" });
    placedStore.set((prev) => prev.map((current) => current.id === orderId ? order : current));
  }, []);

  const value = useMemo(
    () => ({ orders, getByNumber, placeOrder, confirmOrder }),
    [orders, getByNumber, placeOrder, confirmOrder],
  );
  return <OrdersContext.Provider value={value}>{children}</OrdersContext.Provider>;
}

export function useOrders() {
  const ctx = useContext(OrdersContext);
  if (!ctx) throw new Error("useOrders must be used inside <OrdersProvider>");
  return ctx;
}
