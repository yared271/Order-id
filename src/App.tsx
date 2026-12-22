import { useCallback, useEffect, useRef, useState } from 'react';
import { BotChat } from './components/BotChat';
import { Header } from './components/Header';
import { ImageModal } from './components/ImageModal';
import { OrderPanel } from './components/OrderPanel';
import { SheetPreviewView } from './components/SheetPreviewView';
import { TelegramCodeView } from './components/TelegramCodeView';
import type {
  ActiveTab,
  ChatMessage,
  GeneratedOrder,
  IdPair,
  OrderHistoryEntry,
  OrderSendState,
  PrintOrientation,
  PrintSettings,
  TelegramStatus,
  UploadTargetSide,
} from './types/order';
import {
  DEFAULT_PRINT_SETTINGS,
  downloadOrderFile,
  formatSettingsSummary,
  generateOrderSheets,
  getActivePairs,
  getOrientationLabel,
  getPairStatusLabel,
  readCardFile,
} from './utils/printEngine';
import { generateSampleIdPair } from './utils/sampleCard';
import {
  fetchTelegramStatus,
  sendOrderToTelegram,
} from './utils/telegramApi';

const HISTORY_STORAGE_KEY = 'orderbot_export_history_v1';
const SETTINGS_STORAGE_KEY = 'orderbot_layout_settings_v1';

function createId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function makeWelcomeMessage(settings: PrintSettings): ChatMessage {
  return {
    id: createId('msg'),
    sender: 'bot',
    kind: 'welcome',
    text:
      'Welcome to OrderBot.\n\n' +
      'You can upload FRONT only, BACK only, or FRONT + BACK in any order (Back first works too).\n' +
      `Default size: ${settings.cardWidthCm} × ${settings.cardHeightCm} cm · ${settings.format.toUpperCase()} (${settings.dpi} DPI).`,
    timestamp: Date.now(),
  };
}

function loadHistory(): OrderHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
  } catch {
    return [];
  }
}

