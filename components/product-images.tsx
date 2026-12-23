"use client";

import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import type { Product } from "@/lib/types";

const placeholder = "/images/product-placeholder.svg";

export function ProductImage({ product, lazy }: { product: Product; lazy?: boolean }) {
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const src = [product.imageUrl, ...(product.images ?? [])].find(
    url => url && url !== placeholder && !unavailable.includes(url),
  ) ?? placeholder;
  return (
    <img src={src} alt={product.name} loading={lazy ? "lazy" : undefined}
      decoding="async" referrerPolicy="no-referrer"
      onError={src === placeholder ? undefined : () => setUnavailable(prev => [...prev, src])} />
  );
}

export function ProductGallery({ product }: { product: Product }) {
  const [selection, select] = useState("");
  const [failed, setFailed] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const photos = [...new Set([product.imageUrl, ...(product.images ?? [])])]
    .filter(url => url && url !== placeholder && !failed.includes(url));
  const index = Math.max(0, photos.indexOf(selection));
  const current = photos[index] ?? placeholder;
  const multiple = photos.length > 1;

  function choose(i: number) {
    if (!multiple) return;
    const target = (i + photos.length) % photos.length;
    select(photos[target]);
    const item = strip.current?.children[target] as HTMLButtonElement | undefined;
    if (item && strip.current) {
      const rail = strip.current;
      if (item.offsetLeft < rail.scrollLeft) rail.scrollLeft = item.offsetLeft;
      if (item.offsetLeft + item.clientWidth > rail.scrollLeft + rail.clientWidth)
        rail.scrollLeft = item.offsetLeft + item.clientWidth - rail.clientWidth;
    }
  }

  function onKey(event: KeyboardEvent) {
    if (!multiple || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    choose(index + (event.key === "ArrowRight" ? 1 : -1));
  }

  function unavailable(url: string) {
    if (url === placeholder) return;
    if (photos.length === 1) dialog.current?.close();
    setFailed(prev => prev.includes(url) ? prev : [...prev, url]);
  }

  function viewerImage() {
    return <img key={current} src={current} alt={product.name} decoding="async"
      referrerPolicy="no-referrer" onError={() => unavailable(current)} />;
  }

  return (
    <div className="detail-image" role="region" aria-label="Фотографии товара" onKeyDown={onKey}>
      <div className="gallery-heading">
        <span className="eyebrow">{product.brand}</span>
        {multiple && <span className="gallery-position" aria-live="polite">{index + 1} / {photos.length}</span>}
      </div>
      {photos.length ? (
        <button type="button" className="gallery-preview" aria-label="Увеличить фотографию"
          onClick={() => dialog.current?.showModal()}>
          {viewerImage()}
          <span><Expand size={18} aria-hidden="true" /></span>
        </button>
      ) : viewerImage()}
      {multiple && (
        <div className="gallery-strip" ref={strip}>
          {photos.map((url, i) => (
            <button type="button" key={url} aria-label={`Фотография ${i + 1} из ${photos.length}`}
              aria-pressed={i === index} onClick={() => choose(i)}>
              <img src={url} alt="" decoding="async" loading="lazy"
                referrerPolicy="no-referrer" onError={() => unavailable(url)} />
            </button>
          ))}
        </div>
      )}
      <span className="image-caption">
        {product.isDemo ? "Изображение для демонстрационной конфигурации" : photos.length ? product.name : "Фотография пока недоступна"}
      </span>
      <dialog className="gallery-modal" ref={dialog} aria-label="Просмотр фотографий"
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        <div className="gallery-stage">
          <button type="button" className="gallery-close" aria-label="Закрыть фотографии"
            onClick={() => dialog.current?.close()}><X size={25} aria-hidden="true" /></button>
          {multiple && <button type="button" className="gallery-prev" aria-label="Предыдущая фотография"
            onClick={() => choose(index - 1)}><ChevronLeft aria-hidden="true" /></button>}
          {viewerImage()}
          {multiple && <button type="button" className="gallery-next" aria-label="Следующая фотография"
            onClick={() => choose(index + 1)}><ChevronRight aria-hidden="true" /></button>}
          <span aria-live="polite">{multiple ? `${index + 1} / ${photos.length} · ` : ""}{product.name}</span>
        </div>
      </dialog>
    </div>
  );
}
