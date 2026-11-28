"use client";

import { PackageSearch, Search } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormInput } from "@/components/ui/FormInput";
import { Skeleton } from "@/components/ui/LoadingSkeleton";
import { useIsClient } from "@/lib/persistent-store";
import { ApiError, apiRequest } from "@/lib/api";
import { useToast } from "@/context/ToastContext";
import { OrderProgress } from "./OrderStatus";
import type { OrderStatus } from "@/types";

type TrackedOrder = {
  number: string;
  status: OrderStatus;
  paymentVerification: string;
  placedAt: string;
  estimatedDelivery: string;
  history: { status: OrderStatus; date: string }[];
};

export function TrackOrderView() {
  const params = useSearchParams();
  const router = useRouter();
  const isClient = useIsClient();
  const { toast } = useToast();
  const query = params.get("order") ?? "";
  const [value, setValue] = useState(query);
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setValue(query);
    if (!query || !isClient) {
      setOrder(null);
      return;
    }
    let active = true;
    setLoading(true);
    void apiRequest<{ order: TrackedOrder }>(`/api/orders/track/${encodeURIComponent(query)}`)
      .then(({ order: tracked }) => { if (active) setOrder(tracked); })
      .catch((error: unknown) => {
        if (!active) return;
        setOrder(null);
        if (!(error instanceof ApiError) || error.status !== 404) {
          toast({
            title: "Unable to track order",
            description: error instanceof Error ? error.message : "Please try again.",
            variant: "error",
          });
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query, isClient, toast]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = value.trim().replace(/^#/, "").toUpperCase();
    router.replace(v ? `/track-order?order=${encodeURIComponent(v)}` : "/track-order", { scroll: false });
  };

  return (
    <div className="flex flex-col gap-10">
      <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-5 sm:flex-row sm:items-end sm:p-6">
        <FormInput
          label="Order number"
          placeholder="e.g. HL-2026-0001"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          hint="You'll find it in your confirmation and in My Orders."
          containerClassName="flex-1"
          icon={<Search className="size-4" aria-hidden />}
        />
        <Button type="submit" size="lg" className="sm:mb-7">
          Track order
        </Button>
      </form>

      {query && (!isClient || loading) ? (
        <Skeleton className="h-80 w-full" />
      ) : query && order ? (
        <div className="flex flex-col gap-6 rounded-2xl border border-border bg-surface p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm text-muted">Order number</p>
              <p className="font-mono text-2xl font-bold">#{order.number}</p>
            </div>
            <div className="text-sm text-muted">
              Estimated delivery: <strong className="text-text">{order.estimatedDelivery}</strong>
            </div>
          </div>
          <OrderProgress order={order} />
        </div>
      ) : query ? (
        <EmptyState
          icon={<PackageSearch className="size-6" aria-hidden />}
          title={`We couldn't find order “${query}”`}
          description="Check the number and try again. Try the demo orders HL-2026-0001, HL-2026-0002 or HL-2026-0003."
        />
      ) : null}
    </div>
  );
}
