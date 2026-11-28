"use client";

import { useEffect, useState } from "react";
import { RequireRole } from "@/components/account/RequireRole";
import { DashboardHeader } from "@/components/dashboard/DashboardShell";
import { MiniBarChart } from "@/components/dashboard/StatCard";
import { categories } from "@/data/categories";
import { products } from "@/data/products";
import { apiRequest } from "@/lib/api";
import { useToast } from "@/context/ToastContext";

function Reports() {
  const { toast } = useToast();
  const [monthlyOrders, setMonthlyOrders] = useState<{ month: string; value: number }[]>([]);
  const [liveListings, setLiveListings] = useState(0);

  useEffect(() => {
    let active = true;
    void apiRequest<{
      stats: { products: number };
      monthlyOrders: { month: string; value: number }[];
    }>("/api/admin/reports")
      .then((report) => {
        if (!active) return;
        setMonthlyOrders(report.monthlyOrders);
        setLiveListings(report.stats.products);
      })
      .catch((error: unknown) => {
        if (active) toast({
          title: "Unable to load reports",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      });
    return () => { active = false; };
  }, [toast]);

  const byCategory = categories.map((c) => ({ name: c.name, count: products.filter((p) => p.category === c.slug).length }));
  const maxCount = Math.max(...byCategory.map((c) => c.count), 1);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="rounded-xl border border-border bg-surface p-6">
        <h2 className="font-serif text-2xl font-semibold">Orders over time</h2>
        <div className="mt-8">
          <MiniBarChart data={monthlyOrders} valueLabel={(v) => `${v} orders`} />
        </div>
      </div>
      <div className="rounded-xl border border-border bg-surface p-6">
        <h2 className="font-serif text-2xl font-semibold">Curated catalog &amp; live seller listings</h2>
        <p className="mt-1 text-sm text-muted">{liveListings} live seller listing(s) are stored in the backend.</p>
        <ul className="mt-6 flex flex-col gap-3">
          {byCategory.map((c) => (
            <li key={c.name} className="flex items-center gap-3 text-sm">
              <span className="w-36 shrink-0 font-medium">{c.name}</span>
              <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-border">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${(c.count / maxCount) * 100}%` }} />
              </span>
              <span className="w-6 text-right tabular-nums text-muted">{c.count}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function AdminReportsPage() {
  return (
    <RequireRole role="admin">
      <DashboardHeader title="Reports" description="Platform trends at a glance." />
      <Reports />
    </RequireRole>
  );
}
