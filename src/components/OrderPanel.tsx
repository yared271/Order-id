import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  FlipHorizontal2,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  IdPair,
  OrderHistoryEntry,
  PrintOrientation,
  PrintSettings,
  UploadTargetSide,
} from '../types/order';
import {
  computeSheetDimensions,
  cycleDownGap,
  cycleSideGap,
  cycleTopMargin,
  formatBytes,
  formatClock,
  getActivePairs,
  getDownGapLabel,
  getOrientationLabel,
  getPairStatusLabel,
  getSideGapLabel,
  SIZE_PRESETS,
} from '../utils/printEngine';

interface OrderPanelProps {
  pairs: IdPair[];
  settings: PrintSettings;
  activeOrientation: PrintOrientation;
  isGenerating: boolean;
  history: OrderHistoryEntry[];
  onSettingsChange: (patch: Partial<PrintSettings>) => void;
  onSaveSettings: () => void;
  onOrientationChange: (orientation: PrintOrientation) => void;
  onGenerateOrder: (orientation: PrintOrientation) => void;
  onRotateSide: (pairId: string, side: 'front' | 'back') => void;
  onSwapPair: (pairId: string) => void;
  onRemovePair: (pairId: string) => void;
  onReplaceSide: (pairId: string, side: 'front' | 'back', file: File) => void;
  onAddPairUpload: (files: FileList | File[], targetSide?: UploadTargetSide) => void;
  onResetOrder: () => void;
  onClearHistory: () => void;
}

