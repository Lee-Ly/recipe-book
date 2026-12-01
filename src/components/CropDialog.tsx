"use client";

/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";
import { canvasToFile } from "@/lib/browser-image";
import { btnGhost, btnPrimary } from "./ui";

/** The recipe page shows photos 16:9, so the crop frame has that shape. */
const RATIO = 16 / 9;

/** Drag the photo and zoom to choose the part to keep. */
export default function CropDialog({ src, onDone, onCancel }: { src: string; onDone: (file: File) => void; onCancel: () => void }) {
  const frame = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  // The centre of the kept part, as a fraction of the photo.
  const [centre, setCentre] = useState({ x: 0.5, y: 0.5 });
  const [error, setError] = useState("");

  // The kept rectangle, in photo pixels.
  const cropW = size ? Math.min(size.w, size.h * RATIO) / zoom : 1;
  const cropH = cropW / RATIO;
  const clamp = (v: number, half: number) => Math.min(1 - half, Math.max(half, v));
  const cx = size ? clamp(centre.x, cropW / 2 / size.w) : 0.5;
  const cy = size ? clamp(centre.y, cropH / 2 / size.h) : 0.5;

  function move(e: React.PointerEvent) {
    if (!drag.current || !size || !frame.current) return;
    const perPixel = cropW / frame.current.clientWidth;
    const dx = (e.clientX - drag.current.x) * perPixel;
    const dy = (e.clientY - drag.current.y) * perPixel;
    drag.current = { x: e.clientX, y: e.clientY };
    setCentre({ x: cx - dx / size.w, y: cy - dy / size.h });
  }

  async function crop() {
    if (!size || !img.current) return;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(Math.min(1600, cropW));
      canvas.height = Math.round(canvas.width / RATIO);
      canvas.getContext("2d")!.drawImage(img.current, cx * size.w - cropW / 2, cy * size.h - cropH / 2, cropW, cropH, 0, 0, canvas.width, canvas.height);
      onDone(await canvasToFile(canvas));
    } catch {
      setError("Couldn't crop this photo.");
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-5">
      <div role="dialog" aria-modal="true" aria-label="Crop photo" className="w-full max-w-md space-y-3 rounded-2xl bg-card p-4 shadow-xl">
        <h2 className="text-base font-bold">Crop photo</h2>
        <div
          ref={frame}
          className="relative aspect-video w-full cursor-move touch-none select-none overflow-hidden rounded-xl bg-accent-soft"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerMove={move}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <img
            ref={img}
            src={src}
            alt=""
            draggable={false}
            onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            onError={() => setError("Couldn't load this photo.")}
            className="absolute max-w-none"
            style={
              size
                ? { width: `${(size.w / cropW) * 100}%`, left: `${50 - ((cx * size.w) / cropW) * 100}%`, top: `${50 - ((cy * size.h) / cropH) * 100}%` }
                : { visibility: "hidden" }
            }
          />
        </div>
        <label className="flex items-center gap-3 text-xs font-bold">
          Zoom
          <input type="range" min="1" max="4" step="0.01" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full accent-accent" />
        </label>
        <p className="text-[12px] text-muted">Drag the photo to move it.</p>
        {error && (
          <p role="alert" className="text-xs font-semibold text-red-600">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className={`${btnGhost} flex-1`}>
            Cancel
          </button>
          <button type="button" onClick={crop} disabled={!size} className={`${btnPrimary} flex-1`}>
            Use this crop
          </button>
        </div>
      </div>
    </div>
  );
}
