import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Button } from "@/components/ui/button";
import { Camera, CameraOff } from "lucide-react";

interface QrScannerCameraProps {
  onScan: (code: string) => void;
  disabled?: boolean;
}

export function QrScannerCamera({ onScan, disabled }: QrScannerCameraProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ code: string; ts: number }>({ code: "", ts: 0 });

  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access is not supported in this browser. Use manual token scan/entry below.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setScanning(true);

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute("playsinline", "true");
          videoRef.current.play().catch(() => {});
          tick();
        }
      });
    } catch (err: any) {
      setCameraError(err?.message || "Unable to access camera. Check permissions or use manual entry.");
      stopCamera();
    }
  };

  const tick = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.height = video.videoHeight;
      canvas.width = video.videoWidth;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: "dontInvert",
        });
        if (code?.data) {
          const now = Date.now();
          if (
            code.data !== lastScannedRef.current.code ||
            now - lastScannedRef.current.ts > 2500
          ) {
            lastScannedRef.current = { code: code.data, ts: now };
            onScan(code.data.trim());
          }
        }
      }
    }
    rafRef.current = requestAnimationFrame(tick);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          {scanning ? "Point camera at participant's QR Food Pass" : "Live Camera QR Scanner"}
        </span>
        {scanning ? (
          <Button type="button" size="sm" variant="outline" onClick={stopCamera} className="rounded-xl gap-1.5 text-xs">
            <CameraOff className="h-3.5 w-3.5" /> Stop Camera
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            disabled={disabled}
            onClick={startCamera}
            className="rounded-xl gap-1.5 text-xs bg-gradient-to-r from-primary to-neon-blue text-primary-foreground"
          >
            <Camera className="h-3.5 w-3.5" /> Start Camera Scanner
          </Button>
        )}
      </div>

      {cameraError && (
        <p className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-xl p-2.5">
          {cameraError}
        </p>
      )}

      {scanning && (
        <div className="relative rounded-xl overflow-hidden border border-primary/40 bg-black/80 max-w-sm mx-auto">
          <video ref={videoRef} className="w-full h-56 object-cover" muted playsInline />
          <div className="absolute inset-0 border-2 border-primary/50 m-8 rounded-xl pointer-events-none" />
          <canvas ref={canvasRef} className="hidden" />
        </div>
      )}
    </div>
  );
}