export function OrderPanel({
  pairs,
  settings,
  activeOrientation,
  isGenerating,
  history,
  onSettingsChange,
  onSaveSettings,
  onOrientationChange,
  onGenerateOrder,
  onRotateSide,
  onSwapPair,
  onRemovePair,
  onReplaceSide,
  onAddPairUpload,
  onResetOrder,
  onClearHistory,
}: OrderPanelProps) {
  const addInputRef = useRef<HTMLInputElement>(null);
  const [uploadSide, setUploadSide] = useState<UploadTargetSide>('auto');
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [draftW, setDraftW] = useState(String(settings.cardWidthCm));
  const [draftH, setDraftH] = useState(String(settings.cardHeightCm));

  useEffect(() => {
    setDraftW(String(settings.cardWidthCm));
    setDraftH(String(settings.cardHeightCm));
  }, [settings.cardWidthCm, settings.cardHeightCm]);

  const activePairs = getActivePairs(pairs);
  const dims = computeSheetDimensions(settings, Math.min(Math.max(1, activePairs.length), 5));

  const triggerAdd = (side: UploadTargetSide) => {
    setUploadSide(side);
    addInputRef.current?.click();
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
    }
  };

  return (
    <aside className="flex flex-col gap-5">
      <input
        ref={addInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onAddPairUpload(e.target.files, uploadSide);
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      {/* Order Queue card */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-[#E2E6EC]">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-semibold text-[#0F172A]">
              Order Queue
            </h2>
            <p className="text-xs text-[#5B6575] tabular-nums mt-0.5">
              {activePairs.length} ID{activePairs.length === 1 ? '' : 's'} ready (Front, Back, or both)
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => triggerAdd('front')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F172A] bg-[#F1F4F8] hover:bg-[#E2E6EC] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Front
            </button>
            <button
              type="button"
              onClick={() => triggerAdd('back')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F172A] bg-[#F1F4F8] hover:bg-[#E2E6EC] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Back
            </button>
          </div>
        </div>

        <div className="p-4 max-h-[260px] overflow-y-auto thin-scroll space-y-3">
          {pairs.length === 0 ? (
            <div className="py-6 text-center">
              <Upload className="w-6 h-6 text-[#5B6575] mx-auto mb-2" />
              <p className="text-sm font-medium text-[#0F172A]">
                No IDs added yet
              </p>
              <p className="text-xs text-[#5B6575] mt-1 max-w-[260px] mx-auto">
                Upload Front only, Back only, or Front + Back in any order.
              </p>
            </div>
          ) : (
            pairs.map((pair) => {
              const statusLabel = getPairStatusLabel(pair);
              return (
                <div
                  key={pair.id}
                  className="py-3 border-b border-[#E2E6EC] last:border-b-0 last:pb-0 first:pt-0"
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="text-xs font-medium text-[#0F172A] tabular-nums">
                      ID #{pair.index}
                      <span aria-hidden="true" className="text-[#5B6575] mx-1.5">
                        ·
                      </span>
                      <span
                        className={
                          statusLabel === 'Ready'
                            ? 'text-[#15803D]'
                            : 'text-[#1D4ED8]'
                        }
                      >
                        {statusLabel}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSwapPair(pair.id)}
                        title="Swap Front and Back"
                        aria-label={`Swap Front and Back for ID ${pair.index}`}
                        className="p-1.5 text-[#5B6575] hover:text-[#0F172A] hover:bg-[#F1F4F8] rounded-md transition-colors cursor-pointer"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemovePair(pair.id)}
                        title="Remove ID pair"
                        aria-label={`Remove ID ${pair.index}`}
                        className="p-1.5 text-[#5B6575] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-md transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {(['front', 'back'] as const).map((sideKey) => {
                      const side = pair[sideKey];
                      const label = sideKey === 'front' ? 'Front' : 'Back';
                      return (
                        <div
                          key={sideKey}
                          className="relative aspect-[89.5/57] bg-[#F4F5F7] border border-[#E2E6EC] rounded-lg overflow-hidden"
                        >
                          {side ? (
                            <>
                              <img
                                src={side.dataUrl}
                                alt={`ID ${pair.index} ${label}`}
                                referrerPolicy="no-referrer"
                                style={{
                                  transform: `rotate(${side.rotation}deg)`,
                                }}
                                className="w-full h-full object-contain transition-transform duration-150"
                              />
                              <div className="absolute inset-x-0 bottom-0 px-2 py-1 bg-[#0F172A]/65 flex items-center justify-between text-[10px] text-white">
                                <span className="font-medium">{label}</span>
                                <button
                                  type="button"
                                  onClick={() => onRotateSide(pair.id, sideKey)}
                                  title="Rotate 90 degrees"
                                  aria-label={`Rotate ${label} 90 degrees`}
                                  className="hover:text-[#93C5FD] transition-colors cursor-pointer"
                                >
                                  <RotateCw className="w-3 h-3" />
                                </button>
                              </div>
                            </>
                          ) : (
                            <label className="w-full h-full flex flex-col items-center justify-center text-[11px] text-[#5B6575] hover:text-[#1D4ED8] hover:bg-[#EFF4FF] transition-colors cursor-pointer">
                              <Plus className="w-4 h-4 mb-1" />
                              <span>Add {label}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (f) onReplaceSide(pair.id, sideKey, f);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Layout Settings (Auto-Saved) — All working buttons matching screenshot */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E6EC] flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#0F172A]">
              Layout Settings (Auto-Saved)
            </h2>
            <p className="font-mono text-[11px] text-[#5B6575] tabular-nums mt-0.5">
              {dims.widthPx} × {dims.heightPx} px · {settings.format.toUpperCase()} · {settings.dpi} DPI
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            className="text-xs font-medium text-[#5B6575] hover:text-[#0F172A] px-2 py-1 rounded-md hover:bg-[#F1F4F8] cursor-pointer"
          >
            {settingsOpen ? 'Close' : 'Open'}
          </button>
        </div>

        {settingsOpen && (
          <div className="p-5 space-y-4">
            {/* Orientation Mode */}
            <div>
              <p className="text-xs font-medium text-[#0F172A] mb-1.5">
                Print Orientation
              </p>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#F1F4F8] rounded-lg">
                {(
                  [
                    { id: 'normal', label: 'Normal' },
                    { id: 'reverse', label: 'Reverse' },
                    { id: 'flip_reverse', label: 'Flip + Rev' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onOrientationChange(opt.id)}
                    className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      activeOrientation === opt.id
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#5B6575] hover:text-[#0F172A]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* All exact Layout Settings buttons */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  onSettingsChange({
                    layoutMode:
                      settings.layoutMode === 'default' ? 'custom' : 'default',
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
                className="col-span-2 py-2 px-3 text-xs font-semibold text-[#0F172A] bg-[#F4F5F7] hover:bg-[#E2E6EC] rounded-lg transition-colors cursor-pointer"
              >
                Mode: {settings.layoutMode === 'default' ? 'Default' : 'Custom'}
              </button>

              <button
                type="button"
                onClick={() =>
                  onSettingsChange({
                    downGapLevel: cycleDownGap(settings.downGapLevel),
                    layoutMode: 'custom',
                  })
                }
                className="py-2 px-2.5 text-xs font-medium text-[#0F172A] bg-[#F4F5F7] hover:bg-[#E2E6EC] rounded-lg transition-colors cursor-pointer tabular-nums"
              >
                Down Gap: {getDownGapLabel(settings.downGapLevel)}
              </button>

              <button
                type="button"
                onClick={() =>
                  onSettingsChange({
                    sideGapPx: cycleSideGap(settings.sideGapPx),
                    layoutMode: 'custom',
                  })
                }
                className="py-2 px-2.5 text-xs font-medium text-[#0F172A] bg-[#F4F5F7] hover:bg-[#E2E6EC] rounded-lg transition-colors cursor-pointer tabular-nums"
              >
                Side: {getSideGapLabel(settings.sideGapPx)}
              </button>

              <button
                type="button"
                onClick={() =>
                  onSettingsChange({
                    topMarginPx: cycleTopMargin(settings.topMarginPx),
                    layoutMode: 'custom',
                  })
                }
                className="py-2 px-2.5 text-xs font-medium text-[#0F172A] bg-[#F4F5F7] hover:bg-[#E2E6EC] rounded-lg transition-colors cursor-pointer tabular-nums"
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
                className="py-2 px-2.5 text-xs font-medium text-[#0F172A] bg-[#F4F5F7] hover:bg-[#E2E6EC] rounded-lg transition-colors cursor-pointer"
              >
                Format: {settings.format.toUpperCase()}
              </button>
            </div>

            {/* Set Size (W x H cm) */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#0F172A]">
                Set Size (W × H cm)
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.01"
                  min="4"
                  max="20"
                  value={draftW}
                  onChange={(e) => setDraftW(e.target.value)}
                  aria-label="Width in cm"
                  className="w-full h-8 px-2.5 text-xs font-mono bg-[#F4F5F7] border border-[#E2E6EC] rounded-md tabular-nums"
                />
                <span className="text-xs text-[#5B6575]">×</span>
                <input
                  type="number"
                  step="0.01"
                  min="3"
                  max="20"
                  value={draftH}
                  onChange={(e) => setDraftH(e.target.value)}
                  aria-label="Height in cm"
                  className="w-full h-8 px-2.5 text-xs font-mono bg-[#F4F5F7] border border-[#E2E6EC] rounded-md tabular-nums"
                />
                <button
                  type="button"
                  onClick={applyCustomSize}
                  className="h-8 px-3 text-xs font-semibold text-[#0F172A] bg-[#E2E6EC] hover:bg-[#CBD5E1] rounded-md shrink-0 cursor-pointer"
                >
                  Set
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SIZE_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() =>
                      onSettingsChange({
                        cardWidthCm: p.wCm,
                        cardHeightCm: p.hCm,
                        layoutMode: 'custom',
                      })
                    }
                    className={`px-2 py-1 text-[11px] font-mono rounded-md transition-colors cursor-pointer tabular-nums ${
                      settings.cardWidthCm === p.wCm &&
                      settings.cardHeightCm === p.hCm
                        ? 'bg-[#EFF4FF] text-[#1D4ED8] font-semibold'
                        : 'bg-[#F4F5F7] text-[#5B6575] hover:text-[#0F172A]'
                    }`}
                  >
                    {p.wCm}×{p.hCm}
                  </button>
                ))}
              </div>
            </div>

            {/* Sheet & DPI */}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex p-1 bg-[#F1F4F8] rounded-lg">
                {(
                  [
                    { id: 'strip', label: 'Strip' },
                    { id: 'a4', label: 'A4' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSettingsChange({ sheetLayout: opt.id })}
                    className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      settings.sheetLayout === opt.id
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#5B6575] hover:text-[#0F172A]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex p-1 bg-[#F1F4F8] rounded-lg">
                {([300, 600] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onSettingsChange({ dpi: d })}
                    className={`flex-1 py-1 text-xs font-medium rounded-md tabular-nums transition-colors cursor-pointer ${
                      settings.dpi === d
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#5B6575] hover:text-[#0F172A]'
                    }`}
                  >
                    {d} DPI
                  </button>
                ))}
              </div>
            </div>

            {/* Reverse behavior & guides */}
            <div className="flex p-1 bg-[#F1F4F8] rounded-lg">
              {(
                [
                  { id: 'swap', label: 'Swap Back | Front' },
                  { id: 'rotate180', label: 'Rotate 180°' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSettingsChange({ reverseStyle: opt.id })}
                  className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    settings.reverseStyle === opt.id
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#5B6575] hover:text-[#0F172A]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-[#0F172A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.cardBorder}
                  onChange={(e) =>
                    onSettingsChange({ cardBorder: e.target.checked })
                  }
                  className="accent-[#1D4ED8] rounded cursor-pointer"
                />
                Border
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#0F172A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.cropMarks}
                  onChange={(e) =>
                    onSettingsChange({ cropMarks: e.target.checked })
                  }
                  className="accent-[#1D4ED8] rounded cursor-pointer"
                />
                Crop marks
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-[#0F172A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.foldLine}
                  onChange={(e) =>
                    onSettingsChange({ foldLine: e.target.checked })
                  }
                  className="accent-[#1D4ED8] rounded cursor-pointer"
                />
                Fold line
              </label>
            </div>

            {/* Save + Green Reset + Primary Generate */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onSaveSettings}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-[#0F172A] bg-[#F4F5F7] hover:bg-[#E2E6EC] rounded-lg transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save Size
              </button>
              <button
                type="button"
                onClick={onResetOrder}
                className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-[#16A34A] hover:bg-[#15803D] rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset & Clear
              </button>
            </div>

            <button
              type="button"
              disabled={activePairs.length === 0 || isGenerating}
              onClick={() => onGenerateOrder(activeOrientation)}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#CBD5E1] disabled:text-[#5B6575] rounded-lg transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <FlipHorizontal2 className="w-4 h-4" />
              {isGenerating
                ? 'Generating...'
                : `Generate ${getOrientationLabel(activeOrientation)} ${settings.format.toUpperCase()}`}
            </button>
          </div>
        )}
      </div>

      {/* Recent Exports */}
      {history.length > 0 && (
        <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-[#E2E6EC] flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-[#0F172A]">
              Recent Exports
            </h2>
            <button
              type="button"
              onClick={onClearHistory}
              className="text-xs font-semibold text-[#16A34A] hover:text-[#15803D] cursor-pointer"
            >
              Clear
            </button>
          </div>
          <ul className="divide-y divide-[#E2E6EC]">
            {history.slice(0, 4).map((entry) => (
              <li
                key={entry.id}
                className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-mono text-[#0F172A] truncate">
                    {entry.fileName}
                  </p>
                  <p className="text-[#5B6575] tabular-nums mt-0.5">
                    {getOrientationLabel(entry.orientation)} · {entry.idCount}{' '}
                    ID{entry.idCount > 1 ? 's' : ''} · {entry.format.toUpperCase()}
                  </p>
                </div>
                <div className="text-right shrink-0 tabular-nums text-[#5B6575]">
                  <div>{formatBytes(entry.fileSizeBytes)}</div>
                  <div>{formatClock(entry.createdAt)}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
