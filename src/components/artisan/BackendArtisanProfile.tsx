"use client";

import { BadgeCheck, MapPin, PackageOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { ProductGrid } from "@/components/product/ProductCard";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/Button";
import { Breadcrumbs } from "@/components/ui/Misc";
import { SmartImage } from "@/components/ui/SmartImage";
import { useToast } from "@/context/ToastContext";
import { apiRequest } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { getRegion } from "@/services/catalog";
import type { Product, PublicArtisanProfile } from "@/types";

export function BackendArtisanProfile({ artisanId }: { artisanId: string }) {
  const { toast } = useToast();
  const [artisan, setArtisan] = useState<PublicArtisanProfile | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void apiRequest<{ artisan: PublicArtisanProfile; products: Product[] }>(
      `/api/catalog/artisans/${encodeURIComponent(artisanId)}`,
    )
      .then((result) => {
        if (!active) return;
        setArtisan(result.artisan);
        setProducts(result.products);
      })
      .catch((error: unknown) => {
        if (active) toast({
          title: "Unable to load artisan profile",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "error",
        });
      })
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [artisanId, toast]);

  if (!loaded) {
    return <main className="container-page min-h-[50vh] py-20 text-center text-muted">Loading artisan profile...</main>;
  }
  if (!artisan) {
    return (
      <main className="container-page py-20">
        <EmptyState
          title="Artisan not found"
          description="This artisan profile may no longer be available."
          action={<LinkButton href="/artisans" variant="outline">Browse artisans</LinkButton>}
        />
      </main>
    );
  }

  const region = getRegion(artisan.region);
  const firstName = artisan.name.split(" ")[0];

  return (
    <>
      <section className="bg-ink text-white">
        <div className="container-page py-10 sm:py-14">
          <Breadcrumbs
            className="[&_a]:text-white/70 [&_a:hover]:text-white [&_span]:text-white"
            items={[{ label: "Home", href: "/" }, { label: "Artisans", href: "/artisans" }, { label: artisan.name }]}
          />
          <div className="mt-10 grid items-center gap-8 md:grid-cols-[minmax(0,280px)_1fr] lg:gap-14">
            <div className="relative aspect-square w-full max-w-[280px] overflow-hidden rounded-2xl border-4 border-white/10 bg-white/5">
              <SmartImage src={artisan.portrait} alt={`Portrait of ${artisan.name}`} fill sizes="280px" className="object-cover" fallbackLabel={artisan.name} />
            </div>
            <div>
              {artisan.verified && <Badge tone="success" icon={<BadgeCheck className="size-3.5" aria-hidden />}>Verified artisan</Badge>}
              <h1 className="mt-5 font-display text-5xl sm:text-7xl">{artisan.name}</h1>
              <p className="mt-3 font-serif text-2xl text-secondary">{artisan.specialty}</p>
              <p className="mt-5 flex items-center gap-2 text-white/85">
                <MapPin className="size-4 text-secondary" aria-hidden />
                {artisan.village ? `${artisan.village}, ` : ""}{region?.name ?? artisan.region}
              </p>
              {artisan.joined && <p className="mt-2 text-sm text-white/70">Joined {formatDate(artisan.joined)}</p>}
              <LinkButton href="#collection" variant="secondary" className="mt-7">
                Shop {firstName}&apos;s collection
              </LinkButton>
            </div>
          </div>
        </div>
      </section>
      <section className="container-page py-16 sm:py-20">
        <p className="eyebrow">Their story</p>
        <p className="mt-5 max-w-4xl font-serif text-3xl leading-snug text-balance sm:text-4xl">{artisan.story}</p>
      </section>
      <section id="collection" className="container-page scroll-mt-24 pb-20" aria-labelledby="collection-title">
        <div className="mb-10 flex items-center gap-3">
          <PackageOpen className="size-6 text-primary" aria-hidden />
          <h2 id="collection-title" className="font-display text-4xl">Made by {firstName}</h2>
        </div>
        {products.length ? (
          <ProductGrid products={products} columns={4} />
        ) : (
          <EmptyState title={`${firstName} is preparing new pieces`} description="Check back soon for this artisan's approved listings." />
        )}
      </section>
    </>
  );
}
