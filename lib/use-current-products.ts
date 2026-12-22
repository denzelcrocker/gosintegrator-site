"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "./api";
import { isAvailable, type Product } from "./types";

export function useCurrentProducts(saved: Product[]) {
  const ids = saved.map((product) => product.id).join(",");
  const [result, setResult] = useState<{
    ids: string;
    current: Map<string, Product & { price: number }>;
    unavailable: Set<string>;
  } | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!ids) {
      setResult(null);
      return;
    }
    const controller = new AbortController();
    const productIds = ids.split(",");
    async function refresh() {
      const current = new Map<string, Product & { price: number }>();
      const unavailable = new Set<string>();
      for (let offset = 0; offset < productIds.length; offset += 4) {
        const batch = productIds.slice(offset, offset + 4);
        const results = await Promise.allSettled(
          batch.map((id) =>
            api<Product>(`/catalog/products/${encodeURIComponent(id)}`, {
              signal: controller.signal,
            }),
          ),
        );
        if (controller.signal.aborted) return;
        results.forEach((response, i) => {
          const id = batch[i];
          if (response.status === "fulfilled" && response.value?.id === id) {
            if (isAvailable(response.value)) current.set(id, response.value);
            else unavailable.add(id);
          } else if (response.status === "rejected" &&
            response.reason instanceof ApiError && response.reason.status === 404) {
            unavailable.add(id);
          }
        });
      }
      setResult({ ids, current, unavailable });
    }
    void refresh();
    return () => controller.abort();
  }, [ids, revision]);

  // A local snapshot cannot confirm that today's price or stock is still valid.
  const snapshot = result?.ids === ids ? result : null;
  const loading = !!ids && !snapshot;
  const products = saved.flatMap((p) => snapshot?.current.get(p.id) ?? []);
  const unavailable = saved.filter((p) => snapshot?.unavailable.has(p.id));
  const error = !loading && products.length + unavailable.length < saved.length
    ? "Не удалось проверить цену и наличие некоторых товаров."
    : "";
  function retry() {
    setResult(null);
    setRevision((n) => n + 1);
  }
  return { products, unavailable, loading, error, retry };
}
