"use client";

import { Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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

type ProfileOverride = { name: string; specialty: string; region: string; village: string; story: string; photo: string | null };

async function compressProfilePhoto(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (file.size > 10 * 1024 * 1024) throw new Error("Choose an image smaller than 10 MB.");

  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Unable to read image"));
    reader.readAsDataURL(file);
  });
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new window.Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("Unable to decode image"));
    element.src = source;
  });

  const scale = Math.min(1, 600 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image processing is unavailable in this browser");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const compressed = canvas.toDataURL("image/jpeg", 0.78);
  if (compressed.length > 4 * 1024 * 1024) throw new Error("The processed image is too large. Choose another image.");
  return compressed;
}

function SellerProfileForm() {
  const { user } = useAuth();
  const { toast } = useToast();
  const artisan = user?.artisanId ? getArtisanById(user.artisanId) : undefined;
  const regions = getRegions();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<ProfileOverride>({
    name: artisan?.name ?? user?.name ?? "",
    specialty: artisan?.specialty ?? "",
    region: artisan?.region ?? "",
    village: artisan?.village ?? "",
    story: artisan?.story ?? "",
    photo: null,
  });
  const portrait = form.photo || artisan?.portrait;
  const [saving, setSaving] = useState(false);
  const [processingPhoto, setProcessingPhoto] = useState(false);

  useEffect(() => {
    if (user?.role !== "artisan" || user.artisanVerified !== true) return;
    let active = true;
    void apiRequest<{ profile: ProfileOverride }>("/api/seller/profile")
      .then(({ profile }) => {
        if (active) setForm(profile);
      })
      .catch((error: unknown) => {
        if (active) toast({
          title: "Unable to load seller profile",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      });
    return () => {
      active = false;
    };
  }, [user?.id, user?.role, user?.artisanId, user?.artisanVerified, toast]);

  const onPhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setProcessingPhoto(true);
    try {
      const photo = await compressProfilePhoto(file);
      setForm((current) => ({ ...current, photo }));
    } catch (error) {
      toast({
        title: "Unable to process profile photo",
        description: error instanceof Error ? error.message : "Choose another image and try again.",
        variant: "error",
      });
    } finally {
      setProcessingPhoto(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { profile } = await apiRequest<{ profile: ProfileOverride }>("/api/seller/profile", {
        method: "PUT",
        body: JSON.stringify(form),
      });
      setForm(profile);
      toast({ title: "Profile saved" });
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
        {portrait ? (
          <span className="relative size-32 overflow-hidden rounded-full bg-surface-muted">
            <SmartImage src={portrait} alt="" fill sizes="128px" className="object-cover" />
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
        <input ref={fileInputRef} type="file" accept="image/*" className="sr-only" onChange={onPhotoChange} />
        <Button variant="outline" size="sm" loading={processingPhoto} onClick={() => fileInputRef.current?.click()}>
          <Upload className="size-4" aria-hidden /> {form.photo ? "Change photo" : "Upload photo"}
        </Button>
        <p className="text-xs text-muted">Images are compressed before saving.</p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-5">
        <FormInput label="Display name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required />
        <div className="grid gap-5 sm:grid-cols-2">
          <FormInput label="Specialty" value={form.specialty} onChange={(e) => setForm((f) => ({ ...f, specialty: e.target.value }))} required />
          <Select label="Region" options={regions.map((r) => ({ value: r.slug, label: r.name }))} value={form.region} onChange={(e) => setForm((f) => ({ ...f, region: e.target.value }))} required />
        </div>
        <FormInput label="Village" value={form.village} onChange={(e) => setForm((f) => ({ ...f, village: e.target.value }))} />
        <Textarea label="Your story" rows={6} value={form.story} onChange={(e) => setForm((f) => ({ ...f, story: e.target.value }))} />
        <Button type="submit" loading={saving || processingPhoto} disabled={processingPhoto} className="self-start">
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
