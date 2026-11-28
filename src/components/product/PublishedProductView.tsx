"use client";

import { MapPin, ShoppingBag } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ProductGallery } from "@/components/product/ProductGallery";
import { ProductGrid } from "@/components/product/ProductCard";
import { Reviews } from "@/components/product/Reviews";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Breadcrumbs, Price, QuantitySelector } from "@/components/ui/Misc";
import { useCart } from "@/context/CartContext";
import { useToast } from "@/context/ToastContext";
import { getAllProducts, getCategory, getRegion } from "@/services/catalog";
import type { Product } from "@/types";
import { WishlistButton } from "./WishlistButton";

export function PublishedProductView({ product }: { product: Product }) {
  const router = useRouter();
  const { add, open } = useCart();
  const { toast } = useToast();
  const [quantity, setQuantity] = useState(1);
  const region = getRegion(product.region);
  const category = getCategory(product.category);
  const related = getAllProducts().filter((item) => item.category === product.category && item.id !== product.id).slice(0, 4);

  const addToCart = (goToCheckout = false) => {
    add(product.id, quantity, product);
    if (goToCheckout) {
      toast({ title: "Added to your cart", description: "Taking you to checkout…", variant: "info" });
      router.push("/checkout");
    } else {
      open();
    }
  };

  return (
    <div className="container-page pb-20">
      <div className="pt-6 sm:pt-8">
        <Breadcrumbs items={[
          { label: "Home", href: "/" },
          { label: "Shop", href: "/shop" },
          ...(category ? [{ label: category.name, href: `/shop?category=${category.slug}` }] : []),
          { label: product.name },
        ]} />
      </div>
      <section className="grid gap-10 pt-6 pb-16 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
        <ProductGallery images={product.images} name={product.name} />
        <div className="flex flex-col">
          {category && <p className="eyebrow">{category.name}</p>}
          <h1 className="mt-3 font-display text-4xl text-balance sm:text-5xl">{product.name}</h1>
          <p className="mt-3 text-sm text-muted">
            By <span className="font-semibold text-text">{product.artisanName ?? "Heritage Loom artisan"}</span>
            {product.artisanVerified && <Badge className="ml-2" tone="success">Verified artisan</Badge>}
          </p>
          {region && <p className="mt-2 flex items-center gap-1.5 text-sm text-muted"><MapPin className="size-4 text-accent" />{region.name}, Bhutan</p>}
          <div className="mt-6 flex items-center justify-between border-y border-border py-5">
            <Price amount={product.price} size="xl" />
            {product.stock === 0 ? <Badge tone="danger">Sold out</Badge> : <Badge tone="success">{product.stock} in stock</Badge>}
          </div>
          <p className="mt-5 text-lg leading-relaxed text-muted">{product.summary}</p>
          {product.stock > 0 && (
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <QuantitySelector value={quantity} onChange={setQuantity} max={product.stock} />
              <Button size="lg" onClick={() => addToCart()}><ShoppingBag className="size-5" />Add to Cart</Button>
              <WishlistButton productId={product.id} productName={product.name} variant="inline" />
              <Button size="lg" variant="dark" onClick={() => addToCart(true)}>Buy Now</Button>
            </div>
          )}
          <p className="mt-6 text-sm text-muted">Payment options: mobile banking (manual verification) or cash on delivery.</p>
        </div>
      </section>

      <section className="grid gap-10 border-t border-border py-14 lg:grid-cols-2">
        <div>
          <p className="eyebrow">Product story</p>
          <h2 className="mt-3 font-display text-3xl">The Story Behind the Craft</h2>
          <p className="mt-5 whitespace-pre-line font-serif text-xl leading-relaxed">{product.story}</p>
        </div>
        <div>
          <p className="eyebrow">Cultural significance</p>
          <h2 className="mt-3 font-display text-3xl">Made with meaning</h2>
          <p className="mt-5 text-lg leading-relaxed text-muted">{product.culturalSignificance}</p>
          <p className="mt-8 eyebrow">Materials &amp; technique</p>
          <p className="mt-2 font-semibold">{product.materials.join(", ")}</p>
          <p className="mt-1 text-muted">{product.technique.name}: {product.technique.description}</p>
        </div>
      </section>

      <section id="reviews" className="border-t border-border bg-surface py-14">
        <p className="eyebrow">Reviews</p>
        <h2 className="mt-3 mb-8 font-display text-3xl">What customers say</h2>
        <Reviews productId={product.id} productName={product.name} initial={[]} rating={product.rating} reviewCount={product.reviewCount} />
      </section>
      {related.length > 0 && (
        <section className="py-14">
          <h2 className="mb-8 font-display text-3xl">More handmade pieces</h2>
          <ProductGrid products={related} columns={4} />
        </section>
      )}
    </div>
  );
}
