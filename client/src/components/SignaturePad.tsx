"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import SignaturePadLib from "signature_pad";
import { Button } from "./ui/button";
import { Eraser, Check, PenLine } from "lucide-react";

interface SignaturePadProps {
  onSave: (blob: Blob) => void;
  existingSignatureUrl?: string | null;
  width?: number;
  height?: number;
}

const SignaturePad = ({ onSave, existingSignatureUrl, width = 400, height = 200 }: SignaturePadProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePadLib | null>(null);
  const [isEmpty, setIsEmpty] = useState(true);
  const [mode, setMode] = useState<"view" | "draw">(existingSignatureUrl ? "view" : "draw");

  const resizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !padRef.current) return;

    const container = canvas.parentElement;
    if (!container) return;

    const ratio = window.devicePixelRatio || 1;
    const containerWidth = container.clientWidth;
    const canvasWidth = Math.min(containerWidth, width);
    const canvasHeight = height;

    canvas.width = canvasWidth * ratio;
    canvas.height = canvasHeight * ratio;
    canvas.style.width = `${canvasWidth}px`;
    canvas.style.height = `${canvasHeight}px`;

    const ctx = canvas.getContext("2d");
    if (ctx) ctx.scale(ratio, ratio);

    padRef.current.clear();
    setIsEmpty(true);
  }, [width, height]);

  useEffect(() => {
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
    window.addEventListener("resize", resizeCanvas);

    return () => {
      pad.off();
      window.removeEventListener("resize", resizeCanvas);
    };
  }, [resizeCanvas]);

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
      <div className="border-2 border-dashed border-border/70 rounded-xl overflow-hidden bg-white dark:bg-zinc-950 touch-none">
        <canvas ref={canvasRef} />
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
