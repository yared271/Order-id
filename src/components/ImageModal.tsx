import { useEffect } from 'react';
import { Check, Download, Printer, Send, X } from 'lucide-react';
import type { GeneratedOrder, OrderSendState } from '../types/order';
import { formatBytes, getOrientationLabel } from '../utils/printEngine';

interface ImageModalProps {
  src: string;
  title: string;
  subtitle?: string;
  order?: GeneratedOrder;
  sendState?: OrderSendState;
  onClose: () => void;
  onDownload?: (order: GeneratedOrder) => void;
  onSendToTelegram?: (order: GeneratedOrder) => void;
  onPrint?: (order: GeneratedOrder) => void;
}

export function ImageModal({
  src,
  title,
  subtitle,
  order,
  sendState,
  onClose,
  onDownload,
  onSendToTelegram,
  onPrint,
}: ImageModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#0F172A]/80 backdrop-blur-xs flex items-center justify-center p-4 sm:p-8"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl bg-white rounded-xl overflow-hidden shadow-2xl border border-[#E2E6EC] flex flex-col max-h-[90vh]"
      >
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#E2E6EC]">
          <div className="min-w-0">
            <h2 className="font-mono text-sm font-semibold text-[#0F172A] truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-[#5B6575] tabular-nums mt-0.5 truncate">
                {subtitle}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {order && onSendToTelegram && (
              <button
                type="button"
                disabled={sendState?.status === 'sending'}
                onClick={() => onSendToTelegram(order)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  sendState?.status === 'sent'
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#EFF4FF] text-[#1D4ED8] hover:bg-[#E0EAFE]'
                }`}
              >
                {sendState?.status === 'sent' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Sent
                  </>
                ) : sendState?.status === 'sending' ? (
                  'Sending...'
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    Send to Telegram
                  </>
                )}
              </button>
            )}
            {order && onPrint && (
              <button
                type="button"
                onClick={() => onPrint(order)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F172A] bg-[#F1F4F8] hover:bg-[#E2E6EC] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
            )}
            {order && onDownload && (
              <button
                type="button"
                onClick={() => onDownload(order)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download {order.format.toUpperCase()}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-2 text-[#5B6575] hover:text-[#0F172A] hover:bg-[#F1F4F8] rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-[#E9EDF2] p-4 sm:p-8 flex items-center justify-center">
          <img
            src={src}
            alt={title}
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[68vh] object-contain bg-white shadow-md rounded"
          />
        </div>

        {order && (
          <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[#E2E6EC] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5B6575] tabular-nums">
            <span>{getOrientationLabel(order.orientation)}</span>
            <span aria-hidden="true">·</span>
            <span>{order.dpi} DPI</span>
            <span aria-hidden="true">·</span>
            <span>
              {order.widthPx} × {order.heightPx} px
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatBytes(order.fileSizeBytes)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {order.idCount} ID{order.idCount > 1 ? 's' : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
