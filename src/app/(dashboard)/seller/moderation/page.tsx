"use client";

import { AlertTriangle, BadgeCheck, Download, MessageSquareWarning, ScrollText, ShieldCheck, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { RequireRole } from "@/components/account/RequireRole";
import { DashboardHeader } from "@/components/dashboard/DashboardShell";
import { StatCard } from "@/components/dashboard/StatCard";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SmartImage } from "@/components/ui/SmartImage";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { downloadCsv, formatDate, todayISO } from "@/lib/utils";
import { getArtisanById } from "@/services/catalog";
import { apiRequest } from "@/lib/api";
import type { Product, Review } from "@/types";

const TABS = ["listings", "feedback", "certifications", "disputes"] as const;
type Tab = (typeof TABS)[number];
type SellerReview = Review & { status: "pending" | "approved"; sellerReply?: string; product: Product };
const TAB_LABELS: Record<Tab, string> = {
  listings: "Listing Quality & Compliance",
  feedback: "Customer Feedback",
  certifications: "Heritage Certifications",
  disputes: "Dispute Resolution",
};

function Stars({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-0.5 text-secondary">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star key={i} className="size-3.5" fill={i < Math.round(value) ? "currentColor" : "none"} />
      ))}
    </span>
  );
}

function ModerationCenter() {
  const { user } = useAuth();
  const { toast } = useToast();
  const artisan = user?.artisanId ? getArtisanById(user.artisanId) : undefined;
  const [products, setProducts] = useState<Product[]>([]);
  const [reviews, setReviews] = useState<SellerReview[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [certificationRequested, setCertificationRequested] = useState(false);
  const [verified, setVerified] = useState(Boolean(user?.artisanVerified || artisan?.verified));
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [tab, setTab] = useState<Tab>("listings");

  useEffect(() => {
    let active = true;
    Promise.all([
      apiRequest<{ submissions: Product[] }>("/api/submissions"),
      apiRequest<{ reviews: (Review & { status: "pending" | "approved"; sellerReply?: string })[] }>("/api/seller/reviews"),
      apiRequest<{ policyAcknowledgedAt: string | null; certificationRequestedAt: string | null; artisanVerified: boolean }>("/api/seller/moderation"),
    ])
      .then(([submissionResult, reviewResult, moderation]) => {
        if (!active) return;
        const sellerProducts = submissionResult.submissions;
        setProducts(sellerProducts);
        const productById = new Map(sellerProducts.map((product) => [product.id, product]));
        setReviews(reviewResult.reviews.flatMap((review): SellerReview[] => {
          const product = productById.get(review.productId);
          return product ? [{ ...review, product }] : [];
        }));
        setAcknowledged(Boolean(moderation.policyAcknowledgedAt));
        setCertificationRequested(Boolean(moderation.certificationRequestedAt));
        setVerified(moderation.artisanVerified);
      })
      .catch((error: unknown) => {
        if (active) toast({
          title: "Unable to load moderation data",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      });
    return () => { active = false; };
  }, [toast]);

  const activeListings = products.filter((p) => p.status === "active").length;
  const flagged = reviews.filter((r) => r.rating <= 3 && !r.sellerReply);
  const avgRating = reviews.length ? reviews.reduce((n, r) => n + r.rating, 0) / reviews.length : 0;
  const healthScore = Math.max(0, Math.min(100, 100 - flagged.length * 6 - (verified ? 0 : 15)));

  const acknowledgePolicy = async () => {
    try {
      await apiRequest("/api/seller/moderation/acknowledge", { method: "POST" });
      setAcknowledged(true);
      toast({ title: "Policy acknowledged" });
    } catch (error) {
      toast({ title: "Unable to acknowledge policy", description: error instanceof Error ? error.message : "Please try again.", variant: "error" });
    }
  };

  const sendReply = async (reviewId: string) => {
    try {
      await apiRequest(`/api/seller/reviews/${reviewId}/reply`, {
        method: "PATCH",
        body: JSON.stringify({ reply }),
      });
      setReviews((current) => current.map((item) => item.id === reviewId ? { ...item, sellerReply: reply.trim() } : item));
      setReplyingTo(null);
      setReply("");
      toast({ title: "Reply saved" });
    } catch (error) {
      toast({ title: "Unable to save reply", description: error instanceof Error ? error.message : "Please try again.", variant: "error" });
    }
  };

  const downloadBadge = () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="96" viewBox="0 0 360 96"><rect width="360" height="96" rx="18" fill="#173f35"/><circle cx="48" cy="48" r="26" fill="#e1bd73"/><path d="M37 48l8 8 15-17" fill="none" stroke="#173f35" stroke-width="5"/><text x="88" y="44" fill="#fff" font-family="serif" font-size="21">Heritage Loom</text><text x="88" y="67" fill="#e1bd73" font-family="sans-serif" font-size="13">Certified Authentic Artisan</text></svg>`;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    link.download = "heritage-loom-authenticity-badge.svg";
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const requestCertification = async () => {
    try {
      await apiRequest("/api/seller/moderation/certification-request", { method: "POST" });
      setCertificationRequested(true);
      toast({ title: "Authenticity review requested", description: "Your request is now recorded for the guild team." });
    } catch (error) {
      toast({ title: "Unable to request certification", description: error instanceof Error ? error.message : "Please try again.", variant: "error" });
    }
  };

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm">
        <Badge tone="gold">Guild audit</Badge>
        <span className="text-muted">{verified ? "Verified artisan vendor" : certificationRequested ? "Certification request submitted" : "Verification in progress"}</span>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Shop Health Score"
          value={`${healthScore}%`}
          icon={<ShieldCheck className="size-4" />}
          tone="primary"
          trend={healthScore >= 90 ? "Excellent standing" : "Review flagged feedback"}
        />
        <StatCard
          label="Catalog Moderation"
          value={`${activeListings}/${products.length}`}
          icon={<ScrollText className="size-4" />}
          trend={products.length - activeListings > 0 ? `${products.length - activeListings} pending review` : "All listings live"}
        />
        <StatCard
          label="Authenticity Rating"
          value={reviews.length ? avgRating.toFixed(1) : "—"}
          icon={<Star className="size-4" />}
          trend={`${reviews.length} craft review${reviews.length === 1 ? "" : "s"}`}
        />
        <StatCard
          label="Dispute Support"
          value="—"
          icon={<AlertTriangle className="size-4" />}
          trend="Contact seller support"
        />
      </div>

      <div className="mt-6 flex flex-col gap-4 rounded-xl border border-secondary/30 bg-secondary-soft p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-accent">
            <ScrollText className="size-5" />
          </span>
          <div>
            <p className="flex items-center gap-2 font-semibold">
              Master Artisan Guarantee Policy <Badge tone="dark">Active</Badge>
            </p>
            <p className="mt-1 max-w-xl text-sm text-muted">
              Listings should state natural fibre and dye sourcing where known. Verified artisans carry the Heritage Loom authenticity badge on their public profile.
            </p>
          </div>
        </div>
        <Button variant="outline" className="shrink-0" onClick={acknowledgePolicy} disabled={acknowledged}>
          {acknowledged ? "Acknowledged" : "Acknowledge"}
        </Button>
      </div>

      <div className="mt-8 flex gap-2 overflow-x-auto pb-1 scrollbar-none">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
            className={`h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors ${
              tab === t ? "border-ink bg-ink text-background" : "border-border hover:border-text"
            }`}
          >
            {TAB_LABELS[t]}
            {t === "feedback" && reviews.length > 0 && <span className="ml-1.5">({reviews.length})</span>}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === "listings" && (
          <div className="rounded-xl border border-border bg-surface">
            {products.length === 0 ? (
              <p className="p-8 text-center text-muted">You haven&apos;t listed any products yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {products.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-4 p-5">
                    <span className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-surface-muted">
                      <SmartImage src={p.images[0].src} alt="" fill sizes="56px" className="object-cover" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-xs text-muted capitalize">{p.category.replace("-", " ")}</p>
                    </div>
                    <StatusBadge status={p.status} />
                    {verified && (
                      <span className="flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success">
                        <BadgeCheck className="size-3.5" /> Certified authentic
                      </span>
                    )}
                    {p.stock <= 3 && (
                      <span className="flex items-center gap-1.5 rounded-full bg-warning-soft px-3 py-1 text-xs font-semibold text-warning">
                        <AlertTriangle className="size-3.5" /> {p.stock === 0 ? "Restock documentation due" : "Low stock"}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === "feedback" && (
          <div className="rounded-xl border border-border bg-surface">
            {reviews.length === 0 ? (
              <p className="p-8 text-center text-muted">No customer reviews yet. Reviews will appear here after a customer reviews one of your products.</p>
            ) : (
              <ul className="divide-y divide-border">
                {reviews.map((r) => (
                  <li key={r.id} className="flex flex-col gap-2 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Stars value={r.rating} />
                        <span className="font-semibold">{r.author}</span>
                        {r.verifiedPurchase && <Badge tone="success">Verified buyer</Badge>}
                        {r.rating <= 3 && !r.sellerReply && (
                          <span className="flex items-center gap-1 text-xs font-semibold text-warning">
                            <MessageSquareWarning className="size-3.5" /> Needs a response
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-muted">{formatDate(r.date)}</span>
                    </div>
                    <p className="text-sm text-muted">
                      On <span className="font-medium text-text">{r.product.name}</span> — &ldquo;{r.body}&rdquo;
                    </p>
                    {r.sellerReply ? (
                      <p className="rounded-lg bg-surface-muted p-3 text-sm"><strong>Your reply:</strong> {r.sellerReply}</p>
                    ) : replyingTo === r.id ? (
                      <div className="flex w-full flex-col gap-2 sm:flex-row">
                        <input value={reply} onChange={(event) => setReply(event.target.value)} aria-label="Reply to review" className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm" maxLength={1000} />
                        <Button size="sm" onClick={() => void sendReply(r.id)} disabled={reply.trim().length < 2}>Send reply</Button>
                        <Button size="sm" variant="outline" onClick={() => { setReplyingTo(null); setReply(""); }}>Cancel</Button>
                      </div>
                    ) : (
                      <Button variant="outline" size="sm" className="mt-1 self-start" onClick={() => setReplyingTo(r.id)}>Reply</Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === "certifications" && (
          <div className="rounded-xl border border-border bg-surface p-8 text-center">
            {verified ? (
              <>
                <BadgeCheck className="mx-auto size-10 text-success" />
                <h3 className="mt-3 font-serif text-xl font-semibold">Certified Authentic — Heritage Loom Guild</h3>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted">
                  Your identity and craft lineage have been verified. This badge appears on your public artisan profile and every listing.
                </p>
                <Button variant="outline" className="mt-5" onClick={downloadBadge}>
                  <Download className="size-4" /> Download Embed Badge
                </Button>
              </>
            ) : (
              <>
                <AlertTriangle className="mx-auto size-10 text-warning" />
                <h3 className="mt-3 font-serif text-xl font-semibold">Verification in progress</h3>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted">
                  {certificationRequested ? "Your certification request is recorded for guild review." : "Request an authenticity review when your storefront is ready."}
                </p>
                {!certificationRequested && <Button className="mt-5" onClick={() => void requestCertification()}>Request review</Button>}
              </>
            )}
          </div>
        )}

        {tab === "disputes" && (
          <div className="rounded-xl border border-border bg-surface p-8 text-center">
            <ShieldCheck className="mx-auto size-10 text-success" />
            <h3 className="mt-3 font-serif text-xl font-semibold">Clean buyer-protection record</h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">Dispute management is handled by seller support. Contact support if you need help with an order.</p>
          </div>
        )}
      </div>
    </>
  );
}

export default function SellerModerationPage() {
  const { toast } = useToast();
  const downloadReport = async () => {
    try {
      const [submissionResult, reviewResult] = await Promise.all([
        apiRequest<{ submissions: Product[] }>("/api/submissions"),
        apiRequest<{ reviews: (Review & { status: "pending" | "approved"; sellerReply?: string })[] }>("/api/seller/reviews"),
      ]);
      downloadCsv(`heritage-loom-compliance-${todayISO()}.csv`, [
        [
          ["Product", "Category", "Status", "Price (Nu.)", "Stock"],
          ...submissionResult.submissions.map((product) => [product.name, product.category, product.status, product.price, product.stock]),
        ],
        [
          ["Review date", "Product ID", "Rating", "Review", "Seller reply"],
          ...reviewResult.reviews.map((review) => [review.date, review.productId, review.rating, review.body, review.sellerReply ?? ""]),
        ],
      ]);
      toast({ title: "Compliance report downloaded", description: "Check your browser's downloads." });
    } catch (error) {
      toast({
        title: "Unable to export compliance report",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    }
  };
  return (
    <RequireRole role="artisan">
      <DashboardHeader
        title="Shop Moderation & Compliance"
        description="Monitor listing compliance, customer reviews and craft authenticity standards for your storefront."
        action={
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={downloadReport}>
              <Download className="size-4" /> Download Compliance Report
            </Button>
          </div>
        }
      />
      <ModerationCenter />
    </RequireRole>
  );
}
