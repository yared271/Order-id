import { useState } from 'react';
import { Check, Copy, Download, Play, RefreshCw, Send, Square } from 'lucide-react';
import type { TelegramStatus } from '../types/order';
import {
  sendTelegramTestMessage,
  startTelegramBotApi,
  stopTelegramBotApi,
} from '../utils/telegramApi';
import { NODE_BOT_CODE, PYTHON_BOT_CODE } from '../utils/telegramCode';

interface TelegramCodeViewProps {
  telegramStatus: TelegramStatus;
  onRefreshStatus: () => void;
}

export function TelegramCodeView({
  telegramStatus,
  onRefreshStatus,
}: TelegramCodeViewProps) {
  const [lang, setLang] = useState<'python' | 'node'>('python');
  const [copied, setCopied] = useState(false);
  const [testing, setTesting] = useState(false);
  const [botBusy, setBotBusy] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const botState = telegramStatus.bot;
  const botRunning = Boolean(botState?.running);

  const code = lang === 'python' ? PYTHON_BOT_CODE : NODE_BOT_CODE;
  const fileName = lang === 'python' ? 'order_bot.py' : 'order_bot.js';
  const installCmd =
    lang === 'python'
      ? 'pip install python-telegram-bot pillow'
      : 'npm install telegraf sharp';
  const runCmd =
    lang === 'python' ? 'python order_bot.py' : 'node order_bot.js';

  const handleToggleBot = async () => {
    setBotBusy(true);
    setTestResult(null);
    const result = botRunning
      ? await stopTelegramBotApi()
      : await startTelegramBotApi();
    setTestResult({
      ok: result.ok,
      text: result.ok
        ? result.message || (botRunning ? 'Bot stopped.' : 'Bot started.')
        : result.error || 'Could not update bot state.',
    });
    setBotBusy(false);
    onRefreshStatus();
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const result = await sendTelegramTestMessage();
    setTestResult({
      ok: result.ok,
      text: result.ok
        ? result.message || 'Test message sent to Telegram.'
        : result.error || 'Failed to send test message.',
    });
    setTesting(false);
    onRefreshStatus();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Server-side Telegram delivery status & test */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="font-display text-lg font-semibold text-[#0F172A]">
              Direct Telegram Delivery
            </h1>
            <p className="text-sm text-[#5B6575] mt-1 max-w-2xl">
              Generated JPG order sheets can be sent directly to your Telegram chat through the server proxy. Credentials stay strictly in server environment variables and are never exposed in the browser.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs tabular-nums">
              <span
                className={
                  botRunning
                    ? 'font-medium text-[#15803D]'
                    : 'font-medium text-[#B45309]'
                }
              >
                {botRunning
                  ? `Bot running${botState?.botUsername ? ` as @${botState.botUsername}` : ''}`
                  : 'Bot not running'}
              </span>
              <span aria-hidden="true" className="text-[#5B6575]">
                ·
              </span>
              <span className="font-mono text-[#5B6575]">
                TELEGRAM_BOT_TOKEN: {telegramStatus.hasToken ? 'set' : 'missing'}
              </span>
              <span aria-hidden="true" className="text-[#5B6575]">
                ·
              </span>
              <span className="font-mono text-[#5B6575]">
                TELEGRAM_CHAT_ID: {telegramStatus.hasChatId ? 'set' : 'missing'}
              </span>
              {botState && botState.processedOrders > 0 && (
                <>
                  <span aria-hidden="true" className="text-[#5B6575]">
                    ·
                  </span>
                  <span className="text-[#5B6575]">
                    {botState.processedOrders} order
                    {botState.processedOrders > 1 ? 's' : ''} processed
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={botBusy || !telegramStatus.hasToken}
              onClick={handleToggleBot}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:bg-[#CBD5E1] disabled:text-[#5B6575] ${
                botRunning
                  ? 'bg-[#0F172A] text-white hover:bg-[#1E293B]'
                  : 'bg-[#15803D] text-white hover:bg-[#166534]'
              }`}
            >
              {botRunning ? (
                <>
                  <Square className="w-3.5 h-3.5" />
                  {botBusy ? 'Stopping...' : 'Stop Bot'}
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  {botBusy ? 'Starting...' : 'Start Bot'}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onRefreshStatus}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F172A] bg-[#F1F4F8] hover:bg-[#E2E6EC] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Status
            </button>
            <button
              type="button"
              disabled={testing || !telegramStatus.configured}
              onClick={handleTest}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#CBD5E1] disabled:text-[#5B6575] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {testing ? 'Sending...' : 'Send Test Message'}
            </button>
          </div>
        </div>

        {!telegramStatus.hasToken && (
          <div className="mt-4 pt-4 border-t border-[#E2E6EC] text-xs text-[#5B6575] leading-relaxed">
            The bot cannot start until <span className="font-mono text-[#0F172A]">TELEGRAM_BOT_TOKEN</span> is saved. Open{' '}
            <span className="font-semibold text-[#0F172A]">Settings → Secrets</span>, add{' '}
            <span className="font-mono text-[#0F172A]">TELEGRAM_BOT_TOKEN</span> (and optionally{' '}
            <span className="font-mono text-[#0F172A]">TELEGRAM_CHAT_ID</span>), then restart or click{' '}
            <span className="font-semibold text-[#0F172A]">Refresh Status</span> and{' '}
            <span className="font-semibold text-[#0F172A]">Start Bot</span>.
          </div>
        )}

        {botState?.lastError && telegramStatus.hasToken && (
          <p className="mt-4 pt-3 border-t border-[#E2E6EC] text-xs font-medium text-[#DC2626]">
            {botState.lastError}
          </p>
        )}

        {testResult && (
          <p
            className={`mt-4 pt-3 border-t border-[#E2E6EC] text-xs font-medium ${
              testResult.ok ? 'text-[#15803D]' : 'text-[#DC2626]'
            }`}
          >
            {testResult.text}
          </p>
        )}
      </div>

      {/* Standalone Deployable Bot Code */}
      <div className="bg-white border border-[#E2E6EC] rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-5 border-b border-[#E2E6EC]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#0F172A]">
              Self-Hosted Telegram Bot Code
            </h2>
            <p className="text-sm text-[#5B6575] mt-1 max-w-2xl">
              Run this script on a VPS, Railway, or local computer so users can message your Telegram bot directly and receive 300 DPI print-ready JPG sheets inside Telegram.
            </p>
          </div>

          <div className="flex p-1 bg-[#F1F4F8] rounded-lg shrink-0 self-start">
            <button
              type="button"
              onClick={() => setLang('python')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'python'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#5B6575] hover:text-[#0F172A]'
              }`}
            >
              Python (Pillow)
            </button>
            <button
              type="button"
              onClick={() => setLang('node')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                lang === 'node'
                  ? 'bg-white text-[#0F172A] shadow-xs'
                  : 'text-[#5B6575] hover:text-[#0F172A]'
              }`}
            >
              Node.js (Sharp)
            </button>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-6 pt-5 text-sm">
          <div>
            <p className="font-semibold text-[#0F172A]">
              1. Set environment variables
            </p>
            <p className="text-xs text-[#5B6575] mt-1 leading-relaxed">
              Export <span className="font-mono text-[#0F172A]">TELEGRAM_BOT_TOKEN</span> from{' '}
              <span className="font-mono text-[#0F172A]">@BotFather</span> in your shell or hosting dashboard.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#0F172A]">
              2. Install dependencies
            </p>
            <p className="font-mono text-xs text-[#0F172A] bg-[#F4F5F7] rounded-md px-3 py-2 mt-1.5 overflow-x-auto">
              {installCmd}
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#0F172A]">3. Run the bot</p>
            <p className="font-mono text-xs text-[#0F172A] bg-[#F4F5F7] rounded-md px-3 py-2 mt-1.5 overflow-x-auto">
              {runCmd}
            </p>
          </div>
        </div>
      </div>

      {/* Code Viewer */}
      <div className="bg-[#0F172A] text-[#E2E8F0] border border-[#1E293B] rounded-xl overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-5 py-3 border-b border-[#1E293B]">
          <span className="font-mono text-xs font-medium text-[#CBD5E1]">
            {fileName}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E2E8F0] bg-[#1E293B] hover:bg-[#334155] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Code
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#2563EB] rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download {fileName}
            </button>
          </div>
        </div>

        <pre className="p-5 overflow-x-auto thin-scroll text-xs leading-relaxed font-mono max-h-[60vh]">
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
}
