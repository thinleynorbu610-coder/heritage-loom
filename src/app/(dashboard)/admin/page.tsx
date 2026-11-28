"use client";

import { CheckCircle2, Package, ShoppingBag, UserCog, Users, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { RequireRole } from "@/components/account/RequireRole";
import { DashboardHeader } from "@/components/dashboard/DashboardShell";
import { MiniBarChart, StatCard } from "@/components/dashboard/StatCard";
import { StatusBadge } from "@/components/ui/Badge";
import { formatDate } from "@/lib/utils";
import { apiRequest } from "@/lib/api";
import { useToast } from "@/context/ToastContext";
import { useProductSubmissions } from "@/context/ProductSubmissionsContext";
import type { ArtisanApplication } from "@/types";

type AdminStats = {
  users: number;
  artisans: number;
  orders: number;
  products: number;
  pendingSubmissions: number;
  reviews: number;
};

function AdminDashboard() {
  const { toast } = useToast();
  const { pendingSubmissions } = useProductSubmissions();
  const [stats, setStats] = useState<AdminStats>({ users: 0, artisans: 0, orders: 0, products: 0, pendingSubmissions: 0, reviews: 0 });
  const [monthlyOrders, setMonthlyOrders] = useState<{ month: string; value: number }[]>([]);
  const [applications, setApplications] = useState<ArtisanApplication[]>([]);
  const pendingApps = applications.filter((application) => application.status === "pending");

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ stats: AdminStats; monthlyOrders: { month: string; value: number }[] }>("/api/admin/reports"),
      apiRequest<{ applications: ArtisanApplication[] }>("/api/admin/artisan-applications"),
    ])
      .then(([report, applicationResult]) => {
        if (!active) return;
        setStats(report.stats);
        setMonthlyOrders(report.monthlyOrders);
        setApplications(applicationResult.applications);
      })
      .catch((error: unknown) => {
        if (active) toast({
          title: "Unable to load dashboard data",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      });
    return () => { active = false; };
  }, [toast]);

  return (
    <>
      <DashboardHeader title="Admin dashboard" description="Platform-wide overview." />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total Users" value={stats.users.toLocaleString()} icon={<Users className="size-4" />} />
        <StatCard label="Total Artisans" value={String(stats.artisans)} icon={<UserCog className="size-4" />} />
        <StatCard label="Live Seller Listings" value={String(stats.products)} icon={<Package className="size-4" />} />
        <StatCard label="Total Orders" value={stats.orders.toLocaleString()} icon={<ShoppingBag className="size-4" />} tone="primary" />
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-xl border border-border bg-surface p-6">
          <h2 className="font-serif text-2xl font-semibold">Orders, last 6 months</h2>
          <div className="mt-8">
            <MiniBarChart data={monthlyOrders} valueLabel={(v) => `${v} orders`} />
          </div>
        </div>

        <div className="rounded-xl border border-border bg-surface p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-2xl font-semibold">Pending approvals</h2>
            <Link href="/admin/artisans" className="text-sm font-semibold text-primary hover:underline">
              View all
            </Link>
          </div>
          <ul className="mt-4 flex flex-col divide-y divide-border">
            {pendingApps.slice(0, 4).map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{a.name}</p>
                  <p className="text-xs text-muted">{a.location} · {a.craft}</p>
                </div>
                <StatusBadge status={a.status} />
              </li>
            ))}
            {pendingApps.length === 0 && <p className="py-3 text-sm text-muted">No pending applications.</p>}
          </ul>
          <div className="mt-4 flex items-center gap-2 border-t border-border pt-4 text-xs text-muted">
            <CheckCircle2 className="size-3.5 text-success" /> {applications.filter((a) => a.status === "approved").length} approved
            <XCircle className="ml-3 size-3.5 text-danger" /> {applications.filter((a) => a.status === "rejected").length} rejected
          </div>
        </div>
      </div>

      <div className="mt-10">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-2xl font-semibold">Products awaiting moderation</h2>
          <Link href="/admin/products" className="text-sm font-semibold text-primary hover:underline">
            View all
          </Link>
        </div>
        <ul className="mt-4 flex flex-col gap-2">
          {pendingSubmissions.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-4 py-3">
              <span className="font-medium">{p.name}</span>
              <span className="text-sm text-muted">Submitted {formatDate(p.createdAt)}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export default function AdminDashboardPage() {
  return (
    <RequireRole role="admin">
      <AdminDashboard />
    </RequireRole>
  );
}
