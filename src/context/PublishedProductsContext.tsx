"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";
import type { Product } from "@/types";

interface PublishedProductsContextValue {
  products: Product[];
  loading: boolean;
  getById: (id: string) => Product | undefined;
  getBySlug: (slug: string) => Product | undefined;
  refresh: () => Promise<void>;
}

const PublishedProductsContext = createContext<PublishedProductsContextValue | null>(null);

export function PublishedProductsProvider({ children }: { children: React.ReactNode }) {
  const { toast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const { products: published } = await apiRequest<{ products: Product[] }>("/api/catalog/products");
      setProducts(published);
    } catch (error) {
      toast({
        title: "Unable to load seller listings",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void refresh(); }, [refresh]);

  const getById = useCallback((id: string) => products.find((product) => product.id === id), [products]);
  const getBySlug = useCallback((slug: string) => products.find((product) => product.slug === slug), [products]);
  const value = useMemo(() => ({ products, loading, getById, getBySlug, refresh }), [products, loading, getById, getBySlug, refresh]);

  return <PublishedProductsContext.Provider value={value}>{children}</PublishedProductsContext.Provider>;
}

export function usePublishedProducts() {
  const context = useContext(PublishedProductsContext);
  if (!context) throw new Error("usePublishedProducts must be used inside <PublishedProductsProvider>");
  return context;
}
