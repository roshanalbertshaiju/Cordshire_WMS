import React, { useMemo } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
}

/**
 * Renders a real, scannable ISO/IEC 18004 QR code SVG using the `qrcode` library.
 * Includes a crisp quiet zone for reliable scanning on printed A4 sheets and labels.
 */
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({ value, size = 84, className = '' }) => {
  const { modules, moduleCount } = useMemo(() => {
    const safeValue = value?.trim() || 'ASSET';
    try {
      const qr = QRCode.create(safeValue, { errorCorrectionLevel: 'M' });
      const count = qr.modules.size;
      const data = qr.modules.data;
      const coords: Array<{ r: number; c: number }> = [];
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (data[r * count + c]) {
            coords.push({ r, c });
          }
        }
      }
      return { modules: coords, moduleCount: count };
    } catch {
      return { modules: [], moduleCount: 21 };
    }
  }, [value]);

  const quietZone = 2;
  const viewSize = moduleCount + quietZone * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      className={`bg-white rounded border border-slate-200 shrink-0 ${className}`}
      role="img"
      aria-label={`QR ${value}`}
      shapeRendering="crispEdges"
    >
      <rect width={viewSize} height={viewSize} fill="#ffffff" />
      {modules.map(({ r, c }) => (
        <rect
          key={`${r}-${c}`}
          x={c + quietZone}
          y={r + quietZone}
          width={1}
          height={1}
          fill="#0f172a"
        />
      ))}
    </svg>
  );
};

export default QrCodeSvg;
