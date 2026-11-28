"use client";

import { useEffect, useState } from "react";
import { useToast } from "@/context/ToastContext";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";
import type { SellerOrder } from "@/data/orders";

export function useSellerOrders() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [orders, setOrders] = useState<SellerOrder[]>([]);

  useEffect(() => {
    let active = true;
    setOrders([]);
    if (user?.role !== "artisan") return () => { active = false; };
    void apiRequest<{ orders: SellerOrder[] }>("/api/seller/orders")
      .then(({ orders: serverOrders }) => { if (active) setOrders(serverOrders); })
      .catch((error: unknown) => {
        if (active) toast({
          title: "Unable to load seller orders",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      });
    return () => { active = false; };
  }, [user?.id, user?.role, toast]);

  return orders;
}
