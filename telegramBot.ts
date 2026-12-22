import sharp from 'sharp';

const DPI = 300;
const MAX_PAIRS_PER_SESSION = 10;
const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024; // 15 MB
const SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const PHOTO_BATCH_DEBOUNCE_MS = 700; // Groups rapid Front + Back album uploads into 1 reply
const FILE_PATH_RE = /^[a-zA-Z0-9/_.-]{1,200}$/;

type OrientationMode = 'normal' | 'reverse' | 'flip_reverse';
type OutputFormat = 'jpg' | 'png';
type DownGapLevel = 1 | 2 | 3 | 4;

const SIDE_GAP_PRESETS = [
  { label: 'none', px: 0 },
  { label: 'small', px: 54 },
  { label: 'medium', px: 90 },
  { label: 'large', px: 140 },
];

const DOWN_GAP_LEVELS: Record<DownGapLevel, number> = {
  1: 9,
  2: 15,
  3: 21,
  4: 27,
};

const TOP_MARGIN_PRESETS = [0, 15, 30, 60, 120];

interface LayoutSettings {
  mode: 'default' | 'custom';
  widthCm: number;
  heightCm: number;
  sideGapPx: number;
  downGapLevel: DownGapLevel;
  topMarginPx: number;
  format: OutputFormat;
}

const DEFAULT_SETTINGS: LayoutSettings = {
  mode: 'default',
  widthCm: 8.95,
  heightCm: 5.7,
  sideGapPx: 54,
  downGapLevel: 4,
  topMarginPx: 15,
  format: 'jpg',
};

interface CardPair {
  front?: Buffer;
  back?: Buffer;
}

interface PendingPhotoItem {
  fileId: string;
  caption: string;
}

interface UserSession {
  pairs: CardPair[];
  forceNextSlot: boolean;
  awaitingSizeInput: boolean;
  settings: LayoutSettings;
  savedSettings: LayoutSettings | null;
  lastPromptMessageId: number | null;
  pendingPhotos: PendingPhotoItem[];
  batchTimer: ReturnType<typeof setTimeout> | null;
  updatedAt: number;
}

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number };
    text?: string;
    caption?: string;
    photo?: Array<{ file_id: string; file_size?: number; width: number; height: number }>;
    document?: { file_id: string; mime_type?: string; file_size?: number; file_name?: string };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number };
    message?: {
      message_id: number;
      chat: { id: number };
    };
  };
}

export interface BotRuntimeState {
  running: boolean;
  starting: boolean;
  botUsername: string | null;
  lastError: string | null;
  lastStartedAt: number | null;
  activeSessions: number;
  processedOrders: number;
}

const sessions = new Map<number, UserSession>();

let running = false;
let starting = false;
let stopRequested = false;
let activeToken: string | null = null;
let botUsername: string | null = null;
let lastError: string | null = null;
let lastStartedAt: number | null = null;
let processedOrders = 0;
let updateOffset = 0;
let pollAbortController: AbortController | null = null;

function cloneSettings(s: LayoutSettings): LayoutSettings {
  return { ...s };
}

function cmToPx(cm: number): number {
  return Math.round(((cm * 10) / 25.4) * DPI);
}

function sideGapLabel(px: number): string {
  const m = SIDE_GAP_PRESETS.find((p) => p.px === px);
  return m ? `${m.label} (${px}px)` : `custom (${px}px)`;
}

function downGapPx(level: DownGapLevel): number {
  return DOWN_GAP_LEVELS[level];
}

function formatSettingsText(s: LayoutSettings): string {
  return (
    `Layout Settings (Auto-Saved)\n\n` +
    `Mode: ${s.mode.toUpperCase()}\n` +
    `Size: ${s.widthCm} x ${s.heightCm} cm\n` +
    `Gap (Sides): ${sideGapLabel(s.sideGapPx)}\n` +
    `Gap (Down): Level ${s.downGapLevel} (${downGapPx(s.downGapLevel)}px)\n` +
    `Margin Top: ${s.topMarginPx}px\n` +
    `Format: ${s.format.toUpperCase()} (${DPI} DPI)`
  );
}

function pruneSessions(): void {
  const now = Date.now();
  for (const [chatId, session] of sessions.entries()) {
    if (now - session.updatedAt > SESSION_TTL_MS) {
      if (session.batchTimer) clearTimeout(session.batchTimer);
      sessions.delete(chatId);
    }
  }
}

