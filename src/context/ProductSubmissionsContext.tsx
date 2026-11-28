"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useEffect } from "react";
import { createPersistentStore, useStore } from "@/lib/persistent-store";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import type { CategorySlug, Product, ProductType, RegionSlug } from "@/types";
import { usePublishedProducts } from "@/context/PublishedProductsContext";

const submissionsStore = createPersistentStore<Product[]>("hl.productSubmissions", []);

interface SubmitProductInput {
  name: string;
  summary: string;
  price: number;
  stock: number;
  category: CategorySlug;
  type: ProductType;
  region: RegionSlug;
  artisanId: string;
  materials: string[];
  techniqueName: string;
  culturalSignificance: string;
  images: { src: string; alt: string }[];
}

interface ProductSubmissionsContextValue {
  /** Every submitted product (pending, approved or rejected), newest first. */
  submissions: Product[];
  loading: boolean;
  submissionsByArtisan: (artisanId: string) => Product[];
  pendingSubmissions: Product[];
  submitProduct: (input: SubmitProductInput) => Promise<Product>;
  updateProduct: (productId: string, input: Omit<SubmitProductInput, "artisanId">) => Promise<Product>;
  removeProduct: (productId: string) => Promise<void>;
  /** Admin action: approve (goes live) or reject a pending submission. */
  decide: (productId: string, status: "active" | "rejected") => Promise<void>;
}

const ProductSubmissionsContext = createContext<ProductSubmissionsContextValue | null>(null);

export function ProductSubmissionsProvider({ children }: { children: React.ReactNode }) {
  const submitted = useStore(submissionsStore);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const { toast } = useToast();
  const { refresh: refreshPublishedProducts } = usePublishedProducts();

  useEffect(() => {
    let active = true;
    submissionsStore.set([]);
    if (!user) {
      setLoading(false);
      return () => { active = false; };
    }
    setLoading(true);
    void apiRequest<{ submissions: Product[] }>("/api/submissions")
      .then(({ submissions }) => { if (active) submissionsStore.set(submissions); })
      .catch((error: unknown) => {
        if (active) toast({
          title: "Unable to load product submissions",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user?.id, user?.role, toast]);

  const submissions = submitted;

  const submissionsByArtisan = useCallback((artisanId: string) => submissions.filter((p) => p.artisanId === artisanId), [submissions]);
  const pendingSubmissions = useMemo(() => submissions.filter((p) => p.status === "pending"), [submissions]);

  const submitProduct = useCallback(async (input: SubmitProductInput) => {
    const { product } = await apiRequest<{ product: Product }>("/api/submissions", {
      method: "POST",
      body: JSON.stringify(input),
    });
    submissionsStore.set((prev) => [product, ...prev]);
    return product;
  }, []);

  const updateProduct = useCallback(async (productId: string, input: Omit<SubmitProductInput, "artisanId">) => {
    const { product } = await apiRequest<{ product: Product }>(`/api/submissions/${productId}`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
    submissionsStore.set((prev) => prev.map((item) => item.id === productId ? product : item));
    await refreshPublishedProducts();
    return product;
  }, [refreshPublishedProducts]);

  const removeProduct = useCallback(async (productId: string) => {
    await apiRequest<void>(`/api/submissions/${productId}`, { method: "DELETE" });
    submissionsStore.set((prev) => prev.filter((item) => item.id !== productId));
    await refreshPublishedProducts();
  }, [refreshPublishedProducts]);

  const decide = useCallback(async (productId: string, status: "active" | "rejected") => {
    const { product } = await apiRequest<{ product: Product }>(`/api/submissions/${productId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    submissionsStore.set((prev) => prev.map((item) => item.id === productId ? product : item));
    await refreshPublishedProducts();
  }, [refreshPublishedProducts]);

  const value = useMemo(
    () => ({ submissions, loading, submissionsByArtisan, pendingSubmissions, submitProduct, updateProduct, removeProduct, decide }),
    [submissions, loading, submissionsByArtisan, pendingSubmissions, submitProduct, updateProduct, removeProduct, decide],
  );
  return <ProductSubmissionsContext.Provider value={value}>{children}</ProductSubmissionsContext.Provider>;
}

export function useProductSubmissions() {
  const ctx = useContext(ProductSubmissionsContext);
  if (!ctx) throw new Error("useProductSubmissions must be used inside <ProductSubmissionsProvider>");
  return ctx;
}
