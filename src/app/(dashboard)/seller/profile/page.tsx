"use client";

import { useEffect, useState } from "react";
import { RequireRole } from "@/components/account/RequireRole";
import { DashboardHeader } from "@/components/dashboard/DashboardShell";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FormInput, Select, Textarea } from "@/components/ui/FormInput";
import { SmartImage } from "@/components/ui/SmartImage";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";
import { getArtisanById, getRegions } from "@/services/catalog";
import { initials } from "@/lib/utils";
import { usePublishedProducts } from "@/context/PublishedProductsContext";

type ProfileOverride = { name: string; specialty: string; region: string; village: string; story: string };

function SellerProfileForm() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { refresh: refreshPublishedProducts } = usePublishedProducts();
  const artisan = user?.artisanId ? getArtisanById(user.artisanId) : undefined;
  const regions = getRegions();
  const [form, setForm] = useState<ProfileOverride>({
    name: artisan?.name ?? user?.name ?? "",
    specialty: artisan?.specialty ?? "",
    region: artisan?.region ?? "",
    village: artisan?.village ?? "",
    story: artisan?.story ?? "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    void apiRequest<{ profile: ProfileOverride | null }>("/api/seller/profile")
      .then(({ profile }) => {
        if (profile) setForm(profile);
      })
      .catch((error: unknown) => toast({
        title: "Unable to load seller profile",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      }));
  }, [user?.id, user?.artisanId, toast]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest("/api/seller/profile", { method: "PUT", body: JSON.stringify(form) });
      await refreshPublishedProducts();
      toast({ title: "Profile updated", description: "Changes will appear on your public artisan page." });
    } catch (error) {
      toast({
        title: "Unable to save profile",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[280px_1fr]">
      <div className="flex flex-col items-center gap-4 rounded-xl border border-border bg-surface p-6 text-center">
        {artisan?.portrait ? (
          <span className="relative size-32 overflow-hidden rounded-full bg-surface-muted">
            <SmartImage src={artisan.portrait} alt="" fill sizes="128px" className="object-cover" />
          </span>
        ) : (
          <span className="flex size-32 items-center justify-center rounded-full bg-surface-muted text-3xl font-semibold text-muted">
            {initials(form.name || "Artisan")}
          </span>
        )}
        <div>
          <p className="font-semibold">{form.name}</p>
          <p className="text-sm text-muted">{form.specialty}</p>
        </div>
        {user?.artisanVerified || artisan?.verified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Pending verification</Badge>}
        <Button
          variant="outline"
          size="sm"
          onClick={() => toast({ title: "Photo upload unavailable", description: "Configure an image storage provider before uploading profile photos.", variant: "warning" })}
        >
          Change photo
        </Button>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-5">
        <FormInput label="Display name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        <div className="grid gap-5 sm:grid-cols-2">
          <FormInput label="Specialty" value={form.specialty} onChange={(e) => setForm((f) => ({ ...f, specialty: e.target.value }))} />
          <Select label="Region" options={regions.map((r) => ({ value: r.slug, label: r.name }))} value={form.region} onChange={(e) => setForm((f) => ({ ...f, region: e.target.value }))} />
        </div>
        <FormInput label="Village" value={form.village} onChange={(e) => setForm((f) => ({ ...f, village: e.target.value }))} />
        <Textarea label="Your story" rows={6} value={form.story} onChange={(e) => setForm((f) => ({ ...f, story: e.target.value }))} hint="This appears on your public artisan page." />
        <Button type="submit" loading={saving} className="self-start">
          Save profile
        </Button>
      </form>
    </div>
  );
}

export default function SellerProfilePage() {
  return (
    <RequireRole role="artisan">
      <DashboardHeader title="Profile" description="This is how customers see you on Heritage Loom." />
      <SellerProfileForm />
    </RequireRole>
  );
}