function getSession(chatId: number): UserSession {
  pruneSessions();
  let session = sessions.get(chatId);
  if (!session) {
    session = {
      pairs: [],
      forceNextSlot: false,
      awaitingSizeInput: false,
      settings: cloneSettings(DEFAULT_SETTINGS),
      savedSettings: null,
      lastPromptMessageId: null,
      pendingPhotos: [],
      batchTimer: null,
      updatedAt: Date.now(),
    };
    sessions.set(chatId, session);
  } else {
    session.updatedAt = Date.now();
  }
  return session;
}

function clearOrderData(chatId: number): void {
  const session = getSession(chatId);
  if (session.batchTimer) {
    clearTimeout(session.batchTimer);
    session.batchTimer = null;
  }
  session.pendingPhotos = [];
  session.pairs = [];
  session.forceNextSlot = false;
  session.awaitingSizeInput = false;
  session.lastPromptMessageId = null;
}

function pairLabel(p: CardPair): string {
  if (p.front && p.back) return 'Front + Back';
  if (p.front) return 'Front only';
  return 'Back only';
}

function orientationLabel(mode: OrientationMode): string {
  if (mode === 'reverse') return 'reverse';
  if (mode === 'flip_reverse') return 'flip + reverse';
  return 'normal';
}

function tgUrl(token: string, method: string): string {
  return `https://api.telegram.org/bot${encodeURIComponent(token)}/${method}`;
}

async function tgCall(
  token: string,
  method: string,
  payload?: Record<string, unknown>,
  signal?: AbortSignal
): Promise<{ ok: boolean; result?: unknown; error_code?: number; description?: string }> {
  const res = await fetch(tgUrl(token, method), {
    method: payload ? 'POST' : 'GET',
    headers: payload ? { 'Content-Type': 'application/json' } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
    signal,
  });

  const data = (await res.json()) as {
    ok?: boolean;
    result?: unknown;
    error_code?: number;
    description?: string;
  };
  return {
    ok: Boolean(data.ok),
    result: data.result,
    error_code: data.error_code ?? (res.ok ? undefined : res.status),
    description: data.description,
  };
}

async function sendChatAction(
  token: string,
  chatId: number,
  action: 'typing' | 'upload_document'
): Promise<void> {
  await tgCall(token, 'sendChatAction', { chat_id: chatId, action }).catch(() => {});
}