function loadSettings(): PrintSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_PRINT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PrintSettings>;
    return {
      ...DEFAULT_PRINT_SETTINGS,
      ...parsed,
      cardWidthCm:
        typeof parsed.cardWidthCm === 'number' && parsed.cardWidthCm >= 4 && parsed.cardWidthCm <= 20
          ? parsed.cardWidthCm
          : DEFAULT_PRINT_SETTINGS.cardWidthCm,
      cardHeightCm:
        typeof parsed.cardHeightCm === 'number' && parsed.cardHeightCm >= 3 && parsed.cardHeightCm <= 20
          ? parsed.cardHeightCm
          : DEFAULT_PRINT_SETTINGS.cardHeightCm,
      format: parsed.format === 'png' ? 'png' : 'jpg',
      dpi: parsed.dpi === 600 ? 600 : 300,
    };
  } catch {
    return DEFAULT_PRINT_SETTINGS;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('bot');
  const [pairs, setPairs] = useState<IdPair[]>([]);
  const [settings, setSettings] = useState<PrintSettings>(() => loadSettings());
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    makeWelcomeMessage(loadSettings()),
  ]);
  const [activeOrientation, setActiveOrientation] =
    useState<PrintOrientation>('normal');
  const [isGenerating, setIsGenerating] = useState(false);
  const [history, setHistory] = useState<OrderHistoryEntry[]>(() =>
    loadHistory()
  );
  const [printTarget, setPrintTarget] = useState<GeneratedOrder | null>(null);
  const [telegramStatus, setTelegramStatus] = useState<TelegramStatus>({
    configured: false,
    hasToken: false,
    hasChatId: false,
  });
  const [sendStates, setSendStates] = useState<Record<string, OrderSendState>>(
    {}
  );
  const [modalState, setModalState] = useState<{
    src: string;
    title: string;
    subtitle?: string;
    order?: GeneratedOrder;
  } | null>(null);

  // When true, the next uploaded image starts a new ID slot even if the previous ID only had 1 side
  const forceNextSlotRef = useRef(false);
  const blobUrlsRef = useRef<string[]>([]);

  const refreshTelegramStatus = useCallback(() => {
    fetchTelegramStatus().then(setTelegramStatus);
  }, []);

  useEffect(() => {
    refreshTelegramStatus();
  }, [refreshTelegramStatus]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore quota errors
    }
  }, [history]);

  useEffect(() => {
    return () => {
      blobUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const activePairs = getActivePairs(pairs);
  const pendingPair = forceNextSlotRef.current
    ? undefined
    : pairs.find((p) => (p.front && !p.back) || (!p.front && p.back));
  const waitingFor: 'front' | 'back' =
    pendingPair && pendingPair.front && !pendingPair.back ? 'back' : 'front';
  const nextPairNumber = pendingPair ? pendingPair.index : pairs.length + 1;

  const appendMessages = useCallback((...items: ChatMessage[]) => {
    setMessages((prev) => [...prev, ...items]);
  }, []);

  const reindexPairs = (list: IdPair[]): IdPair[] =>
    list.map((p, i) => ({ ...p, index: i + 1 }));

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[], targetSide: UploadTargetSide = 'auto') => {
      const files = Array.from(fileList).filter((f) =>
        f.type.startsWith('image/')
      );
      if (files.length === 0) {
        appendMessages({
          id: createId('msg'),
          sender: 'bot',
          kind: 'text',
          text: 'Please upload an image file (JPG, PNG, or WEBP).',
          timestamp: Date.now(),
        });
        return;
      }

      const loadedSides = [];
      for (const file of files) {
        try {
          const card = await readCardFile(file);
          loadedSides.push(card);
        } catch (err) {
          appendMessages({
            id: createId('msg'),
            sender: 'bot',
            kind: 'text',
            text:
              err instanceof Error
                ? err.message
                : `Could not load "${file.name}".`,
            timestamp: Date.now(),
          });
        }
      }

      if (loadedSides.length === 0) return;

      const nextPairs = pairs.map((p) => ({ ...p }));
      const newMessages: ChatMessage[] = [];

      const lastAssignedInfo: { pair: IdPair; side: 'front' | 'back' }[] = [];

      for (const side of loadedSides) {
        let assignedPair: IdPair;
        let assignedSide: 'front' | 'back';

        const lastPair = nextPairs[nextPairs.length - 1];
        const canUseLast =
          !forceNextSlotRef.current &&
          Boolean(lastPair && (!lastPair.front || !lastPair.back));

        if (targetSide === 'front') {
          if (canUseLast && lastPair && !lastPair.front) {
            lastPair.front = side;
            assignedPair = lastPair;
            assignedSide = 'front';
          } else {
            const newPair: IdPair = {
              id: createId('pair'),
              index: nextPairs.length + 1,
              front: side,
              createdAt: Date.now(),
            };
            nextPairs.push(newPair);
            assignedPair = newPair;
            assignedSide = 'front';
          }
        } else if (targetSide === 'back') {
          if (canUseLast && lastPair && !lastPair.back) {
            lastPair.back = side;
            assignedPair = lastPair;
            assignedSide = 'back';
          } else {
            const newPair: IdPair = {
              id: createId('pair'),
              index: nextPairs.length + 1,
              back: side,
              createdAt: Date.now(),
            };
            nextPairs.push(newPair);
            assignedPair = newPair;
            assignedSide = 'back';
          }
        } else {
          const nameLower = side.fileName.toLowerCase();
          const hintBack = nameLower.includes('back') && !nameLower.includes('front');
          const hintFront = nameLower.includes('front') && !nameLower.includes('back');

          if (canUseLast && lastPair) {
            if (hintBack && !lastPair.back) {
              lastPair.back = side;
              assignedPair = lastPair;
              assignedSide = 'back';
            } else if (hintFront && !lastPair.front) {
              lastPair.front = side;
              assignedPair = lastPair;
              assignedSide = 'front';
            } else if (!lastPair.back && lastPair.front) {
              lastPair.back = side;
              assignedPair = lastPair;
              assignedSide = 'back';
            } else if (!lastPair.front && lastPair.back) {
              lastPair.front = side;
              assignedPair = lastPair;
              assignedSide = 'front';
            } else {
              const newPair: IdPair = {
                id: createId('pair'),
                index: nextPairs.length + 1,
                front: side,
                createdAt: Date.now(),
              };
              nextPairs.push(newPair);
              assignedPair = newPair;
              assignedSide = 'front';
            }
          } else {
            const newSide: 'front' | 'back' = hintBack ? 'back' : 'front';
            const newPair: IdPair = {
              id: createId('pair'),
              index: nextPairs.length + 1,
              [newSide]: side,
              createdAt: Date.now(),
            };
            nextPairs.push(newPair);
            assignedPair = newPair;
            assignedSide = newSide;
          }
        }

        forceNextSlotRef.current = false;
        lastAssignedInfo.push({ pair: assignedPair, side: assignedSide });

        newMessages.push({
          id: createId('msg'),
          sender: 'user',
          kind: assignedSide === 'front' ? 'photo_front' : 'photo_back',
          text: '',
          cardSide: side,
          pairId: assignedPair.id,
          pairSide: assignedSide,
          pairIndex: assignedPair.index,
          totalPairs: getActivePairs(nextPairs).length,
          showSideActions: true,
          timestamp: Date.now(),
        });
      }

      // Emit ONLY ONE orientation prompt for the entire upload batch
      const latest = lastAssignedInfo[lastAssignedInfo.length - 1];
      if (latest) {
        const totalActive = getActivePairs(nextPairs).length;
        const pairStatus = getPairStatusLabel(latest.pair);
        const sideLabel = latest.side === 'front' ? 'Front' : 'Back';

        if (pairStatus === 'Ready') {
          newMessages.push({
            id: createId('msg'),
            sender: 'bot',
            kind: 'orientation_prompt',
            text:
              `${totalActive} ID${totalActive > 1 ? 's' : ''} ready (${pairStatus}: Front + Back)!\n` +
              `Size: ${settings.cardWidthCm} × ${settings.cardHeightCm} cm · ${settings.format.toUpperCase()} (${settings.dpi} DPI)\n\n` +
              'Choose printing orientation:',
            showOrientationButtons: true,
            timestamp: Date.now(),
          });
        } else {
          const otherSide = latest.side === 'front' ? 'Back' : 'Front';
          newMessages.push({
            id: createId('msg'),
            sender: 'bot',
            kind: 'orientation_prompt',
            text:
              `${sideLabel} #${latest.pair.index} received!\n` +
              `Send the ${otherSide} photo to pair it — OR print this ${sideLabel}-only ID now:`,
            showOrientationButtons: true,
            timestamp: Date.now(),
          });
        }
      }

      setPairs(reindexPairs(nextPairs));
      // Replace any earlier orientation prompt so buttons appear only ONCE
      setMessages((prev) => [
        ...prev.filter((m) => m.kind !== 'orientation_prompt'),
        ...newMessages,
      ]);
    },
    [pairs, settings, appendMessages]
  );

  // Clipboard paste support (Ctrl+V / Cmd+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!e.clipboardData) return;
      const items = Array.from(e.clipboardData.items);
      const imageFiles: File[] = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        handleUploadFiles(imageFiles, 'auto');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleUploadFiles]);

  const handleGenerateOrder = useCallback(
    async (orientation: PrintOrientation) => {
      const ready = getActivePairs(pairs);
      if (ready.length === 0) {
        appendMessages({
          id: createId('msg'),
          sender: 'bot',
          kind: 'text',
          text: 'No ID photos uploaded yet. Upload a Front photo, a Back photo, or both first.',
          timestamp: Date.now(),
        });
        return;
      }

      setActiveOrientation(orientation);
      setIsGenerating(true);

      try {
        const orders = await generateOrderSheets(ready, orientation, settings);
        orders.forEach((o) => blobUrlsRef.current.push(o.blobUrl));

        const newHistoryEntries: OrderHistoryEntry[] = orders.map((o) => ({
          id: o.id,
          fileName: o.fileName,
          fileSizeBytes: o.fileSizeBytes,
          widthPx: o.widthPx,
          heightPx: o.heightPx,
          dpi: o.dpi,
          format: o.format,
          orientation: o.orientation,
          idCount: o.idCount,
          createdAt: o.createdAt,
        }));
        setHistory((prev) => [...newHistoryEntries, ...prev].slice(0, 20));

        appendMessages({
          id: createId('msg'),
          sender: 'bot',
          kind: 'generated_order',
          text: `High-quality ${settings.format.toUpperCase()} generated with ${ready.length} ID(s) (${getOrientationLabel(orientation).toLowerCase()})`,
          orders,
          orientation,
          idCount: ready.length,
          dpi: settings.dpi,
          format: settings.format,
          showResetButton: true,
          timestamp: Date.now(),
        });
      } catch (err) {
        appendMessages({
          id: createId('msg'),
          sender: 'bot',
          kind: 'text',
          text:
            err instanceof Error
              ? err.message
              : 'Failed to generate print sheet.',
          timestamp: Date.now(),
        });
      } finally {
        setIsGenerating(false);
      }
    },
    [pairs, settings, appendMessages]
  );

  const handleReset = useCallback(() => {
    blobUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    blobUrlsRef.current = [];
    forceNextSlotRef.current = false;
    setPairs([]);
    setPrintTarget(null);
    setModalState(null);
    setSendStates({});
    setMessages([
      {
        id: createId('msg'),
        sender: 'bot',
        kind: 'reset_done',
        text: 'Reset done. Your data cleared.\nSend a FRONT or BACK ID photo anytime to start a new order.',
        timestamp: Date.now(),
      },
    ]);
  }, []);

  const handleSwitchPhotoSide = useCallback(
    (pairId: string, currentSide: 'front' | 'back') => {
      const nextSide: 'front' | 'back' = currentSide === 'front' ? 'back' : 'front';
      setPairs((prev) =>
        prev.map((p) => {
          if (p.id !== pairId) return p;
          return { ...p, front: p.back, back: p.front };
        })
      );
      setMessages((prev) =>
        prev.map((m) => {
          if (m.pairId !== pairId) return m;
          if (m.kind === 'photo_front' || m.kind === 'photo_back') {
            const flipped: 'front' | 'back' = m.pairSide === 'front' ? 'back' : 'front';
            return {
              ...m,
              kind: flipped === 'front' ? 'photo_front' : 'photo_back',
              pairSide: flipped,
            };
          }
          return m;
        })
      );
      appendMessages({
        id: createId('msg'),
        sender: 'bot',
        kind: 'text',
        text: `Switched slot to ${nextSide.toUpperCase()}. You can generate now or add the other side.`,
        timestamp: Date.now(),
      });
    },
    [appendMessages]
  );

  const handleOpenSettingsPanel = useCallback(() => {
    appendMessages({
      id: createId('msg'),
      sender: 'bot',
      kind: 'settings_panel',
      text: formatSettingsSummary(settings),
      timestamp: Date.now(),
    });
  }, [appendMessages, settings]);

  const handleCloseSettingsMessage = useCallback((messageId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== messageId));
  }, []);

  const handleSaveSettings = useCallback(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota
    }
    appendMessages({
      id: createId('msg'),
      sender: 'bot',
      kind: 'text',
      text:
        `Saved current layout settings!\n` +
        `${settings.cardWidthCm} × ${settings.cardHeightCm} cm · ${settings.format.toUpperCase()} (${settings.dpi} DPI)`,
      timestamp: Date.now(),
    });
  }, [settings, appendMessages]);

  const handleShowStatus = useCallback(() => {
    const ready = getActivePairs(pairs);
    const pairLines =
      ready.length === 0
        ? 'No ID photos uploaded yet.'
        : ready
            .map((p) => `· ID #${p.index}: ${getPairStatusLabel(p)}`)
            .join('\n');

    appendMessages({
      id: createId('msg'),
      sender: 'bot',
      kind: 'text',
      text:
        `Order Status (${ready.length} ID${ready.length === 1 ? '' : 's'})\n` +
        `${pairLines}\n\n` +
        formatSettingsSummary(settings),
      timestamp: Date.now(),
    });
  }, [pairs, settings, appendMessages]);

  const handleNextId = useCallback(() => {
    forceNextSlotRef.current = true;
    const nextNum = pairs.length + 1;
    appendMessages({
      id: createId('msg'),
      sender: 'bot',
      kind: 'text',
      text: `Ready for ID #${nextNum}. Upload a Front photo, a Back photo, or both.`,
      timestamp: Date.now(),
    });
  }, [pairs.length, appendMessages]);

  const handleShowPrintOptions = useCallback(() => {
    const ready = getActivePairs(pairs);
    if (ready.length === 0) {
      appendMessages({
        id: createId('msg'),
        sender: 'bot',
        kind: 'text',
        text: 'Upload at least one Front or Back ID photo first to print.',
        timestamp: Date.now(),
      });
      return;
    }
    appendMessages({
      id: createId('msg'),
      sender: 'bot',
      kind: 'orientation_prompt',
      text:
        `${ready.length} ID${ready.length > 1 ? 's' : ''} ready to print!\n` +
        `Size: ${settings.cardWidthCm} × ${settings.cardHeightCm} cm · ${settings.format.toUpperCase()} (${settings.dpi} DPI)\n\n` +
        'Choose printing orientation:',
      showOrientationButtons: true,
      timestamp: Date.now(),
    });
  }, [pairs, settings, appendMessages]);

  const handleStart = useCallback(() => {
    appendMessages(makeWelcomeMessage(settings));
  }, [appendMessages, settings]);

  const handleLoadSample = useCallback(() => {
    const { front, back } = generateSampleIdPair();
    const newIndex = pairs.length + 1;
    const newPair: IdPair = {
      id: createId('pair'),
      index: newIndex,
      front,
      back,
      createdAt: Date.now(),
    };
    const nextPairs = [...pairs, newPair];
    const totalActive = getActivePairs(nextPairs).length;
    forceNextSlotRef.current = false;
    setPairs(reindexPairs(nextPairs));
    appendMessages(
      {
        id: createId('msg'),
        sender: 'user',
        kind: 'photo_front',
        text: '',
        cardSide: front,
        pairId: newPair.id,
        pairSide: 'front',
        pairIndex: newIndex,
        totalPairs: totalActive,
        showSideActions: true,
        timestamp: Date.now(),
      },
      {
        id: createId('msg'),
        sender: 'user',
        kind: 'photo_back',
        text: '',
        cardSide: back,
        pairId: newPair.id,
        pairSide: 'back',
        pairIndex: newIndex,
        totalPairs: totalActive,
        showSideActions: true,
        timestamp: Date.now(),
      },
      {
        id: createId('msg'),
        sender: 'bot',
        kind: 'orientation_prompt',
        text:
          `${totalActive} ID${totalActive > 1 ? 's' : ''} ready (Front + Back)!\n` +
          `Format: ${settings.format.toUpperCase()} (${settings.dpi} DPI)\n\n` +
          'Please choose printing orientation:',
        showOrientationButtons: true,
        timestamp: Date.now(),
      }
    );
  }, [pairs, settings, appendMessages]);

  const handleCommand = useCallback(
    (rawText: string) => {
      const cmd = rawText.trim().toLowerCase();
      appendMessages({
        id: createId('msg'),
        sender: 'user',
        kind: 'text',
        text: rawText.trim(),
        timestamp: Date.now(),
      });

      if (cmd === '/reset' || cmd === 'reset' || cmd === 'clear') {
        handleReset();
        return;
      }
      if (cmd === '/start' || cmd === 'start') {
        handleStart();
        return;
      }
      if (cmd === '/settings' || cmd === 'settings') {
        handleOpenSettingsPanel();
        return;
      }
      if (cmd === '/status' || cmd === 'status') {
        handleShowStatus();
        return;
      }
      if (cmd === 'next' || cmd === 'next id' || cmd === '/next') {
        handleNextId();
        return;
      }
      if (cmd === 'print' || cmd === '/print') {
        handleShowPrintOptions();
        return;
      }
      if (cmd === 'sample' || cmd === 'demo' || cmd === '/sample') {
        handleLoadSample();
        return;
      }
      if (cmd === 'normal' || cmd === '1') {
        handleGenerateOrder('normal');
        return;
      }
      if (cmd === 'reverse' || cmd === 'rev' || cmd === '2') {
        handleGenerateOrder('reverse');
        return;
      }
      if (
        cmd === 'flip' ||
        cmd === 'flip + reverse' ||
        cmd === 'flip_reverse' ||
        cmd === 'mirror' ||
        cmd === '3'
      ) {
        handleGenerateOrder('flip_reverse');
        return;
      }

      appendMessages({
        id: createId('msg'),
        sender: 'bot',
        kind: 'text',
        text:
          'Available controls:\n' +
          '· Upload Front, Back (first or alone), or both\n' +
          '· normal / reverse / flip — Generate sheet\n' +
          '· settings — Open Layout Settings\n' +
          '· status — Check uploaded IDs & size\n' +
          '· next id — Move to the next ID\n' +
          '· print — Choose print orientation\n' +
          '· /reset — Clear all data',
        timestamp: Date.now(),
      });
    },
    [
      appendMessages,
      handleReset,
      handleStart,
      handleOpenSettingsPanel,
      handleShowStatus,
      handleNextId,
      handleShowPrintOptions,
      handleLoadSample,
      handleGenerateOrder,
    ]
  );

  const handleRotateSide = useCallback(
    (pairId: string, side: 'front' | 'back') => {
      setPairs((prev) =>
        prev.map((p) => {
          if (p.id !== pairId || !p[side]) return p;
          const current = p[side]!;
          const nextRot = ((current.rotation + 90) % 360) as 0 | 90 | 180 | 270;
          return { ...p, [side]: { ...current, rotation: nextRot } };
        })
      );
    },
    []
  );

  const handleSwapPair = useCallback((pairId: string) => {
    setPairs((prev) =>
      prev.map((p) =>
        p.id === pairId ? { ...p, front: p.back, back: p.front } : p
      )
    );
  }, []);

  const handleRemovePair = useCallback((pairId: string) => {
    setPairs((prev) => reindexPairs(prev.filter((p) => p.id !== pairId)));
  }, []);

  const handleReplaceSide = useCallback(
    async (pairId: string, sideKey: 'front' | 'back', file: File) => {
      try {
        const card = await readCardFile(file);
        setPairs((prev) =>
          prev.map((p) => (p.id === pairId ? { ...p, [sideKey]: card } : p))
        );
      } catch (err) {
        appendMessages({
          id: createId('msg'),
          sender: 'bot',
          kind: 'text',
          text:
            err instanceof Error ? err.message : 'Could not load image file.',
          timestamp: Date.now(),
        });
      }
    },
    [appendMessages]
  );

  const handlePrintOrder = useCallback((order: GeneratedOrder) => {
    setPrintTarget(order);
    setTimeout(() => {
      window.print();
    }, 100);
  }, []);

  const handleSendToTelegram = useCallback(
    async (order: GeneratedOrder) => {
      setSendStates((prev) => ({
        ...prev,
        [order.id]: { status: 'sending' },
      }));

      const result = await sendOrderToTelegram(order);
      if (result.ok) {
        setSendStates((prev) => ({
          ...prev,
          [order.id]: { status: 'sent', message: result.message },
        }));
      } else {
        setSendStates((prev) => ({
          ...prev,
          [order.id]: {
            status: 'error',
            message:
              result.error ||
              'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Settings > Secrets.',
          },
        }));
      }
      refreshTelegramStatus();
    },
    [refreshTelegramStatus]
  );

  const handleSettingsChange = useCallback((patch: Partial<PrintSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-[#0F172A] flex flex-col">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onReset={handleReset}
        hasData={pairs.length > 0}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
        {activeTab === 'bot' && (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_minmax(340px,0.9fr)] gap-5 items-start">
            <BotChat
              messages={messages}
              waitingFor={waitingFor}
              nextPairNumber={nextPairNumber}
              activePairCount={activePairs.length}
              isGenerating={isGenerating}
              settings={settings}
              telegramConfigured={telegramStatus.configured}
              sendStates={sendStates}
              onUploadFiles={handleUploadFiles}
              onSwitchPhotoSide={handleSwitchPhotoSide}
              onSelectOrientation={handleGenerateOrder}
              onSettingsChange={handleSettingsChange}
              onSaveSettings={handleSaveSettings}
              onCloseSettingsMessage={handleCloseSettingsMessage}
              onOpenSettingsPanel={handleOpenSettingsPanel}
              onShowStatus={handleShowStatus}
              onNextId={handleNextId}
              onShowPrintOptions={handleShowPrintOptions}
              onStart={handleStart}
              onReset={handleReset}
              onCommand={handleCommand}
              onLoadSample={handleLoadSample}
              onDownloadOrder={downloadOrderFile}
              onSendToTelegram={handleSendToTelegram}
              onPrintOrder={handlePrintOrder}
              onInspectImage={(src, title, subtitle, order) =>
                setModalState({ src, title, subtitle, order })
              }
            />

            <OrderPanel
              pairs={pairs}
              settings={settings}
              activeOrientation={activeOrientation}
              isGenerating={isGenerating}
              history={history}
              onSettingsChange={handleSettingsChange}
              onSaveSettings={handleSaveSettings}
              onOrientationChange={setActiveOrientation}
              onGenerateOrder={handleGenerateOrder}
              onRotateSide={handleRotateSide}
              onSwapPair={handleSwapPair}
              onRemovePair={handleRemovePair}
              onReplaceSide={handleReplaceSide}
              onAddPairUpload={handleUploadFiles}
              onResetOrder={handleReset}
              onClearHistory={() => setHistory([])}
            />
          </div>
        )}

        {activeTab === 'preview' && (
          <SheetPreviewView
            pairs={pairs}
            settings={settings}
            activeOrientation={activeOrientation}
            sendStates={sendStates}
            onOrientationChange={setActiveOrientation}
            onSettingsChange={handleSettingsChange}
            onDownloadOrder={downloadOrderFile}
            onSendToTelegram={handleSendToTelegram}
            onPrintOrder={handlePrintOrder}
            onLoadSample={handleLoadSample}
            onGoToBot={() => setActiveTab('bot')}
          />
        )}

        {activeTab === 'code' && (
          <TelegramCodeView
            telegramStatus={telegramStatus}
            onRefreshStatus={refreshTelegramStatus}
          />
        )}
      </main>

      {modalState && (
        <ImageModal
          src={modalState.src}
          title={modalState.title}
          subtitle={modalState.subtitle}
          order={modalState.order}
          sendState={
            modalState.order ? sendStates[modalState.order.id] : undefined
          }
          onClose={() => setModalState(null)}
          onDownload={downloadOrderFile}
          onSendToTelegram={handleSendToTelegram}
          onPrint={handlePrintOrder}
        />
      )}

      {printTarget && (
        <div id="print-sheet-target" className="hidden print:block">
          <img src={printTarget.blobUrl} alt={printTarget.fileName} />
        </div>
      )}
    </div>
  );
}
