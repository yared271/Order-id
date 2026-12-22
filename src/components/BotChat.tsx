import { useEffect, useRef, useState } from 'react';
import type { DragEvent, FormEvent } from 'react';
import {
  ArrowLeftRight,
  Check,
  ClipboardList,
  Download,
  FileText,
  FlipHorizontal2,
  Maximize2,
  Paperclip,
  Printer,
  RotateCcw,
  Ruler,
  Save,
  Send,
  Settings,
  SkipForward,
  Upload,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  GeneratedOrder,
  OrderSendState,
  PrintOrientation,
  PrintSettings,
  UploadTargetSide,
} from '../types/order';
import {
  cycleDownGap,
  cycleSideGap,
  cycleTopMargin,
  formatBytes,
  formatClock,
  getDownGapLabel,
  getOrientationLabel,
  getSideGapLabel,
  SIZE_PRESETS,
} from '../utils/printEngine';

interface BotChatProps {
  messages: ChatMessage[];
  waitingFor: 'front' | 'back';
  nextPairNumber: number;
  activePairCount: number;
  isGenerating: boolean;
  settings: PrintSettings;
  telegramConfigured: boolean;
  sendStates: Record<string, OrderSendState>;
  onUploadFiles: (files: FileList | File[], targetSide?: UploadTargetSide) => void;
  onSwitchPhotoSide: (pairId: string, currentSide: 'front' | 'back') => void;
  onSelectOrientation: (orientation: PrintOrientation) => void;
  onSettingsChange: (patch: Partial<PrintSettings>) => void;
  onSaveSettings: () => void;
  onCloseSettingsMessage: (messageId: string) => void;
  onOpenSettingsPanel: () => void;
  onShowStatus: () => void;
  onNextId: () => void;
  onShowPrintOptions: () => void;
  onStart: () => void;
  onReset: () => void;
  onCommand: (text: string) => void;
  onLoadSample: () => void;
  onDownloadOrder: (order: GeneratedOrder) => void;
  onSendToTelegram: (order: GeneratedOrder) => void;
  onPrintOrder: (order: GeneratedOrder) => void;
  onInspectImage: (
    src: string,
    title: string,
    subtitle?: string,
    order?: GeneratedOrder
  ) => void;
}

