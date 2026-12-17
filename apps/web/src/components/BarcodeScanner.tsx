import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/browser';
import { Camera, CameraOff, ScanBarcode } from 'lucide-react';
import { playScanFeedback } from '../lib/feedback';

interface BarcodeScannerProps {
  onDetected: (code: string) => void;
  sampleCodes?: Array<{ label: string; code: string }>;
}

/**
 * Supports BOTH:
 * 1. Live phone/tablet camera scanning via @zxing/browser (ITF-14, EAN-13, QR, Code128)
 * 2. Hardware laser scanners acting as keyboard-wedge (suffix Enter)
 * 3. One-tap test barcodes for desk testing without a physical carton
 */
export const BarcodeScanner: React.FC<BarcodeScannerProps> = ({ onDetected, sampleCodes = [] }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const emitCode = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    const now = Date.now();
    if (lastScanRef.current.code === cleaned && now - lastScanRef.current.at < 1500) return;
    lastScanRef.current = { code: cleaned, at: now };
    playScanFeedback('success');
    onDetected(cleaned);
  };

  useEffect(() => {
    if (!cameraActive || !videoRef.current) return;
    let controls: { stop: () => void } | null = null;
    const reader = new BrowserMultiFormatReader();

    reader
      .decodeFromVideoDevice(undefined, videoRef.current, (result) => {
        if (result) {
          emitCode(result.getText());
        }
      })
      .then((ctrl) => {
        controls = ctrl;
        setCameraError(null);
      })
      .catch(() => {
        setCameraError('Camera unavailable (HTTPS or permission needed). Use manual/wedge scan below.');
        setCameraActive(false);
      });

    return () => {
      try {
        controls?.stop();
      } catch {
        // ignore cleanup error
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraActive]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    emitCode(manualInput);
    setManualInput('');
  };

  return (
    <div className="stack-sm">
      <div className="camera-viewfinder">
        {cameraActive ? (
          <>
            <video
              ref={videoRef}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              muted
              playsInline
            />
            <div className="camera-reticle" />
          </>
        ) : (
          <div style={{ textAlign: 'center', color: '#E2E8F0', padding: 20 }}>
            <ScanBarcode size={42} style={{ marginBottom: 8, opacity: 0.9 }} />
            <div style={{ fontWeight: 600, fontSize: 15 }}>Camera Barcode & QR Scanner</div>
            <div style={{ fontSize: 12, opacity: 0.75, marginTop: 4 }}>
              Reads Basilur ITF-14 carton barcodes, LPN stickers, and FG QR codes
            </div>
            <button
              type="button"
              className="btn btn-primary"
              style={{ marginTop: 14 }}
              onClick={() => setCameraActive(true)}
            >
              <Camera size={16} />
              <span>Start Camera</span>
            </button>
          </div>
        )}
        {cameraActive && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ position: 'absolute', bottom: 10, right: 10 }}
            onClick={() => setCameraActive(false)}
          >
            <CameraOff size={14} />
            <span>Stop</span>
          </button>
        )}
      </div>

      {cameraError && <div className="badge badge-warning">{cameraError}</div>}

      {/* Hardware Scanner Wedge / Manual Barcode Input */}
      <form onSubmit={handleManualSubmit} className="row" style={{ gap: 8 }}>
        <input
          className="input mono-code"
          placeholder="Scan with laser scanner or type barcode / item code..."
          value={manualInput}
          onChange={(e) => setManualInput(e.target.value)}
        />
        <button type="submit" className="btn btn-primary">
          Lookup
        </button>
      </form>

      {sampleCodes.length > 0 && (
        <div className="row-wrap">
          <span className="text-xs text-muted">Quick Basilur samples:</span>
          {sampleCodes.map((s) => (
            <button
              key={s.code}
              type="button"
              className="chip"
              onClick={() => emitCode(s.code)}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