// Persistent English reply keyboard matching screenshot controls
function mainReplyKeyboard(): Record<string, unknown> {
  return {
    keyboard: [
      [{ text: 'Start' }, { text: 'Status' }],
      [{ text: 'Settings' }, { text: 'Next ID' }],
      [{ text: 'Reset' }, { text: 'Print' }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

function settingsInlineKeyboard(s: LayoutSettings): Record<string, unknown> {
  return {
    inline_keyboard: [
      [
        {
          text: `Mode: ${s.mode === 'default' ? 'Default' : 'Custom'}`,
          callback_data: 'set:mode',
        },
      ],
      [
        { text: 'Set Size (W x H)', callback_data: 'set:size' },
        { text: `Down Gap (1-4): L${s.downGapLevel}`, callback_data: 'set:downgap' },
      ],
      [
        { text: `Side Gap: ${s.sideGapPx}px`, callback_data: 'set:sidegap' },
        { text: `Top Margin: ${s.topMarginPx}px`, callback_data: 'set:topmargin' },
      ],
      [
        { text: `Format: ${s.format.toUpperCase()}`, callback_data: 'set:format' },
        { text: 'Save current size', callback_data: 'set:save' },
      ],
      [{ text: 'Close Settings', callback_data: 'set:close' }],
    ],
  };
}

function sizePresetKeyboard(): Record<string, unknown> {
  return {
    inline_keyboard: [
      [{ text: '8.95 x 5.7 cm (Default)', callback_data: 'size:8.95x5.7' }],
      [{ text: '8.56 x 5.4 cm (CR80)', callback_data: 'size:8.56x5.4' }],
      [{ text: '9.0 x 6.0 cm (Wide)', callback_data: 'size:9.0x6.0' }],
      [{ text: 'Back to Settings', callback_data: 'set:open' }],
    ],
  };
}

function orientationKeyboard(switchTarget?: { pairIdx: number; current: 'front' | 'back' }): Record<string, unknown> {
  const rows: Array<Array<{ text: string; callback_data: string }>> = [];
  if (switchTarget) {
    const nextLabel = switchTarget.current === 'front' ? 'Back' : 'Front';
    rows.push([
      {
        text: `Switch ID #${switchTarget.pairIdx + 1} to ${nextLabel}`,
        callback_data: `swapside:${switchTarget.pairIdx}`,
      },
    ]);
  }
  rows.push([
    { text: 'Normal', callback_data: 'gen:normal' },
    { text: 'Reverse', callback_data: 'gen:reverse' },
  ]);
  rows.push([{ text: 'Flip + Reverse', callback_data: 'gen:flip_reverse' }]);
  rows.push([
    { text: 'Next ID', callback_data: 'next_id' },
    { text: 'Reset & Start Over', callback_data: 'reset' },
  ]);
  return { inline_keyboard: rows };
}

function resetKeyboard(): Record<string, unknown> {
  return {
    inline_keyboard: [[{ text: 'Reset & Start Over', callback_data: 'reset' }]],
  };
}

async function deleteMessageSafe(token: string, chatId: number, messageId: number): Promise<void> {
  await tgCall(token, 'deleteMessage', { chat_id: chatId, message_id: messageId }).catch(() => {});
}

async function sendText(
  token: string,
  chatId: number,
  text: string,
  replyMarkup?: Record<string, unknown>
): Promise<number | null> {
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    reply_markup: replyMarkup ?? mainReplyKeyboard(),
  };
  const res = await tgCall(token, 'sendMessage', payload);
  if (res.ok && res.result && typeof res.result === 'object') {
    const msgId = (res.result as { message_id?: number }).message_id;
    return typeof msgId === 'number' ? msgId : null;
  }
  return null;
}

/**
 * Ensures ONLY ONE orientation prompt message stays visible in the chat at a time.
 * Deletes any previous prompt message before posting the updated single message.
 */
async function replaceOrientationPrompt(
  token: string,
  chatId: number,
  text: string,
  replyMarkup: Record<string, unknown>
): Promise<void> {
  const session = getSession(chatId);
  const oldId = session.lastPromptMessageId;
  if (oldId) {
    await deleteMessageSafe(token, chatId, oldId);
    session.lastPromptMessageId = null;
  }
  const newId = await sendText(token, chatId, text, replyMarkup);
  session.lastPromptMessageId = newId;
}

async function sendSettingsPanel(token: string, chatId: number): Promise<void> {
  const session = getSession(chatId);
  await tgCall(token, 'sendMessage', {
    chat_id: chatId,
    text: formatSettingsText(session.settings),
    reply_markup: settingsInlineKeyboard(session.settings),
  });
}

async function updateSettingsPanel(
  token: string,
  chatId: number,
  messageId: number
): Promise<void> {
  const session = getSession(chatId);
  await tgCall(token, 'editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text: formatSettingsText(session.settings),
    reply_markup: settingsInlineKeyboard(session.settings),
  });
}

async function downloadTelegramFile(token: string, fileId: string): Promise<Buffer> {
  const info = await tgCall(token, 'getFile', { file_id: fileId });
  if (!info.ok || !info.result || typeof info.result !== 'object') {
    throw new Error('Could not retrieve image metadata from Telegram.');
  }
  const filePath = (info.result as { file_path?: string }).file_path;
  if (!filePath || !FILE_PATH_RE.test(filePath) || filePath.includes('..')) {
    throw new Error('Invalid Telegram file path.');
  }

  const downloadUrl = `https://api.telegram.org/file/bot${encodeURIComponent(token)}/${filePath}`;
  const res = await fetch(downloadUrl);
  if (!res.ok) {
    throw new Error('Could not download the uploaded photo from Telegram.');
  }
  const contentLength = Number(res.headers.get('content-length') || 0);
  if (contentLength > MAX_DOWNLOAD_BYTES) {
    throw new Error('Photo is larger than the 15 MB limit.');
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length === 0 || buf.length > MAX_DOWNLOAD_BYTES) {
    throw new Error('Photo size is invalid or exceeds 15 MB.');
  }
  return buf;
}

async function renderCardSlot(
  rawBuffer: Buffer,
  cardW: number,
  cardH: number,
  mirrorHorizontal: boolean
): Promise<Buffer> {
  let pipeline = sharp(rawBuffer)
    .rotate()
    .resize(cardW, cardH, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    });

  if (mirrorHorizontal) {
    pipeline = pipeline.flop();
  }

  const borderSvg = Buffer.from(
    `<svg width="${cardW}" height="${cardH}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect x="1" y="1" width="${cardW - 2}" height="${cardH - 2}" fill="none" stroke="rgba(15,23,42,0.22)" stroke-width="2"/>` +
      `</svg>`
  );

  return pipeline
    .composite([{ input: borderSvg, left: 0, top: 0 }])
    .toBuffer();
}

async function buildPrintSheet(
  pairs: CardPair[],
  mode: OrientationMode,
  settings: LayoutSettings
): Promise<Buffer> {
  const cardW = cmToPx(settings.widthCm);
  const cardH = cmToPx(settings.heightCm);
  const sideGap = settings.sideGapPx;
  const downGap = downGapPx(settings.downGapLevel);
  const topMargin = settings.topMarginPx;
  const sideMargin = Math.max(15, topMargin);
  const bottomMargin = Math.max(15, topMargin);

  const count = pairs.length;
  const width = sideMargin * 2 + cardW * 2 + sideGap;
  const height = topMargin + cardH * count + downGap * (count - 1) + bottomMargin;

  const mirror = mode === 'flip_reverse';
  const swapSides = mode === 'reverse' || mode === 'flip_reverse';

  const composites: Array<{ input: Buffer; left: number; top: number }> = [];

  for (let i = 0; i < count; i++) {
    const pair = pairs[i];
    const leftRaw = swapSides ? pair.back : pair.front;
    const rightRaw = swapSides ? pair.front : pair.back;
    const y = topMargin + i * (cardH + downGap);

    if (leftRaw) {
      const leftBuf = await renderCardSlot(leftRaw, cardW, cardH, mirror);
      composites.push({ input: leftBuf, left: sideMargin, top: y });
    }
    if (rightRaw) {
      const rightBuf = await renderCardSlot(rightRaw, cardW, cardH, mirror);
      composites.push({ input: rightBuf, left: sideMargin + cardW + sideGap, top: y });
    }
  }

  const sheet = sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .composite(composites)
    .withMetadata({ density: DPI });

  if (settings.format === 'png') {
    return sheet.png().toBuffer();
  }
  return sheet.jpeg({ quality: 95 }).toBuffer();
}

async function sendOrderDocument(
  token: string,
  chatId: number,
  fileBuffer: Buffer,
  fileName: string,
  idCount: number,
  mode: OrientationMode,
  settings: LayoutSettings
): Promise<void> {
  const mimeType = settings.format === 'png' ? 'image/png' : 'image/jpeg';
  const caption =
    `High-quality ${settings.format.toUpperCase()} generated with ${idCount} ID(s) (${orientationLabel(mode)})\n` +
    `${DPI} DPI · ${settings.widthCm} x ${settings.heightCm} cm - Ready for printing`;

  const formData = new FormData();
  formData.append('chat_id', String(chatId));
  formData.append('caption', caption);
  formData.append('reply_markup', JSON.stringify(resetKeyboard()));
  formData.append(
    'document',
    new Blob([new Uint8Array(fileBuffer)], { type: mimeType }),
    fileName
  );

  const res = await fetch(tgUrl(token, 'sendDocument'), {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    throw new Error(`Failed to send generated ${settings.format.toUpperCase()} back to Telegram.`);
  }
}

async function handleGenerateOrder(
  token: string,
  chatId: number,
  mode: OrientationMode
): Promise<void> {
  const session = getSession(chatId);
  const activePairs = session.pairs.filter((p) => Boolean(p.front || p.back));
  if (activePairs.length === 0) {
    await sendText(
      token,
      chatId,
      'No ID photos uploaded yet.\nSend a FRONT photo, a BACK photo, or both first.'
    );
    return;
  }

  // Use native Telegram upload status instead of an extra spammy text message
  await sendChatAction(token, chatId, 'upload_document');

  const fileBuffer = await buildPrintSheet(activePairs, mode, session.settings);
  const fileName = `pub_${activePairs.length}ids_${mode}_${Date.now()}.${session.settings.format}`;

  await sendOrderDocument(
    token,
    chatId,
    fileBuffer,
    fileName,
    activePairs.length,
    mode,
    session.settings
  );
  processedOrders += 1;
}

/**
 * Processes a debounced batch of uploaded photos so sending Front + Back together
 * yields ONE clean status message and ONE button keyboard (never duplicated).
 */
async function flushPhotoBatch(token: string, chatId: number): Promise<void> {
  const session = getSession(chatId);
  session.batchTimer = null;
  const batch = session.pendingPhotos.splice(0, session.pendingPhotos.length);
  if (batch.length === 0) return;

  await sendChatAction(token, chatId, 'typing');

  let lastPairIdx = -1;
  let lastAssignedSide: 'front' | 'back' = 'front';

  for (const item of batch) {
    const capLower = item.caption.toLowerCase();
    const hintBack = capLower.includes('back') && !capLower.includes('front');
    const hintFront = capLower.includes('front') && !capLower.includes('back');

    const lastPair = session.pairs[session.pairs.length - 1];
    const canFillLast =
      !session.forceNextSlot && Boolean(lastPair && (!lastPair.front || !lastPair.back));

    if (!canFillLast && session.pairs.length >= MAX_PAIRS_PER_SESSION) {
      break;
    }

    const photoBuf = await downloadTelegramFile(token, item.fileId);

    if (canFillLast && lastPair) {
      lastPairIdx = session.pairs.length - 1;
      if (hintBack && !lastPair.back) {
        lastPair.back = photoBuf;
        lastAssignedSide = 'back';
      } else if (hintFront && !lastPair.front) {
        lastPair.front = photoBuf;
        lastAssignedSide = 'front';
      } else if (lastPair.front && !lastPair.back) {
        lastPair.back = photoBuf;
        lastAssignedSide = 'back';
      } else {
        lastPair.front = photoBuf;
        lastAssignedSide = 'front';
      }
    } else {
      lastAssignedSide = hintBack ? 'back' : 'front';
      const newPair: CardPair =
        lastAssignedSide === 'back' ? { back: photoBuf } : { front: photoBuf };
      session.pairs.push(newPair);
      lastPairIdx = session.pairs.length - 1;
    }

    session.forceNextSlot = false;
  }

  if (lastPairIdx < 0) {
    await replaceOrientationPrompt(
      token,
      chatId,
      `Maximum ${MAX_PAIRS_PER_SESSION} IDs reached for one order.\nChoose orientation below or tap Reset.`,
      orientationKeyboard()
    );
    return;
  }

  const pair = session.pairs[lastPairIdx];
  const total = session.pairs.length;
  const status = pairLabel(pair);
  const sideText = lastAssignedSide === 'front' ? 'Front' : 'Back';

  if (status === 'Front + Back') {
    await replaceOrientationPrompt(
      token,
      chatId,
      `ID #${lastPairIdx + 1} complete (${status})!\n` +
        `Total: ${total} ID(s) · ${session.settings.widthCm} x ${session.settings.heightCm} cm · ${session.settings.format.toUpperCase()} (${DPI} DPI)\n\n` +
        'Choose printing orientation:',
      orientationKeyboard()
    );
  } else {
    const missing = lastAssignedSide === 'front' ? 'Back' : 'Front';
    await replaceOrientationPrompt(
      token,
      chatId,
      `${sideText} #${lastPairIdx + 1} received!\n` +
        `Send the ${missing} photo to pair it — OR print this ${sideText}-only ID now:`,
      orientationKeyboard({ pairIdx: lastPairIdx, current: lastAssignedSide })
    );
  }
}

function enqueueIncomingPhoto(
  token: string,
  chatId: number,
  fileId: string,
  caption = ''
): void {
  const session = getSession(chatId);
  session.pendingPhotos.push({ fileId, caption });

  if (session.batchTimer) {
    clearTimeout(session.batchTimer);
  }

  void sendChatAction(token, chatId, 'typing');
  session.batchTimer = setTimeout(() => {
    flushPhotoBatch(token, chatId).catch(() => {
      void sendText(
        token,
        chatId,
        'Sorry, I could not process that photo. Please send a clear JPG or PNG image.'
      ).catch(() => {});
    });
  }, PHOTO_BATCH_DEBOUNCE_MS);
}

async function handleStatus(token: string, chatId: number): Promise<void> {
  const session = getSession(chatId);
  const listText =
    session.pairs.length === 0
      ? 'No IDs uploaded yet.'
      : session.pairs
          .map((p, i) => `ID #${i + 1}: ${pairLabel(p)}`)
          .join('\n');

  await sendText(
    token,
    chatId,
    `Order Status (${session.pairs.length} IDs)\n${listText}\n\n` +
      formatSettingsText(session.settings)
  );
}

async function processUpdate(token: string, update: TelegramUpdate): Promise<void> {
  if (update.callback_query) {
    const query = update.callback_query;
    const chatId = query.message?.chat.id;
    const msgId = query.message?.message_id;
    const data = query.data || '';

    await tgCall(token, 'answerCallbackQuery', { callback_query_id: query.id }).catch(() => {});
    if (!chatId) return;
    const session = getSession(chatId);

    if (data === 'reset') {
      clearOrderData(chatId);
      await sendText(
        token,
        chatId,
        'Reset done. Your data cleared.\nSend a FRONT or BACK ID photo anytime to start a new order.'
      );
      return;
    }

    if (data === 'next_id') {
      session.forceNextSlot = true;
      await sendText(
        token,
        chatId,
        `Ready for ID #${session.pairs.length + 1}. Send a Front photo, a Back photo, or both.`
      );
      return;
    }

    if (data.startsWith('swapside:')) {
      const idx = Number(data.split(':')[1]);
      if (Number.isInteger(idx) && session.pairs[idx]) {
        const p = session.pairs[idx];
        const tmp = p.front;
        p.front = p.back;
        p.back = tmp;
        const nowLabel = pairLabel(p);
        await replaceOrientationPrompt(
          token,
          chatId,
          `Updated ID #${idx + 1} to: ${nowLabel}.`,
          orientationKeyboard(
            p.front && p.back
              ? undefined
              : { pairIdx: idx, current: p.front ? 'front' : 'back' }
          )
        );
      }
      return;
    }

    if (data === 'gen:normal' || data === 'gen:reverse' || data === 'gen:flip_reverse') {
      await handleGenerateOrder(token, chatId, data.slice(4) as OrientationMode);
      return;
    }

    if (data === 'set:open' && msgId) {
      session.awaitingSizeInput = false;
      await updateSettingsPanel(token, chatId, msgId);
      return;
    }
    if (data === 'set:mode' && msgId) {
      if (session.settings.mode === 'default') {
        session.settings.mode = 'custom';
      } else {
        session.settings = cloneSettings(session.savedSettings ?? DEFAULT_SETTINGS);
        session.settings.mode = 'default';
      }
      await updateSettingsPanel(token, chatId, msgId);
      return;
    }
    if (data === 'set:downgap' && msgId) {
      session.settings.downGapLevel = (((session.settings.downGapLevel % 4) + 1) as DownGapLevel);
      session.settings.mode = 'custom';
      await updateSettingsPanel(token, chatId, msgId);
      return;
    }
    if (data === 'set:sidegap' && msgId) {
      const idx = SIDE_GAP_PRESETS.findIndex((p) => p.px === session.settings.sideGapPx);
      session.settings.sideGapPx = SIDE_GAP_PRESETS[(idx + 1) % SIDE_GAP_PRESETS.length].px;
      session.settings.mode = 'custom';
      await updateSettingsPanel(token, chatId, msgId);
      return;
    }
    if (data === 'set:topmargin' && msgId) {
      const idx = TOP_MARGIN_PRESETS.indexOf(session.settings.topMarginPx);
      session.settings.topMarginPx = TOP_MARGIN_PRESETS[(idx + 1) % TOP_MARGIN_PRESETS.length];
      session.settings.mode = 'custom';
      await updateSettingsPanel(token, chatId, msgId);
      return;
    }
    if (data === 'set:format' && msgId) {
      session.settings.format = session.settings.format === 'jpg' ? 'png' : 'jpg';
      await updateSettingsPanel(token, chatId, msgId);
      return;
    }
    if (data === 'set:save' && msgId) {
      session.savedSettings = cloneSettings(session.settings);
      await updateSettingsPanel(token, chatId, msgId);
      await sendText(
        token,
        chatId,
        `Saved current size: ${session.settings.widthCm} x ${session.settings.heightCm} cm (${session.settings.format.toUpperCase()}).`
      );
      return;
    }
    if (data === 'set:size' && msgId) {
      session.awaitingSizeInput = true;
      await tgCall(token, 'editMessageText', {
        chat_id: chatId,
        message_id: msgId,
        text:
          'Choose a card size preset below, OR send a custom size in centimeters (example: 8.95 x 5.7):',
        reply_markup: sizePresetKeyboard(),
      });
      return;
    }
    if (data.startsWith('size:') && msgId) {
      const raw = data.slice(5).split('x');
      const w = Number.parseFloat(raw[0]);
      const h = Number.parseFloat(raw[1]);
      if (Number.isFinite(w) && Number.isFinite(h)) {
        session.settings.widthCm = w;
        session.settings.heightCm = h;
        session.settings.mode = w === 8.95 && h === 5.7 ? 'default' : 'custom';
        session.awaitingSizeInput = false;
      }
      await updateSettingsPanel(token, chatId, msgId);
      return;
    }
    if (data === 'set:close' && msgId) {
      session.awaitingSizeInput = false;
      await tgCall(token, 'editMessageText', {
        chat_id: chatId,
        message_id: msgId,
        text: 'Settings closed (auto-saved).',
      });
      return;
    }
    return;
  }

  const msg = update.message;
  if (!msg) return;
  const chatId = msg.chat.id;
  const session = getSession(chatId);

  if (Array.isArray(msg.photo) && msg.photo.length > 0) {
    const best = msg.photo[msg.photo.length - 1];
    enqueueIncomingPhoto(token, chatId, best.file_id, msg.caption || '');
    return;
  }

  if (msg.document && msg.document.mime_type?.startsWith('image/')) {
    enqueueIncomingPhoto(token, chatId, msg.document.file_id, msg.caption || '');
    return;
  }

  const rawText = (msg.text || '').trim();
  const cmd = rawText.toLowerCase();

  if (session.awaitingSizeInput) {
    const match = rawText.match(/^(\d+(?:\.\d+)?)\s*[x×*,\s]\s*(\d+(?:\.\d+)?)$/i);
    if (match) {
      const w = Number.parseFloat(match[1]);
      const h = Number.parseFloat(match[2]);
      if (w >= 4 && w <= 20 && h >= 3 && h <= 20) {
        session.settings.widthCm = Number(w.toFixed(2));
        session.settings.heightCm = Number(h.toFixed(2));
        session.settings.mode = 'custom';
        session.awaitingSizeInput = false;
        await sendText(token, chatId, `Size updated to ${session.settings.widthCm} x ${session.settings.heightCm} cm.`);
        await sendSettingsPanel(token, chatId);
        return;
      }
    }
  }

  if (cmd === '/start' || cmd === 'start' || cmd.startsWith('/start ')) {
    clearOrderData(chatId);
    await sendText(
      token,
      chatId,
      'Welcome to OrderBot!\n\n' +
        'You can send FRONT only, BACK only (even first), or FRONT + BACK.\n' +
        `Default: ${session.settings.widthCm} x ${session.settings.heightCm} cm · ${session.settings.format.toUpperCase()} (${DPI} DPI).\n\n` +
        'Use the buttons below for Settings, Status, Next ID, Print, or Reset.'
    );
    return;
  }

  if (cmd === '/settings' || cmd === 'settings') {
    await sendSettingsPanel(token, chatId);
    return;
  }

  if (cmd === '/status' || cmd === 'status') {
    await handleStatus(token, chatId);
    return;
  }

  if (cmd === '/next' || cmd === 'next id' || cmd === 'next') {
    session.forceNextSlot = true;
    await sendText(
      token,
      chatId,
      `Ready for ID #${session.pairs.length + 1}. Send a Front photo, a Back photo, or both.`
    );
    return;
  }

  if (cmd === '/print' || cmd === 'print') {
    if (session.pairs.length === 0) {
      await sendText(token, chatId, 'No ID photos uploaded yet. Send a Front or Back photo first.');
      return;
    }
    await replaceOrientationPrompt(
      token,
      chatId,
      `${session.pairs.length} ID(s) ready to print (${session.settings.widthCm} x ${session.settings.heightCm} cm · ${session.settings.format.toUpperCase()}).\nChoose orientation:`,
      orientationKeyboard()
    );
    return;
  }

  if (cmd === '/reset' || cmd === 'reset' || cmd === 'clear') {
    clearOrderData(chatId);
    await sendText(
      token,
      chatId,
      'Reset done. Your data cleared.\nSend a FRONT or BACK ID photo anytime to start a new order.'
    );
    return;
  }

  if (cmd === '/help' || cmd === 'help') {
    await sendText(
      token,
      chatId,
      'OrderBot Guide (English Only):\n' +
        '1. Send Front only, Back only (caption "back" or tap Switch), or Front + Back.\n' +
        '2. Tap Next ID to add another ID.\n' +
        '3. Tap Settings to adjust Mode, Size (W x H), Down Gap, Side Gap, Top Margin, or Format.\n' +
        '4. Tap Print to pick Normal, Reverse, or Flip + Reverse.\n' +
        '5. Tap Reset to clear all uploaded data.'
    );
    return;
  }

  if (cmd === 'normal' || cmd === '1') {
    await handleGenerateOrder(token, chatId, 'normal');
    return;
  }
  if (cmd === 'reverse' || cmd === 'rev' || cmd === '2') {
    await handleGenerateOrder(token, chatId, 'reverse');
    return;
  }
  if (cmd === 'flip' || cmd === 'flip + reverse' || cmd === 'mirror' || cmd === '3') {
    await handleGenerateOrder(token, chatId, 'flip_reverse');
    return;
  }

  await sendText(
    token,
    chatId,
    session.pairs.length > 0
      ? `${session.pairs.length} ID(s) in queue. Send another photo or tap Print, Settings, Status, Next ID, or Reset.`
      : 'Send a Front photo, a Back photo, or tap Settings to adjust layout.'
  );
}

async function pollLoop(token: string): Promise<void> {
  while (!stopRequested && activeToken === token) {
    try {
      pollAbortController = new AbortController();
      const res = await tgCall(
        token,
        'getUpdates',
        {
          offset: updateOffset,
          timeout: 25,
          allowed_updates: ['message', 'callback_query'],
        },
        pollAbortController.signal
      );

      if (!res.ok) {
        if (res.error_code === 401 || res.error_code === 404) {
          lastError = 'Telegram rejected TELEGRAM_BOT_TOKEN. Check Settings > Secrets.';
          running = false;
          return;
        }
        if (res.error_code === 409) {
          lastError = 'Another instance is polling this bot token. Retrying shortly.';
          await new Promise((r) => setTimeout(r, 15000));
          continue;
        }
        lastError = 'Telegram polling returned an error. Retrying...';
        await new Promise((r) => setTimeout(r, 4000));
        continue;
      }

      lastError = null;
      const updates = Array.isArray(res.result) ? (res.result as TelegramUpdate[]) : [];
      for (const update of updates) {
        updateOffset = Math.max(updateOffset, update.update_id + 1);
        try {
          await processUpdate(token, update);
        } catch {
          const chatId =
            update.message?.chat.id ?? update.callback_query?.message?.chat.id;
          if (chatId) {
            await sendText(
              token,
              chatId,
              'Sorry, I could not process that photo. Please send a clear JPG or PNG image.'
            ).catch(() => {});
          }
        }
      }
    } catch (err) {
      if (stopRequested) break;
      const name = err instanceof Error ? err.name : '';
      if (name === 'AbortError') break;
      lastError = 'Connection hiccup while polling Telegram. Reconnecting...';
      await new Promise((r) => setTimeout(r, 4000));
    }
  }
  running = false;
}

export async function startTelegramBot(): Promise<BotRuntimeState> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  if (!token) {
    lastError = 'TELEGRAM_BOT_TOKEN is not set in Settings > Secrets.';
    return getTelegramBotState();
  }

  if (running && activeToken === token) {
    return getTelegramBotState();
  }

  if (starting) {
    return getTelegramBotState();
  }

  stopTelegramBot();
  starting = true;
  stopRequested = false;
  lastError = null;

  try {
    const me = await tgCall(token, 'getMe');
    if (!me.ok || !me.result || typeof me.result !== 'object') {
      lastError =
        me.error_code === 401 || me.error_code === 404
          ? 'Telegram rejected TELEGRAM_BOT_TOKEN. Verify it in Settings > Secrets.'
          : 'Could not verify the bot token with Telegram.';
      return getTelegramBotState();
    }

    const userInfo = me.result as { username?: string };
    botUsername = userInfo.username || null;
    activeToken = token;

    await tgCall(token, 'deleteWebhook', { drop_pending_updates: false }).catch(() => {});

    await tgCall(token, 'setMyCommands', {
      commands: [
        { command: 'start', description: 'Start a new ID order' },
        { command: 'settings', description: 'Open layout settings' },
        { command: 'status', description: 'Check order status' },
        { command: 'next', description: 'Move to next ID slot' },
        { command: 'print', description: 'Choose print orientation' },
        { command: 'reset', description: 'Clear uploaded IDs' },
        { command: 'help', description: 'Show usage guide' },
      ],
    }).catch(() => {});

    running = true;
    lastStartedAt = Date.now();
    void pollLoop(token);
  } catch {
    lastError = 'Network error while connecting to Telegram Bot API.';
  } finally {
    starting = false;
  }

  return getTelegramBotState();
}

export function stopTelegramBot(): void {
  stopRequested = true;
  running = false;
  activeToken = null;
  if (pollAbortController) {
    pollAbortController.abort();
    pollAbortController = null;
  }
}

export function getTelegramBotState(): BotRuntimeState {
  pruneSessions();
  return {
    running,
    starting,
    botUsername,
    lastError,
    lastStartedAt,
    activeSessions: sessions.size,
    processedOrders,
  };
}
