import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getTelegramBotState,
  startTelegramBot,
  stopTelegramBot,
} from './telegramBot.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_ORIENTATIONS = new Set(['normal', 'reverse', 'flip_reverse']);
const ALLOWED_FILENAME_RE = /^[a-zA-Z0-9._-]{3,120}\.(jpg|png)$/;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

function getTelegramConfig(): { token: string; chatId: string } {
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  return { token, chatId };
}

function isValidChatId(chatId: string): boolean {
  return /^-?\d{5,20}$/.test(chatId) || /^@[a-zA-Z0-9_]{5,32}$/.test(chatId);
}

function orientationLabel(mode: string): string {
  if (mode === 'reverse') return 'reverse';
  if (mode === 'flip_reverse') return 'flip + reverse';
  return 'normal';
}

function sanitizeTelegramError(status: number, fallback: string): string {
  if (status === 401 || status === 404) {
    return 'Telegram rejected the bot token. Check TELEGRAM_BOT_TOKEN in Secrets.';
  }
  if (status === 400) {
    return 'Telegram rejected the request. Check TELEGRAM_CHAT_ID and confirm you started a chat with the bot.';
  }
  if (status === 403) {
    return 'The bot is blocked or lacks permission to send messages to that chat.';
  }
  if (status === 429) {
    return 'Telegram rate limit reached. Please wait a few seconds and try again.';
  }
  return fallback;
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '22mb' }));

// Lightweight health / uptime endpoints for UptimeRobot or cron-job.org
app.get(['/health', '/ping'], (_req: Request, res: Response) => {
  const bot = getTelegramBotState();
  res.status(200).json({
    ok: true,
    status: 'alive',
    uptimeSeconds: Math.floor(process.uptime()),
    botRunning: bot.running,
  });
});

// Status endpoint — never returns secret values
app.get('/api/telegram/status', (_req: Request, res: Response) => {
  const { token, chatId } = getTelegramConfig();
  const hasToken = token.length > 0;
  const hasChatId = chatId.length > 0 && isValidChatId(chatId);
  res.json({
    configured: hasToken && hasChatId,
    hasToken,
    hasChatId,
    bot: getTelegramBotState(),
  });
});

// Start or restart the live Telegram bot polling listener
app.post('/api/telegram/start', async (_req: Request, res: Response) => {
  const { token } = getTelegramConfig();
  if (!token) {
    res.status(400).json({
      ok: false,
      error:
        'TELEGRAM_BOT_TOKEN is not configured yet. Add it in Settings > Secrets, then restart the app.',
      bot: getTelegramBotState(),
    });
    return;
  }

  const state = await startTelegramBot();
  if (!state.running) {
    res.status(502).json({
      ok: false,
      error: state.lastError || 'Could not start the Telegram bot listener.',
      bot: state,
    });
    return;
  }

  res.json({
    ok: true,
    message: state.botUsername
      ? `Bot started and listening as @${state.botUsername}.`
      : 'Bot started and listening for Telegram messages.',
    bot: state,
  });
});

// Stop the live Telegram bot polling listener
app.post('/api/telegram/stop', (_req: Request, res: Response) => {
  stopTelegramBot();
  res.json({
    ok: true,
    message: 'Telegram bot listener stopped.',
    bot: getTelegramBotState(),
  });
});

// Send a short test message to verify bot connection
app.post('/api/telegram/test', async (_req: Request, res: Response) => {
  const { token, chatId } = getTelegramConfig();
  if (!token || !chatId || !isValidChatId(chatId)) {
    res.status(400).json({
      ok: false,
      error:
        'TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not configured on the server yet. Add them in Settings > Secrets.',
    });
    return;
  }

  try {
    const endpoint = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: 'OrderBot is connected and ready to receive print-ready ID order sheets.',
      }),
    });

    if (!response.ok) {
      res.status(502).json({
        ok: false,
        error: sanitizeTelegramError(
          response.status,
          'Could not deliver the test message to Telegram.'
        ),
      });
      return;
    }

    res.json({ ok: true, message: 'Test message sent to Telegram.' });
  } catch {
    res.status(502).json({
      ok: false,
      error: 'Network error while contacting Telegram API.',
    });
  }
});

