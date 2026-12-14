"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Status = "idle" | "starting" | "scanning" | "error";

/**
 * Camera QR scanner for student cards. Uses the native BarcodeDetector when
 * the browser has it and falls back to the bundled jsQR decoder otherwise.
 * The decoded text is handed to onCode, which treats it exactly like a card
 * code typed into the manual field.
 */
export default function CardScanner({
  onCode,
  onClose,
}: {
  onCode: (code: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const lastRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const detectorRef = useRef<unknown>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState<string | null>(null);

  const stop = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const emit = useCallback(
    (code: string) => {
      const clean = code.trim();
      if (!clean) return;
      const now = Date.now();
      if (lastRef.current.code === clean && now - lastRef.current.at < 3000) return;
      lastRef.current = { code: clean, at: now };
      onCode(clean);
    },
    [onCode],
  );

  const getDetector = useCallback(async () => {
    if (detectorRef.current !== null) return detectorRef.current;
    const Native = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => { detect: (source: CanvasImageSource) => Promise<{ rawValue?: string }[]> } }).BarcodeDetector;
    if (Native) {
      try {
        const formats = await (Native as unknown as { getSupportedFormats?: () => Promise<string[]> }).getSupportedFormats?.();
        if (!formats || formats.includes("qr_code")) {
          detectorRef.current = new Native({ formats: ["qr_code"] });
          return detectorRef.current;
        }
      } catch {
        // fall through to jsQR
      }
    }
    detectorRef.current = false;
    return detectorRef.current;
  }, []);

  const start = useCallback(async () => {
    setStatus("starting");
    setMessage(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("المتصفح ده مش بيدعم الكاميرا. استخدم خانة الكود تحت.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error("مش قادر أفتح الكاميرا.");
      video.srcObject = stream;
      await video.play();
      setStatus("scanning");

      const detector = await getDetector();
      const tick = async () => {
        if (!streamRef.current) return;
        try {
          const element = videoRef.current;
          const canvas = canvasRef.current;
          if (element && canvas && element.readyState >= 2 && element.videoWidth > 0) {
            if (detector) {
              const found = await (detector as { detect: (source: CanvasImageSource) => Promise<{ rawValue?: string }[]> }).detect(element);
              if (found?.length) emit(String(found[0].rawValue ?? ""));
            } else {
              canvas.width = element.videoWidth;
              canvas.height = element.videoHeight;
              const context = canvas.getContext("2d", { willReadFrequently: true });
              if (context) {
                context.drawImage(element, 0, 0, canvas.width, canvas.height);
                const image = context.getImageData(0, 0, canvas.width, canvas.height);
                const { default: jsQR } = await import("jsqr");
                const result = jsQR(image.data, image.width, image.height, {
                  inversionAttempts: "dontInvert",
                });
                if (result?.data) emit(result.data);
              }
            }
          }
        } catch {
          // keep scanning; a single bad frame is not fatal
        }
        frameRef.current = requestAnimationFrame(tick);
      };
      frameRef.current = requestAnimationFrame(tick);
    } catch (error) {
      const name = (error as { name?: string }).name;
      setStatus("error");
      setMessage(
        name === "NotAllowedError"
          ? "محتاج إذن الكاميرا. من إعدادات المتصفح اسمح للموقع ده بالكاميرا وجرب تاني."
          : name === "NotFoundError"
            ? "مفيش كاميرا متاحة على الجهاز ده."
            : (error as Error).message || "مش قادر أشغل الكاميرا.",
      );
    }
  }, [emit, getDetector]);

  function close() {
    stop();
    onClose();
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-bold text-slate-800">مسح الكارت بالكاميرا</div>
        <button type="button" onClick={close} className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600">
          إغلاق
        </button>
      </div>

      <div className="mt-3 overflow-hidden rounded-xl bg-slate-900">
        <video ref={videoRef} playsInline muted className="aspect-video w-full object-cover" />
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {status === "idle" ? (
        <button
          type="button"
          onClick={start}
          className="mt-3 w-full rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
        >
          افتح الكاميرا
        </button>
      ) : null}

      {status === "starting" ? <p className="mt-3 text-sm text-slate-500">بيفتح الكاميرا...</p> : null}
      {status === "scanning" ? (
        <p className="mt-3 text-sm text-slate-600">وجّه الكاميرا ناحية كارت الطالب. أول كود يظهر هيتسجل على طول.</p>
      ) : null}
      {message ? <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{message}</p> : null}
    </div>
  );
}
