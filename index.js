require('dotenv').config();

const TelegramBot = require('node-telegram-bot-api');
const axios = require('axios');
const express = require('express');   // ← اضافه شد

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const BASE_URL = 'https://apiv2.nobitex.ir';

if (!TOKEN) {
  console.error('TELEGRAM_BOT_TOKEN یافت نشد');
  process.exit(1);
}

// ────────────────────────────────────────────────
// بخش express برای health check و جلوگیری از ارور پورت
const app = express();
const PORT = process.env.PORT || 3000;   // Render حتماً process.env.PORT می‌فرسته

app.get('/', (req, res) => {
  res.status(200).send('ربات تلگرام نوبیتکس فعال است 🚀');
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', bot: 'running' });
});

// سرور را استارت کن → این خط باعث می‌شود Render پورت را تشخیص دهد
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Health check server در حال اجرا روی پورت ${PORT}`);
});

// ────────────────────────────────────────────────

const bot = new TelegramBot(TOKEN, { polling: true });

const userStates = new Map();

const popularCoins = [
  { code: 'USDT', name: 'تتر', emoji: '💲', decimals: 2 },
  { code: 'BTC', name: 'بیت‌کوین', emoji: '₿', decimals: 0 },
  { code: 'ETH', name: 'اتریوم', emoji: '⛓️', decimals: 2 },
  { code: 'SOL', name: 'سولانا', emoji: '☀️', decimals: 2 },
  { code: 'TON', name: 'تون‌کوین', emoji: '⭐', decimals: 2 },
  { code: 'DOGE', name: 'دوژکوین', emoji: '🐶', decimals: 5 },
  { code: 'XRP', name: 'ریپل', emoji: '🌊', decimals: 4 },
  { code: 'ADA', name: 'کاردانو', emoji: '🛡️', decimals: 4 },
  { code: 'TRX', name: 'ترون', emoji: '🔴', decimals: 3 },
  { code: 'SHIB', name: 'شیبا', emoji: '🐕', decimals: 8 },
  { code: 'LTC', name: 'لایت‌کوین', emoji: '🪙', decimals: 3 },
  { code: 'BNB', name: 'بایننس‌کوین', emoji: '🟡', decimals: 3 },
  { code: 'LINK', name: 'چین‌لینک', emoji: '🔗', decimals: 3 },
  { code: 'DOT', name: 'پولکادات', emoji: '🔴', decimals: 3 },
  { code: 'MATIC', name: 'پالیگان', emoji: '🟣', decimals: 4 },
  { code: 'UNI', name: 'یونی‌سواپ', emoji: '🦄', decimals: 3 },
  { code: 'AAVE', name: 'آوه', emoji: '🐳', decimals: 2 },
  { code: 'XLM', name: 'استلار', emoji: '✨', decimals: 5 },
  { code: 'AVAX', name: 'آوالانچ', emoji: '🔺', decimals: 3 },
  { code: 'FTM', name: 'فانتوم', emoji: '👻', decimals: 4 },
  { code: 'MANA', name: 'دسنترالند', emoji: '🏙️', decimals: 4 },
  { code: 'SAND', name: 'سندباکس', emoji: '🏜️', decimals: 4 },
  { code: 'HBAR', name: 'هدرا', emoji: '📊', decimals: 5 },
  { code: 'NEAR', name: 'نیر پروتکل', emoji: '🌐', decimals: 3 },
  { code: 'APT', name: 'آپتوس', emoji: '🚀', decimals: 3 },
  { code: 'FIL', name: 'فایل‌کوین', emoji: '📁', decimals: 3 },
  { code: 'ARB', name: 'آربیتروم', emoji: '🔵', decimals: 4 },
  { code: 'CHZ', name: 'چیلیز', emoji: '⚽', decimals: 4 },
  { code: 'GRT', name: 'گراف', emoji: '📈', decimals: 5 },
];

bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;

  userStates.set(userId, { step: 'select_coin', coin: null, pair: null });

  sendCoinSelection(chatId);
});

function sendCoinSelection(chatId, messageId = null) {
  let keyboard = [];
  for (let i = 0; i < popularCoins.length; i += 3) {
    const row = popularCoins.slice(i, i + 3).map(coin => ({
      text: `${coin.emoji} ${coin.name} (${coin.code})`,
      callback_data: `coin_${coin.code}`
    }));
    keyboard.push(row);
  }

  const opts = {
    reply_markup: { inline_keyboard: keyboard }
  };

  const text = 'ارز مورد نظرت رو انتخاب کن:';

  if (messageId) {
    bot.editMessageText(text, { chat_id: chatId, message_id: messageId, ...opts })
      .catch((err) => {
        console.error('Error editing for coin selection:', err.message);
        bot.sendMessage(chatId, text, opts);
      });
  } else {
    bot.sendMessage(chatId, text, opts);
  }
}

bot.on('callback_query', async (query) => {
  const chatId = query.message.chat.id;
  const userId = query.from.id;
  const messageId = query.message.message_id;
  const data = query.data;

  const state = userStates.get(userId) || { step: null, coin: null, pair: null };

  try {
    if (data === 'back') {
      userStates.set(userId, { step: 'select_coin', coin: null, pair: null });
      await sendCoinSelection(chatId, messageId);
    } else if (data === 'refresh') {
      const { coin, pair } = state;
      if (coin && pair) {
        await showMarketInfo(chatId, messageId, coin, pair);
      } else {
        await bot.sendMessage(chatId, 'لطفاً اول ارز و جفت رو انتخاب کن 😅');
      }
    } else if (data.startsWith('coin_')) {
      const coinCode = data.split('_')[1].toUpperCase();
      userStates.set(userId, { step: 'select_pair', coin: coinCode, pair: null });

      if (coinCode === 'USDT') {
        userStates.set(userId, { step: 'show_info', coin: coinCode, pair: 'IRT' });
        await showMarketInfo(chatId, messageId, coinCode, 'IRT');
        return;
      }

      const stats = await fetchMarketStats();
      const irtKey = `${coinCode.toLowerCase()}-rls`;
      const usdtKey = `${coinCode.toLowerCase()}-usdt`;

      const keyboard = [];
      if (stats[irtKey] && !stats[irtKey]?.isClosed) {
        keyboard.push({ text: 'ریال (IRT)', callback_data: 'pair_IRT' });
      }
      if (stats[usdtKey] && !stats[usdtKey]?.isClosed) {
        keyboard.push({ text: 'تتر (USDT)', callback_data: 'pair_USDT' });
      }

      if (keyboard.length === 0) {
        await bot.editMessageText(`متأسفانه بازار فعالی برای ${coinCode} پیدا نشد 😔`, {
          chat_id: chatId, message_id: messageId
        });
        userStates.delete(userId);
        return;
      }

      await bot.editMessageText(`برای ${coinCode} کدوم جفت‌ارز؟`, {
        chat_id: chatId, message_id: messageId,
        reply_markup: { inline_keyboard: [keyboard] }
      });
    } else if (data.startsWith('pair_')) {
      const pairType = data.split('_')[1];
      const { coin } = state;
      userStates.set(userId, { step: 'show_info', coin, pair: pairType });
      await showMarketInfo(chatId, messageId, coin, pairType);
    }

    await bot.answerCallbackQuery(query.id);

  } catch (err) {
    console.error('خطا در callback:', err.message);
    await bot.sendMessage(chatId, 'مشکلی پیش آمد، لطفاً دوباره امتحان کن 😅');
    userStates.delete(userId);
  }
});

async function fetchMarketStats() {
  try {
    const res = await axios.get(`${BASE_URL}/market/stats`, { timeout: 15000 });
    return res.data.stats || {};
  } catch (err) {
    console.error('خطا در دریافت stats:', err.message);
    return {};
  }
}

async function showMarketInfo(chatId, messageId, coin, pairType) {
  const stats = await fetchMarketStats();
  const statKey = `${coin.toLowerCase()}-${pairType === 'IRT' ? 'rls' : 'usdt'}`;
  const stat = stats[statKey] || {};

  const isIRT = pairType === 'IRT';
  const coinInfo = popularCoins.find(c => c.code === coin) || { decimals: 2 };

  const formatPrice = (value) => {
    if (!value || isNaN(value)) return '—';
    let num = Number(value);
    if (isIRT) num /= 10; // ریال به تومان
    return num.toLocaleString('fa-IR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: coinInfo.decimals
    });
  };

  const formatVolume = (value) => {
    if (!value || isNaN(value)) return '—';
    return Math.floor(Number(value)).toLocaleString('fa-IR');
  };

  const change = Number(stat.dayChange || 0);
  const changeText = change > 0
    ? `📈 ${change.toFixed(2)}%`
    : change < 0
      ? `📉 ${Math.abs(change).toFixed(2)}%`
      : `➖ ${change.toFixed(2)}%`;

  const changeColor = change > 0 ? '🟢' : change < 0 ? '🔴' : '⚪';

  const currentTime = new Date().toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' });

  let text = `📊 ${coin} / ${pairType}\n\n`;
  text += `🕒 ${currentTime}\n\n`;
  text += `💰 آخرین قیمت: ${formatPrice(stat.latest)} ${isIRT ? 'تومان' : 'USDT'}\n`;
  text += `📈 بهترین خرید: ${formatPrice(stat.bestBuy)}\n`;
  text += `📉 بهترین فروش: ${formatPrice(stat.bestSell)}\n`;
  text += `${changeColor} تغییر ۲۴ساعته: ${changeText}\n`;
  text += `🔝 بالاترین ۲۴ساعته: ${formatPrice(stat.dayHigh)}\n`;
  text += `🔻 پایین‌ترین ۲۴ساعته: ${formatPrice(stat.dayLow)}\n`;
  text += `📊 حجم ۲۴ساعته (${coin}): ${formatVolume(stat.volumeSrc)} ${coin}\n`;
  text += `💸 حجم ۲۴ساعته (ارزش): ${formatVolume(stat.volumeDst)} ${isIRT ? 'ریال' : 'USDT'}\n`;

  const keyboard = [
    [
      { text: '🔄 به‌روزرسانی', callback_data: 'refresh' },
      { text: 'انتخاب ارز دیگر', callback_data: 'back' }
    ]
  ];

  await bot.editMessageText(text, {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: { inline_keyboard: keyboard },
    parse_mode: 'Markdown'
  }).catch(async (err) => {
    console.error('Error editing message:', err.message);
    await bot.sendMessage(chatId, text, {
      reply_markup: { inline_keyboard: keyboard },
      parse_mode: 'Markdown'
    });
  });
}

bot.onText(/\/cancel/, (msg) => {
  userStates.delete(msg.from.id);
  bot.sendMessage(msg.chat.id, 'عملیات لغو شد ✅');
});

console.log('بات شروع به کار کرد...');