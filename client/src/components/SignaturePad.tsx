"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import SignaturePadLib from "signature_pad";
import { Button } from "./ui/button";
import { Eraser, Check, PenLine } from "lucide-react";

interface SignaturePadProps {
  onSave: (blob: Blob) => void;
  existingSignatureUrl?: string | null;
  /** Max drawing width in CSS px. The pad still fills a narrower container. */
  maxWidth?: number;
  height?: number;
}

const SignaturePad = ({ onSave, existingSignatureUrl, maxWidth = 900, height = 200 }: SignaturePadProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePadLib | null>(null);
  const [isEmpty, setIsEmpty] = useState(true);
  const [mode, setMode] = useState<"view" | "draw">(existingSignatureUrl ? "view" : "draw");

  /** Resize the backing store to the container while preserving any strokes.
   * Changing canvas.width/height wipes the bitmap AND the ctx transform, so we
   * snapshot the vector stroke data and replay it at the new size. */
  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const pad = padRef.current;
    if (!canvas || !pad) return;

    const container = canvas.parentElement;
    if (!container) return;

    const cssWidth = Math.min(container.clientWidth, maxWidth);
    if (cssWidth <= 0) return;

    const ratio = window.devicePixelRatio || 1;
    const strokes = pad.toData();

    canvas.width = cssWidth * ratio;
    canvas.height = height * ratio;
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext("2d");
    if (ctx) ctx.scale(ratio, ratio);

    pad.clear();
    if (strokes.length > 0) {
      pad.fromData(strokes);
      setIsEmpty(false);
    } else {
      setIsEmpty(true);
    }
  }, [maxWidth, height]);

  useEffect(() => {
    // In "view" mode the canvas isn't mounted — the pad is created when the
    // user switches to "draw", which is why `mode` has to be a dependency.
    if (mode !== "draw") return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const pad = new SignaturePadLib(canvas, {
      backgroundColor: "rgba(255, 255, 255, 0)",
      penColor: "#1a365d",
      minWidth: 1.5,
      maxWidth: 3,
    });

    pad.addEventListener("beginStroke", () => setIsEmpty(false));
    padRef.current = pad;

    resizeCanvas();

    // The container can change width without the window resizing (sidebar
    // collapse, layout shift), so observe the element itself.
    const observer = new ResizeObserver(() => resizeCanvas());
    if (canvas.parentElement) observer.observe(canvas.parentElement);

    return () => {
      observer.disconnect();
      pad.off();
      padRef.current = null;
    };
  }, [mode, resizeCanvas]);

  const handleClear = () => {
    padRef.current?.clear();
    setIsEmpty(true);
  };

  const handleSave = () => {
    if (!padRef.current || padRef.current.isEmpty()) return;

    canvasRef.current?.toBlob((blob: Blob | null) => {
      if (blob) onSave(blob);
    }, "image/png");
  };

  if (mode === "view" && existingSignatureUrl) {
    return (
      <div className="space-y-3">
        <div className="border border-border/50 rounded-xl p-4 bg-card">
          <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 text-emerald-500" />
            Signature on file
          </p>
          <img
            src={existingSignatureUrl}
            alt="Your signature"
            className="max-h-24 mx-auto"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-xl"
          onClick={() => setMode("draw")}
        >
          <PenLine className="w-4 h-4 mr-1.5" />
          Update Signature
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Draw your signature below using your mouse or finger
      </p>
      <div
        className="relative border-2 border-dashed border-border/70 rounded-xl overflow-hidden bg-white dark:bg-zinc-950 touch-none"
        style={{ height }}
      >
        {/* Signing baseline — sits behind the canvas so strokes draw over it */}
        <div className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-dashed border-border/60" />
        <canvas ref={canvasRef} className="relative block" />
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="rounded-xl"
          onClick={handleClear}
          disabled={isEmpty}
        >
          <Eraser className="w-4 h-4 mr-1.5" />
          Clear
        </Button>
        <Button
          type="button"
          size="sm"
          className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700"
          onClick={handleSave}
          disabled={isEmpty}
        >
          <Check className="w-4 h-4 mr-1.5" />
          Save Signature
        </Button>
      </div>
    </div>
  );
};

export default SignaturePad;
