export const PYTHON_BOT_CODE = `"""
OrderBot — English-Only Telegram ID Print Order Bot
Generates 300 DPI print-ready JPG sheets from Front & Back ID photos.

Install dependencies:
    pip install python-telegram-bot pillow

Run:
    export TELEGRAM_BOT_TOKEN="YOUR_BOT_FATHER_TOKEN"
    python bot.py
"""

import io
import os
import time
from PIL import Image, ImageOps
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.ext import (
    Application,
    CallbackQueryHandler,
    CommandHandler,
    ContextTypes,
    MessageHandler,
    filters,
)

BOT_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"]

# CR80 physical ID card size at 300 DPI (85.6 x 53.98 mm)
DPI = 300
CARD_W = round(85.6 / 25.4 * DPI)   # 1011 px
CARD_H = round(53.98 / 25.4 * DPI)  # 638 px
GAP_PX = round(4 / 25.4 * DPI)      # 47 px
MARGIN_PX = round(5 / 25.4 * DPI)   # 59 px
ROW_GAP_PX = round(5 / 25.4 * DPI)  # 59 px

# In-memory user sessions: {user_id: {"pairs": [(front_bytes, back_bytes), ...], "pending_front": bytes | None}}
SESSIONS: dict[int, dict] = {}


def get_session(user_id: int) -> dict:
    if user_id not in SESSIONS:
        SESSIONS[user_id] = {"pairs": [], "pending_front": None}
    return SESSIONS[user_id]


def orientation_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([
        [
            InlineKeyboardButton("Normal", callback_data="gen:normal"),
            InlineKeyboardButton("Reverse", callback_data="gen:reverse"),
        ],
        [
            InlineKeyboardButton("Flip + Reverse", callback_data="gen:flip_reverse"),
        ],
    ])


def reset_keyboard() -> InlineKeyboardMarkup:
    return InlineKeyboardMarkup([
        [InlineKeyboardButton("Reset & Start Over", callback_data="reset")]
    ])


def fit_card(raw_bytes: bytes, mirror: bool = False) -> Image.Image:
    img = Image.open(io.BytesIO(raw_bytes)).convert("RGB")
    img = ImageOps.exif_transpose(img)
    contained = ImageOps.contain(img, (CARD_W, CARD_H), method=Image.Resampling.LANCZOS)

    slot = Image.new("RGB", (CARD_W, CARD_H), (255, 255, 255))
    offset_x = (CARD_W - contained.width) // 2
    offset_y = (CARD_H - contained.height) // 2
    slot.paste(contained, (offset_x, offset_y))

    if mirror:
        slot = ImageOps.mirror(slot)
    return slot


def build_sheet(pairs: list[tuple[bytes, bytes]], mode: str) -> bytes:
    count = len(pairs)
    canvas_w = MARGIN_PX * 2 + CARD_W * 2 + GAP_PX
    canvas_h = MARGIN_PX * 2 + CARD_H * count + ROW_GAP_PX * (count - 1)
    sheet = Image.new("RGB", (canvas_w, canvas_h), (255, 255, 255))

    mirror = mode == "flip_reverse"
    swap_sides = mode in ("reverse", "flip_reverse")

    for idx, (front_bytes, back_bytes) in enumerate(pairs):
        left_raw = back_bytes if swap_sides else front_bytes
        right_raw = front_bytes if swap_sides else back_bytes

        left_img = fit_card(left_raw, mirror=mirror)
        right_img = fit_card(right_raw, mirror=mirror)

        y = MARGIN_PX + idx * (CARD_H + ROW_GAP_PX)
        sheet.paste(left_img, (MARGIN_PX, y))
        sheet.paste(right_img, (MARGIN_PX + CARD_W + GAP_PX, y))

    buf = io.BytesIO()
    sheet.save(buf, format="JPEG", quality=95, dpi=(DPI, DPI))
    buf.seek(0)
    return buf.getvalue()


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    SESSIONS[update.effective_user.id] = {"pairs": [], "pending_front": None}
    await update.message.reply_text(
        "Welcome to OrderBot!\\n\\n"
        "Send the FRONT photo of ID #1 to begin.\\n"
        "Use /reset at any time to clear your order."
    )


async def reset_cmd(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    SESSIONS[update.effective_user.id] = {"pairs": [], "pending_front": None}
    await update.message.reply_text("Reset done. Your data cleared.")


async def handle_photo(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user_id = update.effective_user.id
    session = get_session(user_id)

    photo_file = await update.message.photo[-1].get_file()
    raw = await photo_file.download_as_bytearray()
    raw_bytes = bytes(raw)

    if session["pending_front"] is None:
        session["pending_front"] = raw_bytes
        pair_num = len(session["pairs"]) + 1
        await update.message.reply_text(
            f"Front #{pair_num} received!\\n"
            f"Now send the BACK photo for ID #{pair_num}."
        )
    else:
        front_bytes = session["pending_front"]
        session["pairs"].append((front_bytes, raw_bytes))
        session["pending_front"] = None
        count = len(session["pairs"])

        await update.message.reply_text(
            f"{count} complete ID(s) ready (Front + Back)!\\n"
            f"Format: JPG ({DPI} DPI)\\n\\n"
            f"Send another FRONT photo to batch more IDs, or choose a printing orientation:",
            reply_markup=orientation_keyboard(),
        )


async def handle_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    query = update.callback_query
    await query.answer()
    user_id = query.from_user.id
    session = get_session(user_id)

    if query.data == "reset":
        SESSIONS[user_id] = {"pairs": [], "pending_front": None}
        await query.message.reply_text("Reset done. Your data cleared.")
        return

    if query.data.startswith("gen:"):
        mode = query.data.split(":", 1)[1]
        pairs = session["pairs"]
        if not pairs:
            await query.message.reply_text("No complete ID pairs found. Please send a Front ID photo first.")
            return

        jpg_bytes = build_sheet(pairs, mode)
        filename = f"pub_{len(pairs)}ids_{mode}_{int(time.time() * 1000)}.jpg"

        await query.message.reply_document(
            document=io.BytesIO(jpg_bytes),
            filename=filename,
            caption=(
                f"High-quality JPG generated with {len(pairs)} ID(s) ({mode.replace('_', ' + ')})\\n"
                f"{DPI} DPI - Ready for printing"
            ),
            reply_markup=reset_keyboard(),
        )


def main() -> None:
    app = Application.builder().token(BOT_TOKEN).build()
    app.add_handler(CommandHandler("start", start))
    app.add_handler(CommandHandler("reset", reset_cmd))
    app.add_handler(MessageHandler(filters.PHOTO, handle_photo))
    app.add_handler(CallbackQueryHandler(handle_callback))
    print("OrderBot is running...")
    app.run_polling()


if __name__ == "__main__":
    main()
`;