export function BotChat({
  messages,
  waitingFor,
  nextPairNumber,
  activePairCount,
  isGenerating,
  settings,
  telegramConfigured,
  sendStates,
  onUploadFiles,
  onSwitchPhotoSide,
  onSelectOrientation,
  onSettingsChange,
  onSaveSettings,
  onCloseSettingsMessage,
  onOpenSettingsPanel,
  onShowStatus,
  onNextId,
  onShowPrintOptions,
  onStart,
  onReset,
  onCommand,
  onLoadSample,
  onDownloadOrder,
  onSendToTelegram,
  onPrintOrder,
  onInspectImage,
}: BotChatProps) {
  const [inputText, setInputText] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [pendingUploadSide, setPendingUploadSide] = useState<UploadTargetSide>('auto');
  const [showSizeEditorMsgId, setShowSizeEditorMsgId] = useState<string | null>(null);
  const [draftW, setDraftW] = useState(String(settings.cardWidthCm));
  const [draftH, setDraftH] = useState(String(settings.cardHeightCm));
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraftW(String(settings.cardWidthCm));
    setDraftH(String(settings.cardHeightCm));
  }, [settings.cardWidthCm, settings.cardHeightCm]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [messages.length, isGenerating, showSizeEditorMsgId]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;
    onCommand(trimmed);
    setInputText('');
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files, 'auto');
    }
  };

  const openPicker = (side: UploadTargetSide) => {
    setPendingUploadSide(side);
    fileInputRef.current?.click();
  };

  const applyCustomSize = () => {
    const w = Number.parseFloat(draftW);
    const h = Number.parseFloat(draftH);
    if (Number.isFinite(w) && w >= 4 && w <= 20 && Number.isFinite(h) && h >= 3 && h <= 20) {
      onSettingsChange({
        cardWidthCm: Number(w.toFixed(2)),
        cardHeightCm: Number(h.toFixed(2)),
        layoutMode: 'custom',
      });
      setShowSizeEditorMsgId(null);
    }
  };

  return (
    <section
      aria-label="ID Order Bot conversation"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex flex-col bg-white border border-[#E2E6EC] rounded-xl overflow-hidden min-h-[640px] lg:h-[calc(100vh-112px)]"
    >
      {/* Hidden file input supporting single or batch images */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onUploadFiles(e.target.files, pendingUploadSide);
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* Drag-and-drop overlay */}
      {isDragging && (
        <div className="absolute inset-0 z-20 bg-[#1D4ED8]/10 backdrop-blur-[1px] border-2 border-dashed border-[#1D4ED8] rounded-xl flex items-center justify-center p-6 pointer-events-none">
          <div className="bg-white rounded-xl px-6 py-5 shadow-lg text-center border border-[#E2E6EC]">
            <Upload className="w-7 h-7 text-[#1D4ED8] mx-auto mb-2" />
            <p className="text-sm font-semibold text-[#0F172A]">
              Drop ID photos here
            </p>
            <p className="text-xs text-[#5B6575] mt-1">
              Front only, Back only, or Front + Back in any order
            </p>
          </div>
        </div>
      )}

      {/* Bot Header */}
      <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#E2E6EC] bg-white shrink-0">
        <div className="min-w-0">
          <h1 className="font-display text-base font-semibold text-[#0F172A] truncate">
            ID Order Assistant
          </h1>
          <p className="text-xs text-[#5B6575] tabular-nums truncate">
            ID #{nextPairNumber} ({waitingFor === 'front' ? 'Front or Back' : 'Back or Print'})
            <span aria-hidden="true"> · </span>
            {settings.cardWidthCm} × {settings.cardHeightCm} cm
            <span aria-hidden="true"> · </span>
            {settings.format.toUpperCase()} ({settings.dpi} DPI)
            {activePairCount > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                {activePairCount} ready
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onLoadSample}
          className="px-3 py-1.5 text-xs font-medium text-[#1D4ED8] bg-[#EFF4FF] hover:bg-[#E0EAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Try Sample ID
        </button>
      </div>

      {/* Message stream */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto thin-scroll px-4 sm:px-5 py-5 space-y-4 bg-[#F8FAFC]"
      >
        {messages.map((msg) => {
          const isUser = msg.sender === 'user';

          if (msg.kind === 'photo_front' || msg.kind === 'photo_back') {
            const side = msg.cardSide;
            if (!side) return null;
            const sideLabel = msg.kind === 'photo_front' ? 'Front' : 'Back';
            const sideKey = msg.pairSide ?? (msg.kind === 'photo_front' ? 'front' : 'back');

            return (
              <div key={msg.id} className="flex flex-col items-end gap-1.5">
                <div className="max-w-[85%] sm:max-w-[340px] bg-[#1D4ED8] text-white rounded-2xl rounded-tr-sm overflow-hidden shadow-xs">
                  <button
                    type="button"
                    onClick={() =>
                      onInspectImage(
                        side.dataUrl,
                        `${sideLabel} #${msg.pairIndex ?? 1} — ${side.fileName}`,
                        `${side.width} × ${side.height} px · ${formatBytes(side.fileSizeBytes)}`
                      )
                    }
                    className="relative block w-full bg-[#0F172A]/10 cursor-pointer group"
                  >
                    <img
                      src={side.dataUrl}
                      alt={`${sideLabel} ID`}
                      referrerPolicy="no-referrer"
                      className="w-full h-44 object-cover block"
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#0F172A]/70 text-white text-[11px] font-mono tabular-nums">
                      {formatBytes(side.fileSizeBytes)}
                    </span>
                    <span className="absolute inset-0 bg-[#0F172A]/0 group-hover:bg-[#0F172A]/25 transition-colors flex items-center justify-center">
                      <Maximize2 className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                    </span>
                  </button>
                  <div className="px-3.5 py-2 flex items-center justify-between gap-4 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Check className="w-3.5 h-3.5" />
                      {sideLabel} ({msg.pairIndex ?? 1}/{msg.totalPairs ?? 1})
                    </span>
                    <span className="text-white/75 tabular-nums">
                      {formatClock(msg.timestamp)}
                    </span>
                  </div>
                </div>

                {msg.pairId && msg.showSideActions && (
                  <button
                    type="button"
                    onClick={() => onSwitchPhotoSide(msg.pairId!, sideKey)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[#5B6575] hover:text-[#0F172A] bg-white border border-[#E2E6EC] rounded-md transition-colors cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    Switch to {sideKey === 'front' ? 'Back' : 'Front'}
                  </button>
                )}
              </div>
            );
          }

          if (msg.kind === 'settings_panel') {
            const isSizeOpen = showSizeEditorMsgId === msg.id;
            return (
              <div key={msg.id} className="flex justify-start">
                <div className="w-full max-w-[440px]">
                  <div className="bg-white border border-[#E2E6EC] rounded-2xl rounded-tl-sm px-4 py-3.5 text-sm text-[#0F172A]">
                    <p className="font-semibold flex items-center gap-1.5">
                      <Settings className="w-4 h-4 text-[#1D4ED8]" />
                      Layout Settings (Auto-Saved)
                    </p>
                    <div className="mt-2.5 space-y-1 text-xs font-mono text-[#0F172A] tabular-nums">
                      <p>Mode: {settings.layoutMode.toUpperCase()}</p>
                      <p>
                        Size: {settings.cardWidthCm} x {settings.cardHeightCm} cm
                      </p>
                      <p>Gap (Sides): {getSideGapLabel(settings.sideGapPx)}</p>
                      <p>Gap (Down): {getDownGapLabel(settings.downGapLevel)}</p>
                      <p>Margin Top: {settings.topMarginPx}px</p>
                      <p>
                        Format: {settings.format.toUpperCase()} ({settings.dpi} DPI)
                      </p>
                    </div>
                    <p className="text-[11px] text-[#5B6575] mt-2 text-right tabular-nums">
                      {formatClock(msg.timestamp)}
                    </p>
                  </div>

                  {/* Every Settings control button from reference screenshot */}
                  <div className="mt-2 space-y-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onSettingsChange({
                          layoutMode:
                            settings.layoutMode === 'default'
                              ? 'custom'
                              : 'default',
                          ...(settings.layoutMode === 'custom'
                            ? {
                                cardWidthCm: 8.95,
                                cardHeightCm: 5.7,
                                sideGapPx: 54,
                                downGapLevel: 4,
                                topMarginPx: 15,
                                format: 'jpg',
                              }
                            : {}),
                        })
                      }
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F172A] bg-white hover:bg-[#EFF4FF] border border-[#CBD5E1] rounded-lg transition-colors cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                      Mode: {settings.layoutMode === 'default' ? 'Default' : 'Custom'}
                    </button>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setShowSizeEditorMsgId(isSizeOpen ? null : msg.id)
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F172A] bg-white hover:bg-[#EFF4FF] border border-[#CBD5E1] rounded-lg transition-colors cursor-pointer"
                      >
                        <Ruler className="w-3.5 h-3.5" />
                        Set Size (W × H)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSettingsChange({
                            downGapLevel: cycleDownGap(settings.downGapLevel),
                            layoutMode: 'custom',
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F172A] bg-white hover:bg-[#EFF4FF] border border-[#CBD5E1] rounded-lg transition-colors cursor-pointer"
                      >
                        Down Gap (1-4): L{settings.downGapLevel}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onSettingsChange({
                            sideGapPx: cycleSideGap(settings.sideGapPx),
                            layoutMode: 'custom',
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F172A] bg-white hover:bg-[#EFF4FF] border border-[#CBD5E1] rounded-lg transition-colors cursor-pointer"
                      >
                        Side Gap: {settings.sideGapPx}px
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSettingsChange({
                            topMarginPx: cycleTopMargin(settings.topMarginPx),
                            layoutMode: 'custom',
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F172A] bg-white hover:bg-[#EFF4FF] border border-[#CBD5E1] rounded-lg transition-colors cursor-pointer"
                      >
                        Top Margin: {settings.topMarginPx}px
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onSettingsChange({
                            format: settings.format === 'jpg' ? 'png' : 'jpg',
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F172A] bg-white hover:bg-[#EFF4FF] border border-[#CBD5E1] rounded-lg transition-colors cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Format: {settings.format.toUpperCase()}
                      </button>
                      <button
                        type="button"
                        onClick={onSaveSettings}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save current size
                      </button>
                    </div>

                    {isSizeOpen && (
                      <div className="bg-white border border-[#CBD5E1] rounded-lg p-3 space-y-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {SIZE_PRESETS.map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                onSettingsChange({
                                  cardWidthCm: preset.wCm,
                                  cardHeightCm: preset.hCm,
                                  layoutMode: 'custom',
                                });
                                setShowSizeEditorMsgId(null);
                              }}
                              className="px-2.5 py-1 text-[11px] font-medium text-[#0F172A] bg-[#F1F4F8] hover:bg-[#E0EAFE] hover:text-[#1D4ED8] rounded-md transition-colors cursor-pointer"
                            >
                              {preset.wCm} × {preset.hCm} cm
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            step="0.01"
                            min="4"
                            max="20"
                            value={draftW}
                            onChange={(e) => setDraftW(e.target.value)}
                            aria-label="Card width in centimeters"
                            className="w-24 h-8 px-2 text-xs font-mono bg-[#F4F5F7] border border-[#CBD5E1] rounded-md tabular-nums"
                          />
                          <span className="text-xs text-[#5B6575]">×</span>
                          <input
                            type="number"
                            step="0.01"
                            min="3"
                            max="20"
                            value={draftH}
                            onChange={(e) => setDraftH(e.target.value)}
                            aria-label="Card height in centimeters"
                            className="w-24 h-8 px-2 text-xs font-mono bg-[#F4F5F7] border border-[#CBD5E1] rounded-md tabular-nums"
                          />
                          <span className="text-xs text-[#5B6575]">cm</span>
                          <button
                            type="button"
                            onClick={applyCustomSize}
                            className="ml-auto px-3 h-8 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md cursor-pointer"
                          >
                            Apply
                          </button>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => onCloseSettingsMessage(msg.id)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#5B6575] hover:text-[#0F172A] bg-white hover:bg-[#F1F4F8] border border-[#CBD5E1] rounded-lg transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Close Settings
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          if (msg.kind === 'generated_order' && msg.orders) {
            return (
              <div key={msg.id} className="flex flex-col items-start gap-2.5">
                {msg.orders.map((order) => (
                  <div
                    key={order.id}
                    className="w-full max-w-[440px] bg-white border border-[#E2E6EC] rounded-2xl rounded-tl-sm overflow-hidden shadow-xs"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onInspectImage(
                          order.blobUrl,
                          order.fileName,
                          `${order.widthPx} × ${order.heightPx} px · ${order.dpi} DPI · ${formatBytes(order.fileSizeBytes)}`,
                          order
                        )
                      }
                      className="block w-full bg-[#F1F4F8] p-3 border-b border-[#E2E6EC] cursor-pointer group relative"
                    >
                      <img
                        src={order.blobUrl}
                        alt={order.fileName}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-48 object-contain mx-auto bg-white shadow-xs rounded-xs"
                      />
                      <span className="absolute top-2.5 right-2.5 p-1.5 bg-white/90 text-[#0F172A] rounded-md opacity-0 group-hover:opacity-100 transition-opacity shadow-xs">
                        <Maximize2 className="w-3.5 h-3.5" />
                      </span>
                    </button>

                    <div className="p-3.5">
                      <p className="font-mono text-xs font-semibold text-[#0F172A] truncate">
                        {order.fileName}
                      </p>
                      <p className="text-xs text-[#5B6575] tabular-nums mt-0.5">
                        {formatBytes(order.fileSizeBytes)} {order.format.toUpperCase()} ·{' '}
                        {order.widthPx} × {order.heightPx} px · {order.dpi} DPI
                        {order.totalPages > 1
                          ? ` · Page ${order.pageNumber}/${order.totalPages}`
                          : ''}
                      </p>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onDownloadOrder(order)}
                          className="flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download {order.format.toUpperCase()}
                        </button>
                        <button
                          type="button"
                          disabled={sendStates[order.id]?.status === 'sending'}
                          onClick={() => onSendToTelegram(order)}
                          title={
                            telegramConfigured
                              ? 'Send print-ready order document to Telegram'
                              : 'Configure TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Secrets'
                          }
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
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
                              Telegram
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintOrder(order)}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F172A] bg-[#F1F4F8] hover:bg-[#E2E6EC] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print
                        </button>
                      </div>
                      {sendStates[order.id]?.status === 'error' &&
                        sendStates[order.id]?.message && (
                          <p className="mt-2 text-xs text-[#DC2626]">
                            {sendStates[order.id]?.message}
                          </p>
                        )}
                    </div>
                  </div>
                ))}

                {/* Confirmation message + GREEN Reset button */}
                <div className="w-full max-w-[440px]">
                  <div className="bg-white border border-[#E2E6EC] rounded-2xl rounded-tl-sm px-4 py-3 text-sm text-[#0F172A]">
                    <p className="font-medium text-[#15803D] inline-flex items-center gap-1.5">
                      <Check className="w-4 h-4 shrink-0" />
                      High-quality {(msg.format ?? settings.format).toUpperCase()} generated with{' '}
                      {msg.idCount ?? 1} ID(s) (
                      {msg.orientation
                        ? getOrientationLabel(msg.orientation).toLowerCase()
                        : 'normal'}
                      )
                    </p>
                    <p className="text-xs text-[#5B6575] mt-1 tabular-nums">
                      {msg.dpi ?? settings.dpi} DPI · {settings.cardWidthCm} ×{' '}
                      {settings.cardHeightCm} cm - Ready for printing
                    </p>
                    <p className="text-[11px] text-[#5B6575] mt-1.5 text-right tabular-nums">
                      {formatClock(msg.timestamp)}
                    </p>
                  </div>

                  {msg.showResetButton && (
                    <button
                      type="button"
                      onClick={onReset}
                      className="mt-2 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reset & Start Over
                    </button>
                  )}
                </div>
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              <div className={isUser ? 'max-w-[82%]' : 'w-full max-w-[440px]'}>
                <div
                  className={`px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                    isUser
                      ? 'bg-[#1D4ED8] text-white rounded-2xl rounded-tr-sm'
                      : 'bg-white border border-[#E2E6EC] text-[#0F172A] rounded-2xl rounded-tl-sm'
                  }`}
                >
                  {msg.text}
                  <div
                    className={`text-[11px] mt-1.5 text-right tabular-nums ${
                      isUser ? 'text-white/75' : 'text-[#5B6575]'
                    }`}
                  >
                    {formatClock(msg.timestamp)}
                  </div>
                </div>

                {/* Inline orientation buttons (work for Front-only, Back-only, or Front+Back!) */}
                {msg.showOrientationButtons && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isGenerating || activePairCount === 0}
                      onClick={() => onSelectOrientation('normal')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-[#0F172A] bg-white hover:bg-[#EFF4FF] hover:text-[#1D4ED8] hover:border-[#93C5FD] border border-[#CBD5E1] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Normal
                    </button>
                    <button
                      type="button"
                      disabled={isGenerating || activePairCount === 0}
                      onClick={() => onSelectOrientation('reverse')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-[#0F172A] bg-white hover:bg-[#EFF4FF] hover:text-[#1D4ED8] hover:border-[#93C5FD] border border-[#CBD5E1] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      Reverse
                    </button>
                    <button
                      type="button"
                      disabled={isGenerating || activePairCount === 0}
                      onClick={() => onSelectOrientation('flip_reverse')}
                      className="col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-[#0F172A] bg-white hover:bg-[#EFF4FF] hover:text-[#1D4ED8] hover:border-[#93C5FD] border border-[#CBD5E1] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <FlipHorizontal2 className="w-3.5 h-3.5" />
                      Flip + Reverse
                    </button>
                  </div>
                )}

                {msg.kind === 'welcome' && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openPicker('front')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Front
                    </button>
                    <button
                      type="button"
                      onClick={() => openPicker('back')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1D4ED8] bg-[#EFF4FF] hover:bg-[#E0EAFE] rounded-lg transition-colors cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Back
                    </button>
                    <button
                      type="button"
                      onClick={onLoadSample}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F172A] bg-white hover:bg-[#F1F4F8] border border-[#CBD5E1] rounded-lg transition-colors cursor-pointer"
                    >
                      Sample Pair
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {isGenerating && (
          <div className="flex justify-start">
            <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-2xl rounded-tl-sm px-4 py-3 text-xs font-semibold text-[#15803D] inline-flex items-center gap-2">
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[#16A34A] animate-pulse"
              />
              Typing · Rendering {settings.dpi} DPI {settings.format.toUpperCase()}...
            </div>
          </div>
        )}
      </div>

      {/* Composer bar with explicit Front / Back upload buttons */}
      <div className="px-4 py-2.5 bg-white border-t border-[#E2E6EC] shrink-0 space-y-2.5">
        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openPicker('front')}
            title="Upload Front ID photo"
            className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-semibold text-[#1D4ED8] bg-[#EFF4FF] hover:bg-[#E0EAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Paperclip className="w-3.5 h-3.5" />
            Front
          </button>
          <button
            type="button"
            onClick={() => openPicker('back')}
            title="Upload Back ID photo (works first or alone)"
            className="inline-flex items-center gap-1 h-9 px-2.5 text-xs font-semibold text-[#1D4ED8] bg-[#EFF4FF] hover:bg-[#E0EAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Paperclip className="w-3.5 h-3.5" />
            Back
          </button>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Type normal, reverse, flip, settings, or /reset..."
            className="flex-1 h-9 px-3 text-sm bg-[#F0FDF4] text-[#0F172A] placeholder:text-[#15803D]/70 rounded-lg border border-[#BBF7D0] focus:border-[#16A34A] focus:bg-white focus:outline-none transition-colors min-w-0 caret-[#16A34A]"
          />

          <button
            type="submit"
            disabled={!inputText.trim()}
            aria-label="Send command"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg bg-[#16A34A] text-white hover:bg-[#15803D] disabled:bg-[#BBF7D0] disabled:text-[#15803D]/60 transition-colors shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>

        {/* Bot Control Keyboard matching screenshot (Green Reset!) */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          <button
            type="button"
            onClick={onStart}
            className="inline-flex items-center justify-center gap-1 h-9 px-2 text-xs font-semibold text-[#0F172A] bg-[#F4F5F7] hover:bg-[#E2E6EC] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            Start
          </button>
          <button
            type="button"
            onClick={onShowStatus}
            className="inline-flex items-center justify-center gap-1 h-9 px-2 text-xs font-semibold text-[#0F172A] bg-[#F4F5F7] hover:bg-[#E2E6EC] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <ClipboardList className="w-3.5 h-3.5" />
            Status
          </button>
          <button
            type="button"
            onClick={onOpenSettingsPanel}
            className="inline-flex items-center justify-center gap-1 h-9 px-2 text-xs font-semibold text-[#0F172A] bg-[#F4F5F7] hover:bg-[#E2E6EC] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Settings
          </button>
          <button
            type="button"
            onClick={onNextId}
            className="inline-flex items-center justify-center gap-1 h-9 px-2 text-xs font-semibold text-[#0F172A] bg-[#F4F5F7] hover:bg-[#E2E6EC] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5" />
            Next ID
          </button>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center justify-center gap-1 h-9 px-2 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={onShowPrintOptions}
            className="inline-flex items-center justify-center gap-1 h-9 px-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>
    </section>
  );
}
