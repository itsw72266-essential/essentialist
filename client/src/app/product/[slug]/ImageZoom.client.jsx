"use client";

import { useRef, useState, useEffect, useCallback, useMemo } from "react";
import Image from "next/image";

export default function ImageZoom({
  src,
  alt,
  width = 800,
  height = 800,
  className = "",
  zoom = 2.4,
  hoverScale = 1.05,
  priority = false,
  loading,
  fetchPriority = "auto",
  sizes = "100vw",
  quality = 80,
  placeholder = "empty",
  blurDataURL,
  decoding = "async",
}) {
  const containerRef = useRef(null);
  const [isActive, setIsActive] = useState(false);
  const [bgPos, setBgPos] = useState("center");
  const [lensRect, setLensRect] = useState({ left: 0, top: 0, size: 0 });
  const [panelSize, setPanelSize] = useState(0);
  const [imgNatural, setImgNatural] = useState({ w: width, h: height });
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const img = new window.Image();
    img.src = src;
    img.onload = () => {
      setImgNatural({
        w: img.naturalWidth || width,
        h: img.naturalHeight || height,
      });
    };
  }, [src, width, height]);

  const handleMove = useCallback(
    (e) => {
      if (!containerRef.current || !isActive) return;
      const rect = containerRef.current.getBoundingClientRect();
      const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
      const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
      const x = ((clientX - rect.left) / rect.width) * 100;
      const y = ((clientY - rect.top) / rect.height) * 100;
      const clamp = (v) => Math.max(0, Math.min(100, v));
      setBgPos(`${clamp(x)}% ${clamp(y)}%`);

      const lensSize = rect.width / zoom;
      const rawLeft = clientX - rect.left - lensSize / 2;
      const rawTop = clientY - rect.top - lensSize / 2;
      setLensRect({
        left: Math.max(0, Math.min(rect.width - lensSize, rawLeft)),
        top: Math.max(0, Math.min(rect.height - lensSize, rawTop)),
        size: lensSize,
      });

      const gap = 24;
      const pageEl = containerRef.current.closest("main") || document.body;
      const pageRight = pageEl.getBoundingClientRect().right;
      const maxAvailable = pageRight - rect.right - gap;
      setPanelSize(Math.max(160, Math.min(rect.width, maxAvailable)));
    },
    [isActive, zoom],
  );

  const onEnter = () => setIsActive(true);
  const onLeave = () => setIsActive(false);

  const onKeyDown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setIsActive((s) => !s);
    }
  };

  /** object-contain-style background size for square viewport */
  const bgSize = useMemo(() => {
    const aspect = imgNatural.w / (imgNatural.h || 1);
    const pct = (zoom * 100).toFixed(2);
    return aspect > 1 ? `${pct}% auto` : `auto ${pct}%`;
  }, [imgNatural.w, imgNatural.h, zoom]);

  const resolvedLoading = loading ?? (priority ? "eager" : "lazy");

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full min-h-0 ${className}`}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onMouseMove={handleMove}
      onTouchStart={() => setIsActive(true)}
      onTouchMove={handleMove}
      onTouchEnd={() => setIsActive(false)}
      onKeyDown={onKeyDown}
      role="img"
      aria-label={alt}
      tabIndex={0}
      style={{
        transform: isActive && isDesktop ? "translateX(-10px)" : "none",
        transition: "transform 160ms ease",
      }}
    >
      <div className="absolute inset-0 overflow-hidden rounded-lg bg-white">
        <div
          className="absolute inset-0 flex items-center justify-center overflow-hidden"
          style={{
            transform: isActive ? `scale(${hoverScale})` : "scale(1)",
            transition: "transform 160ms ease",
          }}
        >
          <Image
            src={src}
            alt={alt}
            width={width}
            height={height}
            className="max-h-full max-w-full h-auto w-auto object-contain"
            priority={priority}
            loading={resolvedLoading}
            fetchPriority={fetchPriority}
            sizes={sizes}
            quality={quality}
            placeholder={placeholder}
            blurDataURL={blurDataURL}
            decoding={decoding}
          />
        </div>
      </div>

      {/* Lens: highlights the region being magnified, on the thumbnail itself */}
      {isActive && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute hidden rounded border-2 border-indigo-300 lg:block"
          style={{
            left: lensRect.left,
            top: lensRect.top,
            width: lensRect.size,
            height: lensRect.size,
            zIndex: 2,
            backgroundColor: "rgba(99, 102, 241, 0.1)",
            backgroundImage:
              "radial-gradient(rgba(99, 102, 241, 0.35) 1px, transparent 1.2px)",
            backgroundSize: "6px 6px",
          }}
        />
      )}

      {/* Side zoom panel: shows the magnified image outside/beside the thumbnail (desktop only) */}
      {isActive && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 z-30 hidden overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl lg:block"
          style={{
            left: "calc(100% + 1.5rem)",
            width: panelSize || "100%",
            height: panelSize || "100%",
            backgroundImage: `url(${src})`,
            backgroundRepeat: "no-repeat",
            backgroundPosition: bgPos,
            backgroundSize: bgSize,
          }}
        />
      )}

      <div
        className="pointer-events-none absolute bottom-2 right-2 hidden rounded-md bg-black/55 px-2 py-1 text-[11px] leading-4 text-white md:block"
        style={{ opacity: isActive ? 0 : 1, transition: "opacity 200ms ease" }}
      >
        Hover or press Enter to zoom
      </div>
    </div>
  );
}