export const NODE_BOT_CODE = `/**
 * OrderBot — English-Only Telegram ID Print Order Bot (Node.js)
 * Generates 300 DPI print-ready JPG sheets from Front & Back ID photos.
 *
 * Install dependencies:
 *   npm install telegraf sharp
 *
 * Run:
 *   export TELEGRAM_BOT_TOKEN="YOUR_BOT_FATHER_TOKEN"
 *   node bot.js
 */

import { Telegraf, Markup } from 'telegraf';
import sharp from 'sharp';

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
if (!BOT_TOKEN) throw new Error('Set TELEGRAM_BOT_TOKEN first.');

const bot = new Telegraf(BOT_TOKEN);

const DPI = 300;
const CARD_W = Math.round((85.6 / 25.4) * DPI);   // 1011 px
const CARD_H = Math.round((53.98 / 25.4) * DPI);  // 638 px
const GAP_PX = Math.round((4 / 25.4) * DPI);      // 47 px
const MARGIN_PX = Math.round((5 / 25.4) * DPI);   // 59 px
const ROW_GAP_PX = Math.round((5 / 25.4) * DPI);  // 59 px

const sessions = new Map();
const getSession = (id) => {
  if (!sessions.has(id)) sessions.set(id, { pairs: [], pendingFront: null });
  return sessions.get(id);
};

async function fitCard(buffer, mirror = false) {
  let pipeline = sharp(buffer)
    .rotate()
    .resize(CARD_W, CARD_H, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    });
  if (mirror) pipeline = pipeline.flop();
  return pipeline.toBuffer();
}

async function buildSheet(pairs, mode) {
  const count = pairs.length;
  const width = MARGIN_PX * 2 + CARD_W * 2 + GAP_PX;
  const height = MARGIN_PX * 2 + CARD_H * count + ROW_GAP_PX * (count - 1);
  const mirror = mode === 'flip_reverse';
  const swap = mode === 'reverse' || mode === 'flip_reverse';

  const composites = [];
  for (let i = 0; i < count; i++) {
    const [frontBuf, backBuf] = pairs[i];
    const leftBuf = await fitCard(swap ? backBuf : frontBuf, mirror);
    const rightBuf = await fitCard(swap ? frontBuf : backBuf, mirror);
    const y = MARGIN_PX + i * (CARD_H + ROW_GAP_PX);

    composites.push({ input: leftBuf, left: MARGIN_PX, top: y });
    composites.push({ input: rightBuf, left: MARGIN_PX + CARD_W + GAP_PX, top: y });
  }

  return sharp({
    create: { width, height, channels: 3, background: { r: 255, g: 255, b: 255 } },
  })
    .composite(composites)
    .withMetadata({ density: DPI })
    .jpeg({ quality: 95 })
    .toBuffer();
}

bot.start((ctx) => {
  sessions.set(ctx.from.id, { pairs: [], pendingFront: null });
  ctx.reply('Welcome to OrderBot!\\n\\nSend the FRONT photo of ID #1 to begin.\\nUse /reset at any time to clear your order.');
});

bot.command('reset', (ctx) => {
  sessions.set(ctx.from.id, { pairs: [], pendingFront: null });
  ctx.reply('Reset done. Your data cleared.');
});

bot.on('photo', async (ctx) => {
  const session = getSession(ctx.from.id);
  const best = ctx.message.photo.at(-1);
  const url = await ctx.telegram.getFileLink(best.file_id);
  const res = await fetch(url.href);
  const buffer = Buffer.from(await res.arrayBuffer());

  if (!session.pendingFront) {
    session.pendingFront = buffer;
    const num = session.pairs.length + 1;
    ctx.reply(\`Front #\${num} received!\\nNow send the BACK photo for ID #\${num}.\`);
  } else {
    session.pairs.push([session.pendingFront, buffer]);
    session.pendingFront = null;
    const count = session.pairs.length;

    ctx.reply(
      \`\${count} complete ID(s) ready (Front + Back)!\\nFormat: JPG (\${DPI} DPI)\\n\\nPlease choose printing orientation:\`,
      Markup.inlineKeyboard([
        [Markup.button.callback('Normal', 'gen:normal'), Markup.button.callback('Reverse', 'gen:reverse')],
        [Markup.button.callback('Flip + Reverse', 'gen:flip_reverse')],
      ])
    );
  }
});

bot.action(/^gen:(normal|reverse|flip_reverse)$/, async (ctx) => {
  await ctx.answerCbQuery();
  const mode = ctx.match[1];
  const session = getSession(ctx.from.id);
  if (!session.pairs.length) {
    return ctx.reply('No complete ID pairs found. Please send a Front ID photo first.');
  }

  const jpg = await buildSheet(session.pairs, mode);
  const filename = \`pub_\${session.pairs.length}ids_\${mode}_\${Date.now()}.jpg\`;

  await ctx.replyWithDocument(
    { source: jpg, filename },
    {
      caption: \`High-quality JPG generated with \${session.pairs.length} ID(s) (\${mode.replace('_', ' + ')})\\n\${DPI} DPI - Ready for printing\`,
      ...Markup.inlineKeyboard([[Markup.button.callback('Reset & Start Over', 'reset')]]),
    }
  );
});

bot.action('reset', async (ctx) => {
  await ctx.answerCbQuery();
  sessions.set(ctx.from.id, { pairs: [], pendingFront: null });
  await ctx.reply('Reset done. Your data cleared.');
});

bot.launch();
console.log('OrderBot is running...');
`;
