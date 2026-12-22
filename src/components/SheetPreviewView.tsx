import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Printer,
  Send,
  Upload,
} from 'lucide-react';
import type {
  GeneratedOrder,
  IdPair,
  OrderSendState,
  PrintOrientation,
  PrintSettings,
} from '../types/order';
import {
  formatBytes,
  generateOrderSheets,
  getActivePairs,
  getDownGapLabel,
  getOrientationDescription,
  getOrientationLabel,
  getSideGapLabel,
} from '../utils/printEngine';

interface SheetPreviewViewProps {
  pairs: IdPair[];
  settings: PrintSettings;
  activeOrientation: PrintOrientation;
  sendStates: Record<string, OrderSendState>;
  onOrientationChange: (orientation: PrintOrientation) => void;
  onSettingsChange: (patch: Partial<PrintSettings>) => void;
  onDownloadOrder: (order: GeneratedOrder) => void;
  onSendToTelegram: (order: GeneratedOrder) => void;
  onPrintOrder: (order: GeneratedOrder) => void;
  onLoadSample: () => void;
  onGoToBot: () => void;
}

const ORIENTATIONS: PrintOrientation[] = ['normal', 'reverse', 'flip_reverse'];

export function SheetPreviewView({
  pairs,
  settings,
  activeOrientation,
  sendStates,
  onOrientationChange,
  onSettingsChange,
  onDownloadOrder,
  onSendToTelegram,
  onPrintOrder,
  onLoadSample,
  onGoToBot,
}: SheetPreviewViewProps) {
  const activePairs = getActivePairs(pairs);
  const [previews, setPreviews] = useState<GeneratedOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];

    if (activePairs.length === 0) {
      setPreviews([]);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);

    generateOrderSheets(activePairs, activeOrientation, settings)
      .then((orders) => {
        if (cancelled) {
          orders.forEach((o) => URL.revokeObjectURL(o.blobUrl));
          return;
        }
        orders.forEach((o) => createdUrls.push(o.blobUrl));
        setPreviews(orders);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Preview failed.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [
    pairs.map((p) => `${p.id}:${p.front?.id}:${p.front?.rotation}:${p.back?.id}:${p.back?.rotation}`).join('|'),
    activeOrientation,
    settings.sheetLayout,
    settings.dpi,
    settings.cardWidthCm,
    settings.cardHeightCm,
    settings.sideGapPx,
    settings.downGapLevel,
    settings.topMarginPx,
    settings.format,
    settings.cardBorder,
    settings.cropMarks,
    settings.foldLine,
    settings.fitMode,
    settings.quality,
    settings.reverseStyle,
  ]);

  if (activePairs.length === 0) {
    return (
      <div className="bg-white border border-[#E2E6EC] rounded-xl px-6 py-20 text-center">
        <Upload className="w-8 h-8 text-[#5B6575] mx-auto mb-3" />
        <h1 className="font-display text-xl font-semibold text-[#0F172A]">
          No ID photos to preview
        </h1>
        <p className="text-sm text-[#5B6575] mt-2 max-w-md mx-auto">
          Upload a Front photo, a Back photo, or both inside the Order Bot to inspect the exact {settings.dpi} DPI print sheet before downloading.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onGoToBot}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
          >
            Go to Order Bot
          </button>
          <button
            type="button"
            onClick={onLoadSample}
            className="px-4 py-2 text-sm font-medium text-[#0F172A] bg-[#F1F4F8] hover:bg-[#E2E6EC] rounded-lg transition-colors cursor-pointer"
          >
            Load Sample Pair
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-display text-lg font-semibold text-[#0F172A]">
            Live Print Sheet Preview
          </h1>
          <p className="text-xs text-[#5B6575] mt-1 tabular-nums">
            {getOrientationDescription(activeOrientation, settings.reverseStyle)}
            <span aria-hidden="true"> · </span>
            {settings.cardWidthCm} × {settings.cardHeightCm} cm
            <span aria-hidden="true"> · </span>
            Side: {getSideGapLabel(settings.sideGapPx)}
            <span aria-hidden="true"> · </span>
            Down: {getDownGapLabel(settings.downGapLevel)}
            <span aria-hidden="true"> · </span>
            Top: {settings.topMarginPx}px
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex p-1 bg-[#F1F4F8] rounded-lg">
            {ORIENTATIONS.map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onOrientationChange(mode)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  activeOrientation === mode
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#5B6575] hover:text-[#0F172A]'
                }`}
              >
                {getOrientationLabel(mode)}
              </button>
            ))}
          </div>

          <div className="flex p-1 bg-[#F1F4F8] rounded-lg">
            {(
              [
                { id: 'strip', label: 'Pair Strip' },
                { id: 'a4', label: 'A4 Sheet' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSettingsChange({ sheetLayout: opt.id })}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  settings.sheetLayout === opt.id
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#5B6575] hover:text-[#0F172A]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-xl px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {/* Rendered Sheet(s) */}
      <div className="space-y-6">
        {loading && previews.length === 0 ? (
          <div className="bg-white border border-[#E2E6EC] rounded-xl p-12 text-center text-sm text-[#5B6575]">
            Rendering {settings.dpi} DPI preview...
          </div>
        ) : (
          previews.map((order) => (
            <div
              key={order.id}
              className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-mono text-sm font-semibold text-[#0F172A] truncate">
                    {order.fileName}
                  </p>
                  <p className="text-xs text-[#5B6575] tabular-nums mt-0.5">
                    {order.widthPx} × {order.heightPx} px · {order.dpi} DPI ·{' '}
                    {formatBytes(order.fileSizeBytes)} · {order.idCount} ID
                    {order.idCount > 1 ? 's' : ''}
                    {order.totalPages > 1
                      ? ` · Page ${order.pageNumber} of ${order.totalPages}`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={sendStates[order.id]?.status === 'sending'}
                    onClick={() => onSendToTelegram(order)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                      sendStates[order.id]?.status === 'sent'
                        ? 'bg-[#DCFCE7] text-[#15803D]'
                        : 'bg-[#EFF4FF] text-[#1D4ED8] hover:bg-[#E0EAFE]'
                    }`}
                  >
                    {sendStates[order.id]?.status === 'sent' ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Sent
                      </>
                    ) : sendStates[order.id]?.status === 'sending' ? (
                      'Sending...'
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        Send to Telegram
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onPrintOrder(order)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-[#F1F4F8] hover:bg-[#E2E6EC] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print Sheet
                  </button>
                  <button
                    type="button"
                    onClick={() => onDownloadOrder(order)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download {order.format.toUpperCase()}
                  </button>
                </div>
              </div>
              {sendStates[order.id]?.status === 'error' &&
                sendStates[order.id]?.message && (
                  <div className="px-5 py-2 bg-[#FEF2F2] border-b border-[#FECACA] text-xs text-[#991B1B]">
                    {sendStates[order.id]?.message}
                  </div>
                )}

              <div className="bg-[#E9EDF2] p-6 sm:p-10 flex items-center justify-center overflow-auto">
                <img
                  src={order.blobUrl}
                  alt={`Print preview for ${order.fileName}`}
                  referrerPolicy="no-referrer"
                  className="max-w-full max-h-[68vh] object-contain bg-white shadow-md"
                />
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
