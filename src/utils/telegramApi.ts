import type { GeneratedOrder, TelegramStatus } from '../types/order';

export async function fetchTelegramStatus(): Promise<TelegramStatus> {
  try {
    const res = await fetch('/api/telegram/status');
    if (!res.ok) {
      return { configured: false, hasToken: false, hasChatId: false };
    }
    return (await res.json()) as TelegramStatus;
  } catch {
    return { configured: false, hasToken: false, hasChatId: false };
  }
}

export async function sendTelegramTestMessage(): Promise<{
  ok: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/telegram/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = (await res.json()) as {
      ok?: boolean;
      message?: string;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || 'Could not send test message.',
      };
    }
    return { ok: true, message: data.message || 'Test message sent.' };
  } catch {
    return { ok: false, error: 'Network error contacting server.' };
  }
}

export async function startTelegramBotApi(): Promise<{
  ok: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/telegram/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = (await res.json()) as {
      ok?: boolean;
      message?: string;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'Could not start the bot.' };
    }
    return { ok: true, message: data.message || 'Bot started.' };
  } catch {
    return { ok: false, error: 'Network error contacting server.' };
  }
}

export async function stopTelegramBotApi(): Promise<{
  ok: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const res = await fetch('/api/telegram/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    const data = (await res.json()) as {
      ok?: boolean;
      message?: string;
      error?: string;
    };
    return { ok: Boolean(data.ok), message: data.message, error: data.error };
  } catch {
    return { ok: false, error: 'Network error contacting server.' };
  }
}

async function blobUrlToBase64(blobUrl: string): Promise<string> {
  const res = await fetch(blobUrl);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode order image.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read order image.'));
    reader.readAsDataURL(blob);
  });
}

export async function sendOrderToTelegram(order: GeneratedOrder): Promise<{
  ok: boolean;
  message?: string;
  error?: string;
}> {
  try {
    const imageBase64 = await blobUrlToBase64(order.blobUrl);
    const res = await fetch('/api/telegram/send-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: order.fileName,
        format: order.format,
        orientation: order.orientation,
        dpi: order.dpi,
        idCount: order.idCount,
        pageNumber: order.pageNumber,
        totalPages: order.totalPages,
        imageBase64,
      }),
    });

    const data = (await res.json()) as {
      ok?: boolean;
      message?: string;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: data.error || 'Failed to send order JPG to Telegram.',
      };
    }
    return { ok: true, message: data.message || 'Sent to Telegram.' };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : 'Network error sending to Telegram.',
    };
  }
}