// Send a generated 300/600 DPI print-ready JPG order document to Telegram
app.post('/api/telegram/send-order', async (req: Request, res: Response) => {
  const { token, chatId } = getTelegramConfig();
  if (!token || !chatId || !isValidChatId(chatId)) {
    res.status(400).json({
      ok: false,
      error:
        'TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not configured on the server yet. Add them in Settings > Secrets.',
    });
    return;
  }

  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object') {
    res.status(400).json({ ok: false, error: 'Invalid request body.' });
    return;
  }

  const rawFileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
  const orientation = typeof body.orientation === 'string' ? body.orientation : '';
  const dpi = Number(body.dpi);
  const idCount = Number(body.idCount);
  const pageNumber = Number(body.pageNumber ?? 1);
  const totalPages = Number(body.totalPages ?? 1);
  const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';

  if (!ALLOWED_FILENAME_RE.test(rawFileName)) {
    res.status(400).json({ ok: false, error: 'Invalid order filename.' });
    return;
  }
  const isPng = rawFileName.toLowerCase().endsWith('.png');
  const mimeType = isPng ? 'image/png' : 'image/jpeg';
  const formatLabel = isPng ? 'PNG' : 'JPG';

  if (!ALLOWED_ORIENTATIONS.has(orientation)) {
    res.status(400).json({ ok: false, error: 'Invalid orientation mode.' });
    return;
  }
  if (!Number.isInteger(dpi) || (dpi !== 300 && dpi !== 600)) {
    res.status(400).json({ ok: false, error: 'Invalid print DPI value.' });
    return;
  }
  if (!Number.isInteger(idCount) || idCount < 1 || idCount > 50) {
    res.status(400).json({ ok: false, error: 'Invalid ID count.' });
    return;
  }
  if (!imageBase64 || imageBase64.length > 21 * 1024 * 1024) {
    res.status(400).json({ ok: false, error: 'Image payload is missing or too large.' });
    return;
  }

  const stripped = imageBase64.replace(/^data:image\/(jpeg|png);base64,/, '');
  const buffer = Buffer.from(stripped, 'base64');

  const validJpeg =
    !isPng &&
    buffer.length >= 100 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;
  const validPng =
    isPng &&
    buffer.length >= 100 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;

  if (buffer.length > MAX_IMAGE_BYTES || (!validJpeg && !validPng)) {
    res.status(400).json({
      ok: false,
      error: `Uploaded data is not a valid ${formatLabel} image within the 15 MB limit.`,
    });
    return;
  }

  const pageLine =
    Number.isInteger(totalPages) && totalPages > 1 && Number.isInteger(pageNumber)
      ? ` (Page ${pageNumber}/${totalPages})`
      : '';
  const caption =
    `High-quality ${formatLabel} generated with ${idCount} ID(s) (${orientationLabel(orientation)})${pageLine}\n` +
    `${dpi} DPI - Ready for printing`;

  try {
    const formData = new FormData();
    formData.append('chat_id', chatId);
    formData.append('caption', caption);
    formData.append(
      'document',
      new Blob([new Uint8Array(buffer)], { type: mimeType }),
      rawFileName
    );

    const endpoint = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendDocument`;
    const response = await fetch(endpoint, {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      res.status(502).json({
        ok: false,
        error: sanitizeTelegramError(
          response.status,
          'Could not upload order JPG to Telegram.'
        ),
      });
      return;
    }

    res.json({
      ok: true,
      fileName: rawFileName,
      message: 'Order JPG sent to Telegram.',
    });
  } catch {
    res.status(502).json({
      ok: false,
      error: 'Network error while sending order JPG to Telegram.',
    });
  }
});

// JSON error guard (e.g. payload too large)
app.use(
  (
    err: { type?: string; status?: number },
    _req: Request,
    res: Response,
    next: () => void
  ) => {
    if (err && err.type === 'entity.too.large') {
      res.status(413).json({
        ok: false,
        error: 'Image file is too large. Try lowering DPI to 300 or reducing batch size.',
      });
      return;
    }
    if (err && typeof err.status === 'number' && err.status >= 400 && err.status < 500) {
      res.status(err.status).json({ ok: false, error: 'Malformed request.' });
      return;
    }
    next();
  }
);

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OrderBot server listening on http://localhost:${PORT}`);
    if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_TOKEN.trim()) {
      void startTelegramBot().then((state) => {
        if (state.running) {
          console.log(
            `Telegram bot listening${state.botUsername ? ` as @${state.botUsername}` : ''}`
          );
        } else if (state.lastError) {
          console.warn(`Telegram bot did not start: ${state.lastError}`);
        }
      });
    }
  });

  process.on('SIGINT', () => {
    stopTelegramBot();
    process.exit(0);
  });
  process.on('SIGTERM', () => {
    stopTelegramBot();
    process.exit(0);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'Unknown error');
  process.exit(1);
});
