"use client";

import { BadgeCheck, Eye, Flag, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { RequireRole } from "@/components/account/RequireRole";
import { DashboardHeader } from "@/components/dashboard/DashboardShell";
import { type Column, DataTable } from "@/components/dashboard/DataTable";
import { Rating } from "@/components/ui/Rating";
import { useToast } from "@/context/ToastContext";
import { formatDate } from "@/lib/utils";
import { getProductById } from "@/services/catalog";
import type { Review } from "@/types";
import { apiRequest } from "@/lib/api";
import { StatusBadge } from "@/components/ui/Badge";
import { usePublishedProducts } from "@/context/PublishedProductsContext";

function ReviewModeration() {
  const { toast } = useToast();
  const { getById: getPublishedById } = usePublishedProducts();
  const [rows, setRows] = useState<(Review & { status: string })[]>([]);

  useEffect(() => {
    let active = true;
    void apiRequest<{ reviews: (Review & { status: string })[] }>("/api/admin/reviews")
      .then(({ reviews }) => { if (active) setRows(reviews); })
      .catch((error: unknown) => {
        if (active) toast({
          title: "Unable to load reviews",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      });
    return () => { active = false; };
  }, [toast]);

  const setStatus = async (review: Review & { status: string }, status: "approved" | "flagged") => {
    try {
      await apiRequest(`/api/admin/reviews/${review.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setRows((prev) => prev.map((item) => item.id === review.id ? { ...item, status } : item));
      toast({ title: status === "approved" ? "Review approved" : "Review flagged", description: review.title });
    } catch (error) {
      toast({
        title: "Unable to update review",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    }
  };

  const remove = async (review: Review & { status: string }) => {
    try {
      await apiRequest(`/api/admin/reviews/${review.id}`, { method: "DELETE" });
      setRows((prev) => prev.filter((item) => item.id !== review.id));
      toast({ title: "Review removed", description: review.title, variant: "info" });
    } catch (error) {
      toast({
        title: "Unable to remove review",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    }
  };

  const columns: Column<Review & { status: string }>[] = [
    { key: "product", header: "Product", render: (r) => (getProductById(r.productId) ?? getPublishedById(r.productId))?.name ?? "—" },
    { key: "author", header: "Author", render: (r) => r.author },
    { key: "rating", header: "Rating", render: (r) => <Rating value={r.rating} showValue={false} /> },
    { key: "title", header: "Title", hideOnMobile: true, render: (r) => r.title },
    { key: "date", header: "Date", hideOnMobile: true, render: (r) => formatDate(r.date) },
    { key: "status", header: "Status", render: (r) => <StatusBadge status={r.status} /> },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (r) => (
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => toast({ title: r.title, description: r.body, variant: "info" })} className="rounded-md p-1.5 hover:bg-surface-muted" aria-label="View review">
            <Eye className="size-4" />
          </button>
          {r.status !== "approved" && <button type="button" onClick={() => void setStatus(r, "approved")} className="rounded-md p-1.5 hover:bg-success-soft hover:text-success" aria-label="Approve review">
            <BadgeCheck className="size-4" />
          </button>}
          <button type="button" onClick={() => void setStatus(r, "flagged")} className="rounded-md p-1.5 hover:bg-warning-soft hover:text-warning" aria-label="Flag review">
            <Flag className="size-4" />
          </button>
          <button type="button" onClick={() => void remove(r)} className="rounded-md p-1.5 hover:bg-danger-soft hover:text-danger" aria-label="Remove review">
            <Trash2 className="size-4" />
          </button>
        </div>
      ),
    },
  ];

  return <DataTable columns={columns} rows={rows} emptyMessage="No reviews submitted yet." />;
}

export default function AdminReviewsPage() {
  return (
    <RequireRole role="admin">
      <DashboardHeader title="Reviews" description="Moderate customer reviews across the platform." />
      <ReviewModeration />
    </RequireRole>
  );
}
