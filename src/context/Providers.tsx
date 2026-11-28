"use client";

import { AuthProvider } from "./AuthContext";
import { CartProvider } from "./CartContext";
import { OrdersProvider } from "./OrdersContext";
import { ProductSubmissionsProvider } from "./ProductSubmissionsContext";
import { PublishedProductsProvider } from "./PublishedProductsContext";
import { ToastProvider } from "./ToastContext";
import { WishlistProvider } from "./WishlistContext";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <AuthProvider>
        <PublishedProductsProvider>
          <OrdersProvider>
            <ProductSubmissionsProvider>
              <WishlistProvider>
                <CartProvider>{children}</CartProvider>
              </WishlistProvider>
            </ProductSubmissionsProvider>
          </OrdersProvider>
        </PublishedProductsProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
