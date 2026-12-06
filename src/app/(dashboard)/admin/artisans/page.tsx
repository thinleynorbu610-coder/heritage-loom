"use client";

import { Eye } from "lucide-react";
import { useEffect, useState } from "react";
import { RequireRole } from "@/components/account/RequireRole";
import { DashboardHeader } from "@/components/dashboard/DashboardShell";
import { type Column, DataTable } from "@/components/dashboard/DataTable";
import { StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Overlay";
import { useToast } from "@/context/ToastContext";
import { formatDate } from "@/lib/utils";
import type { ArtisanApplication } from "@/types";
import { apiRequest } from "@/lib/api";

function ArtisanApprovals() {
  const { toast } = useToast();
  const [apps, setApps] = useState<ArtisanApplication[]>([]);
  const [viewing, setViewing] = useState<ArtisanApplication | null>(null);

  useEffect(() => {
    let active = true;
    void apiRequest<{ applications: ArtisanApplication[] }>("/api/admin/artisan-applications")
      .then(({ applications }) => { if (active) setApps(applications); })
      .catch((error: unknown) => {
        if (active) toast({
          title: "Unable to load artisan applications",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      });
    return () => { active = false; };
  }, [toast]);

  const decide = async (app: ArtisanApplication, status: "approved" | "rejected") => {
    try {
      await apiRequest(`/api/admin/artisan-applications/${app.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      const updated = { ...app, status };
      setApps((prev) => prev.map((a) => (a.id === app.id ? updated : a)));
      setViewing(null);
      toast({
        title: status === "approved" ? "Artisan approved" : "Application rejected",
        description: app.name,
        variant: status === "approved" ? "success" : "info",
      });
    } catch (error) {
      toast({
        title: "Unable to update application",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    }
  };

  const columns: Column<ArtisanApplication>[] = [
    { key: "name", header: "Artisan", render: (a) => <span className="font-semibold">{a.name}</span> },
    { key: "location", header: "Location", render: (a) => a.location },
    { key: "craft", header: "Craft", hideOnMobile: true, render: (a) => a.craft },
    { key: "date", header: "Application date", hideOnMobile: true, render: (a) => a.appliedOn ? formatDate(a.appliedOn) : "—" },
    { key: "status", header: "Status", render: (a) => <StatusBadge status={a.status} /> },
    {
      key: "actions",
      header: "Actions",
      className: "text-right",
      render: (a) => (
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setViewing(a)} className="rounded-md p-1.5 hover:bg-surface-muted" aria-label={`View ${a.name}`}>
            <Eye className="size-4" />
          </button>
          {a.status === "pending" && (
            <>
              <button type="button" onClick={() => decide(a, "approved")} className="rounded-md bg-success-soft px-2.5 py-1 text-xs font-semibold text-success hover:brightness-95">
                Approve
              </button>
              <button type="button" onClick={() => decide(a, "rejected")} className="rounded-md bg-danger-soft px-2.5 py-1 text-xs font-semibold text-danger hover:brightness-95">
                Reject
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <DataTable columns={columns} rows={apps} emptyMessage="No artisan applications." />
      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.name ?? ""} description={`${viewing?.craft} · ${viewing?.location}`}>
        {viewing && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted">Applied {viewing.appliedOn ? formatDate(viewing.appliedOn) : "—"}</p>
            <p>{viewing.note}</p>
            {viewing.status === "pending" && (
              <div className="mt-4 flex gap-3">
                <Button onClick={() => decide(viewing, "approved")}>Approve</Button>
                <Button variant="danger" onClick={() => decide(viewing, "rejected")}>
                  Reject
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}

export default function AdminArtisansPage() {
  return (
    <RequireRole role="admin">
      <DashboardHeader title="Artisans" description="Review and approve artisan applications." />
      <ArtisanApprovals />
    </RequireRole>
  );
}
