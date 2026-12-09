import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStore, initializeStore, newId, now, saveStore } from './store.js';
import {
  authEnabled,
  createSessionToken,
  decryptSecret,
  encryptSecret,
  isValidSession,
  passwordMatches,
  secretsPersistent,
} from './security.js';
import { safeTelegramError, telegramRequest } from './telegram.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const app = express();
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';
const production = process.env.NODE_ENV === 'production';
const SESSION_COOKIE = 'tel_admin_session';
const loginAttempts = new Map();

if (production) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.path.startsWith('/api/') || req.path.startsWith('/telegram/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const fail = (status, message) => Object.assign(new Error(message), { status });

function cookieValue(req, key) {
  const raw = req.headers.cookie || '';
  for (const entry of raw.split(';')) {
    const [name, ...value] = entry.trim().split('=');
    if (name === key) {
      try { return decodeURIComponent(value.join('=')); } catch { return ''; }
    }
  }
  return '';
}

function setSessionCookie(res, value) {
  const flags = [`${SESSION_COOKIE}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=43200'];
  if (production) flags.push('Secure');
  res.setHeader('Set-Cookie', flags.join('; '));
}

function clearSessionCookie(res) {
  const flags = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=0'];
  if (production) flags.push('Secure');
  res.setHeader('Set-Cookie', flags.join('; '));
}

function isAuthenticated(req) {
  if (!authEnabled) return true;
  return isValidSession(cookieValue(req, SESSION_COOKIE));
}

app.get('/api/auth/status', (req, res) => {
  res.json({ required: authEnabled, authenticated: isAuthenticated(req) });
});

app.post('/api/auth/login', (req, res) => {
  if (!authEnabled) return res.json({ ok: true });
  const nowMs = Date.now();
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const recentAttempts = (loginAttempts.get(ip) || []).filter((at) => nowMs - at < 10 * 60_000);
  if (recentAttempts.length >= 8) return res.status(429).json({ error: 'تعداد تلاش‌ها زیاد است. چند دقیقه دیگر دوباره امتحان کنید.' });
  if (!passwordMatches(req.body?.password)) {
    recentAttempts.push(nowMs);
    loginAttempts.set(ip, recentAttempts);
    return res.status(401).json({ error: 'گذرواژه درست نیست.' });
  }
  loginAttempts.delete(ip);
  setSessionCookie(res, createSessionToken());
  res.json({ ok: true });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.use('/api', (req, res, next) => {
  if (req.path === '/auth/status' || req.path === '/auth/login' || req.path === '/auth/logout' || req.path === '/health') return next();
  if (!isAuthenticated(req)) {
    res.setHeader('X-Session-Expired', 'true');
    return res.status(401).json({ error: 'برای ادامه وارد حساب مدیریت شوید.' });
  }
  next();
});

function publicBot(bot) {
  const { tokenEnc, webhookSecretEnc, ...visible } = bot;
  return visible;
}

function safeSettings(settings, state) {
  const { aiKeyEnc, ...visible } = settings;
  return {
    ...visible,
    aiConfigured: Boolean(aiKeyEnc || process.env.OPENAI_API_KEY),
    aiKeySaved: Boolean(aiKeyEnc),
  };
}

function publicUrlFor(state) {
  return (state.settings.publicUrl || process.env.PUBLIC_URL || '').replace(/\/$/, '');
}

function botStatusCounts(state) {
  const realBots = state.bots.filter((bot) => !bot.demo);
  return {
    active: realBots.filter((bot) => bot.status === 'active').length,
    drafts: realBots.filter((bot) => bot.status === 'draft').length,
    paused: realBots.filter((bot) => bot.status === 'paused').length,
    demo: state.bots.filter((bot) => bot.demo).length,
  };
}

app.get('/api/bootstrap', (req, res) => {
  const state = getStore();
  const publicUrl = publicUrlFor(state);
  res.json({
    bots: state.bots.map(publicBot),
    conversations: state.conversations,
    settings: safeSettings(state.settings, state),
    runtime: {
      aiConfigured: Boolean(state.settings.aiKeyEnc || process.env.OPENAI_API_KEY),
      publicUrl,
      publicUrlConfigured: /^https:\/\//i.test(publicUrl),
      encryptionConfigured: secretsPersistent,
      counts: botStatusCounts(state),
      demoData: state.bots.some((bot) => bot.demo) && !state.bots.some((bot) => !bot.demo),
    },
  });
});

app.get('/api/bots', (req, res) => {
  res.json(getStore().bots.map(publicBot));
});

app.post('/api/bots', asyncRoute(async (req, res) => {
  const state = getStore();
  const name = String(req.body?.name || '').trim();
  const category = String(req.body?.category || 'پشتیبانی').trim().slice(0, 32);
  const token = String(req.body?.token || '').trim();
  if (name.length < 2 || name.length > 48) throw fail(400, 'نام ربات باید بین ۲ تا ۴۸ نویسه باشد.');
  if (token && !/^\d{5,14}:[A-Za-z0-9_-]{20,}$/.test(token)) {
    throw fail(400, 'قالب توکن تلگرام معتبر نیست. توکن را از BotFather کپی کنید.');
  }
  if (token && !secretsPersistent) {
    throw fail(503, 'برای ذخیرهٔ توکن واقعی، ابتدا ENCRYPTION_KEY پایدار را در تنظیمات سرور ثبت کنید.');
  }

  let profile = null;
  if (token) {
    try {
      profile = await telegramRequest(token, 'getMe');
    } catch (error) {
      throw fail(422, `اتصال ربات تأیید نشد: ${safeTelegramError(error)}`);
    }
  }

  if (!state.bots.some((entry) => !entry.demo)) {
    state.bots = state.bots.filter((entry) => !entry.demo);
    state.conversations = state.conversations.filter((entry) => !entry.demo);
  }

  const bot = {
    id: newId(),
    name,
    username: profile?.username || null,
    category,
    color: ['mint', 'blue', 'violet', 'amber'][state.bots.length % 4],
    status: 'draft',
    demo: false,
    users: 0,
    messagesToday: 0,
    metricsDay: now().slice(0, 10),
    responseTime: '—',
    createdAt: now(),
    lastSeenAt: null,
    tokenEnc: token ? encryptSecret(token) : null,
    webhookSecretEnc: null,
    lastDeploymentAt: null,
  };
  state.bots.unshift(bot);
  await saveStore();
  res.status(201).json({ bot: publicBot(bot), message: token ? 'ربات تأیید شد و به‌صورت پیش‌نویس ذخیره شد.' : 'پیش‌نویس ربات ساخته شد؛ برای انتشار، توکن تلگرام را اضافه کنید.' });
}));

async function deployBot(bot, state) {
  if (bot.demo) throw fail(400, 'ربات‌های نمونه نمایشی هستند. برای اتصال واقعی، ربات خودتان را اضافه کنید.');
  if (!bot.tokenEnc) throw fail(400, 'توکن تلگرام این ربات ثبت نشده است. ربات را با توکن BotFather دوباره اضافه کنید.');
  const publicUrl = publicUrlFor(state);
  if (!/^https:\/\//i.test(publicUrl)) {
    throw fail(400, 'ابتدا دامنه عمومی HTTPS را در بخش تنظیمات ثبت کنید تا تلگرام بتواند webhook را فراخوانی کند.');
  }
  let parsed;
  try {
    parsed = new URL(publicUrl);
  } catch {
    throw fail(400, 'نشانی عمومی واردشده معتبر نیست.');
  }
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw fail(400, 'نشانی عمومی را فقط به‌صورت ریشهٔ دامنه وارد کنید؛ مثلاً https://insta.amirrezasalehi.ir');
  }

  const token = decryptSecret(bot.tokenEnc);
  const webhookSecret = bot.webhookSecretEnc ? decryptSecret(bot.webhookSecretEnc) : crypto.randomBytes(32).toString('hex');
  try {
    await telegramRequest(token, 'setWebhook', {
      url: `${publicUrl}/telegram/${bot.id}`,
      secret_token: webhookSecret,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: false,
    });
  } catch (error) {
    throw fail(502, `انتشار ناموفق بود: ${safeTelegramError(error)}`);
  }
  bot.webhookSecretEnc = encryptSecret(webhookSecret);
  bot.status = 'active';
  bot.lastDeploymentAt = now();
  bot.lastSeenAt = now();
}

app.post('/api/bots/:id/deploy', asyncRoute(async (req, res) => {
  const state = getStore();
  const bot = state.bots.find((entry) => entry.id === req.params.id);
  if (!bot) throw fail(404, 'ربات پیدا نشد.');
  await deployBot(bot, state);
  await saveStore();
  res.json({ bot: publicBot(bot), message: 'ربات منتشر شد و webhook تلگرام به سرور متصل است.' });
}));

app.post('/api/bots/:id/connect', asyncRoute(async (req, res) => {
  const state = getStore();
  const bot = state.bots.find((entry) => entry.id === req.params.id);
  if (!bot) throw fail(404, 'ربات پیدا نشد.');
  if (bot.demo) throw fail(400, 'اتصال توکن برای ربات نمونه امکان‌پذیر نیست.');
  const token = String(req.body?.token || '').trim();
  if (!/^\d{5,14}:[A-Za-z0-9_-]{20,}$/.test(token)) throw fail(400, 'قالب توکن تلگرام معتبر نیست.');
  if (!secretsPersistent) throw fail(503, 'برای ذخیرهٔ توکن واقعی، ابتدا ENCRYPTION_KEY پایدار را در تنظیمات سرور ثبت کنید.');
  let profile;
  try {
    profile = await telegramRequest(token, 'getMe');
  } catch (error) {
    throw fail(422, `اتصال ربات تأیید نشد: ${safeTelegramError(error)}`);
  }
  bot.tokenEnc = encryptSecret(token);
  bot.username = profile?.username || bot.username;
  bot.status = 'draft';
  bot.webhookSecretEnc = null;
  await saveStore();
  res.json({ ok: true, bot: publicBot(bot) });
}));

app.patch('/api/bots/:id/status', asyncRoute(async (req, res) => {
  const state = getStore();
  const bot = state.bots.find((entry) => entry.id === req.params.id);
  if (!bot) throw fail(404, 'ربات پیدا نشد.');
  if (bot.demo) throw fail(400, 'ربات‌های نمونه فقط برای نمایش هستند. برای اجرا، ربات واقعی اضافه کنید.');

  if (req.body?.active === false) {
    if (bot.tokenEnc && bot.status === 'active') {
      try {
        await telegramRequest(decryptSecret(bot.tokenEnc), 'deleteWebhook', { drop_pending_updates: false });
      } catch (error) {
        throw fail(502, `توقف ربات ناموفق بود: ${safeTelegramError(error)}`);
      }
    }
    bot.status = 'paused';
  } else {
    await deployBot(bot, state);
  }
  await saveStore();
  res.json({ bot: publicBot(bot) });
}));

app.get('/api/conversations', (req, res) => {
  res.json(getStore().conversations);
});

app.put('/api/conversations/:id/read', asyncRoute(async (req, res) => {
  const state = getStore();
  const conversation = state.conversations.find((entry) => entry.id === req.params.id);
  if (!conversation) throw fail(404, 'گفت‌وگو پیدا نشد.');
  conversation.unread = 0;
  await saveStore();
  res.json({ ok: true });
}));

app.put('/api/conversations/:id/resolve', asyncRoute(async (req, res) => {
  const state = getStore();
  const conversation = state.conversations.find((entry) => entry.id === req.params.id);
  if (!conversation) throw fail(404, 'گفت‌وگو پیدا نشد.');
  conversation.status = req.body?.resolved === false ? 'open' : 'closed';
  conversation.unread = 0;
  await saveStore();
  res.json({ ok: true, status: conversation.status });
}));

function aiApiKey(state) {
  return state.settings.aiKeyEnc ? decryptSecret(state.settings.aiKeyEnc) : process.env.OPENAI_API_KEY || '';
}

const HANDOFF_MARKER = '__HANDOFF_TO_HUMAN__';

async function generateAiReply(state, conversation, userText) {
  const apiKey = aiApiKey(state);
  if (!apiKey) throw fail(400, 'کلید هوش مصنوعی ثبت نشده است. در بخش هوش مصنوعی کلید API را وارد کنید.');
  const baseUrl = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  const history = (conversation?.messages || []).slice(-12).map((message) => ({
    role: message.from === 'customer' ? 'user' : 'assistant',
    content: String(message.text || '').slice(0, 3000),
  }));
  if (userText) history.push({ role: 'user', content: userText.slice(0, 3000) });

  let response;
  try {
    response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: state.settings.model || 'gpt-4o-mini',
        temperature: 0.35,
        max_tokens: 420,
        messages: [
          {
            role: 'system',
            content: `${state.settings.systemPrompt || 'به فارسی و کوتاه پاسخ دهید.'}\n\nآستانهٔ احتیاط ارجاع: ${state.settings.confidence || 78} از ۱۰۰. اگر اطلاعات لازم برای پاسخ مطمئن را ندارید، یا پرسش نیازمند بررسی انسانی است، فقط این نشانه را برگردانید و هیچ متن دیگری ننویسید: ${HANDOFF_MARKER}`,
          },
          ...history,
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw fail(504, 'پاسخ سرویس هوش مصنوعی بیش از حد طول کشید.');
    throw fail(502, 'ارتباط با سرویس هوش مصنوعی برقرار نشد. نشانی سرویس و دسترسی سرور را بررسی کنید.');
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw fail(502, 'کلید هوش مصنوعی پذیرفته نشد؛ آن را در تنظیمات بررسی کنید.');
    throw fail(502, `سرویس هوش مصنوعی خطا داد (کد ${response.status}).`);
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw fail(502, 'پاسخ سرویس هوش مصنوعی قابل خواندن نبود.');
  }
  const text = payload?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) throw fail(502, 'سرویس هوش مصنوعی پاسخ متنی برنگرداند.');
  const cleaned = text.trim();
  if (cleaned.includes(HANDOFF_MARKER)) return HANDOFF_MARKER;
  return cleaned.slice(0, 4000);
}

function demoSuggestion(conversation) {
  const latest = [...(conversation?.messages || [])].reverse().find((message) => message.from === 'customer')?.text || '';
  if (/سفارش|رهگیری|ارسال|پیک/.test(latest)) return 'سلام، حتماً پیگیری می‌کنم. لطفاً شماره سفارش‌تون رو بفرستید تا آخرین وضعیت ارسال رو بررسی کنیم.';
  if (/قیمت|موجود|رنگ|مدل/.test(latest)) return 'سلام، خوشحال می‌شیم راهنمایی‌تون کنیم. لطفاً نام یا لینک محصول موردنظرتون رو بفرستید تا موجودی و جزئیاتش رو بررسی کنیم.';
  if (/مرجوع|بازگشت|تعویض/.test(latest)) return 'سلام، برای راهنمایی دقیق‌تر لطفاً شماره سفارش و دلیل درخواست‌تون رو بفرستید تا شرایط تعویض یا مرجوعی رو بررسی کنیم.';
  return 'سلام، ممنون که پیام دادید. موضوع رو بررسی می‌کنیم و در اولین فرصت با اطلاعات دقیق‌تر پاسخ می‌دیم.';
}

app.post('/api/conversations/:id/suggest', asyncRoute(async (req, res) => {
  const state = getStore();
  const conversation = state.conversations.find((entry) => entry.id === req.params.id);
  if (!conversation) throw fail(404, 'گفت‌وگو پیدا نشد.');
  if (aiApiKey(state)) {
    const text = await generateAiReply(state, conversation);
    if (text === HANDOFF_MARKER) return res.json({ text: 'به‌دلیل کافی نبودن اطلاعات، این مورد بهتر است به اپراتور انسانی ارجاع شود.', source: 'handoff' });
    return res.json({ text, source: 'ai' });
  }
  res.json({ text: demoSuggestion(conversation), source: 'demo' });
}));

app.post('/api/conversations/:id/reply', asyncRoute(async (req, res) => {
  const state = getStore();
  const conversation = state.conversations.find((entry) => entry.id === req.params.id);
  if (!conversation) throw fail(404, 'گفت‌وگو پیدا نشد.');
  const text = String(req.body?.text || '').trim();
  if (!text || text.length > 4000) throw fail(400, 'متن پاسخ باید بین ۱ تا ۴۰۰۰ نویسه باشد.');

  const bot = state.bots.find((entry) => entry.id === conversation.botId);
  if (!conversation.demo && conversation.telegramChatId && bot?.tokenEnc) {
    try {
      await telegramRequest(decryptSecret(bot.tokenEnc), 'sendMessage', {
        chat_id: conversation.telegramChatId,
        text,
        protect_content: true,
      });
    } catch (error) {
      throw fail(502, `ارسال پاسخ به تلگرام ناموفق بود: ${safeTelegramError(error)}`);
    }
  }

  conversation.messages.push({ id: newId(), from: 'agent', text, at: now() });
  conversation.lastMessage = text;
  conversation.updatedAt = now();
  conversation.status = 'open';
  conversation.unread = 0;
  await saveStore();
  res.status(201).json({ ok: true });
}));

app.put('/api/settings', asyncRoute(async (req, res) => {
  const state = getStore();
  const body = req.body || {};
  if (typeof body.aiEnabled === 'boolean') state.settings.aiEnabled = body.aiEnabled;
  if (typeof body.autoReply === 'boolean') state.settings.autoReply = body.autoReply;
  if (Number.isFinite(Number(body.confidence))) state.settings.confidence = Math.max(50, Math.min(100, Number(body.confidence)));
  if (typeof body.model === 'string' && /^[a-zA-Z0-9._-]{2,80}$/.test(body.model)) state.settings.model = body.model;
  if (typeof body.systemPrompt === 'string') {
    if (body.systemPrompt.length > 6000) throw fail(400, 'دستور راهنمای هوش مصنوعی حداکثر ۶۰۰۰ نویسه است.');
    state.settings.systemPrompt = body.systemPrompt;
  }
  if (typeof body.publicUrl === 'string') {
    const publicUrl = body.publicUrl.trim().replace(/\/$/, '');
    if (publicUrl) {
      let parsed;
      try { parsed = new URL(publicUrl); } catch { throw fail(400, 'نشانی دامنه معتبر نیست.'); }
      if (parsed.protocol !== 'https:' || parsed.pathname !== '/' || parsed.search || parsed.hash) {
        throw fail(400, 'دامنه را با HTTPS و بدون مسیر وارد کنید؛ مانند https://insta.amirrezasalehi.ir');
      }
    }
    state.settings.publicUrl = publicUrl;
  }
  await saveStore();
  res.json({ settings: safeSettings(state.settings, state), runtime: { publicUrl: publicUrlFor(state), aiConfigured: Boolean(state.settings.aiKeyEnc || process.env.OPENAI_API_KEY) } });
}));

app.put('/api/settings/ai-key', asyncRoute(async (req, res) => {
  const state = getStore();
  if (req.body?.remove !== true && !secretsPersistent) {
    throw fail(503, 'برای ذخیرهٔ کلید AI، ابتدا ENCRYPTION_KEY پایدار را در تنظیمات سرور ثبت کنید.');
  }
  if (req.body?.remove === true) {
    state.settings.aiKeyEnc = null;
  } else {
    const key = String(req.body?.apiKey || '').trim();
    if (key.length < 16 || key.length > 512) throw fail(400, 'کلید API واردشده معتبر به‌نظر نمی‌رسد.');
    state.settings.aiKeyEnc = encryptSecret(key);
  }
  await saveStore();
  res.json({ configured: Boolean(state.settings.aiKeyEnc || process.env.OPENAI_API_KEY) });
}));

app.post('/api/ai/test', asyncRoute(async (req, res) => {
  const state = getStore();
  if (!state.settings.aiEnabled) throw fail(400, 'پاسخ‌گوی هوشمند غیرفعال است. ابتدا آن را روشن کنید.');
  const prompt = String(req.body?.message || '').trim();
  if (!prompt || prompt.length > 1200) throw fail(400, 'متن آزمایشی را وارد کنید (حداکثر ۱۲۰۰ نویسه).');
  const text = await generateAiReply(state, null, prompt);
  if (text === HANDOFF_MARKER) return res.json({ text: 'برای پاسخ دقیق به این پیام، لازم است اطلاعات بیشتری بررسی یا با اپراتور انسانی هماهنگ شود.', handoff: true });
  res.json({ text, handoff: false });
}));

app.put('/api/automations', asyncRoute(async (req, res) => {
  const state = getStore();
  const updates = req.body?.automations;
  if (!Array.isArray(updates)) throw fail(400, 'فهرست اتوماسیون‌ها معتبر نیست.');
  const enabledById = new Map(updates.map((item) => [String(item.id), Boolean(item.enabled)]));
  state.settings.automations = state.settings.automations.map((automation) => ({
    ...automation,
    enabled: enabledById.has(automation.id) ? enabledById.get(automation.id) : automation.enabled,
  }));
  await saveStore();
  res.json({ automations: state.settings.automations });
}));

function automationEnabled(state, id) {
  return state.settings.automations?.find((rule) => rule.id === id)?.enabled === true;
}

function inferredTag(text) {
  const rules = [
    ['پرداخت', /پرداخت|تراکنش|بانک|پول|درگاه/],
    ['ارسال', /ارسال|پست|پیک|رهگیری|تحویل/],
    ['سفارش', /سفارش|خرید|کد سفارش/],
    ['مرجوعی', /مرجوع|تعویض|بازگشت/],
    ['پیش از خرید', /قیمت|موجود|رنگ|سایز|مدل/],
  ];
  return rules.find(([, pattern]) => pattern.test(text))?.[0] || null;
}

const handoffTerms = /اپراتور|پشتیبان انسانی|پشتیبانی انسانی|صحبت با آدم|تماس با پشتیبان|کارشناس/;

async function processIncomingUpdate(botId, chatId, messageText, conversationId, isStartCommand) {
  const state = getStore();
  const bot = state.bots.find((entry) => entry.id === botId);
  const conversation = state.conversations.find((entry) => entry.id === conversationId);
  if (!bot?.tokenEnc || !conversation || bot.status !== 'active') return;
  const token = decryptSecret(bot.tokenEnc);
  const sendAutoReply = async (text, from = 'ai') => {
    await telegramRequest(token, 'sendMessage', { chat_id: chatId, text, protect_content: true });
    conversation.messages.push({ id: newId(), from, text, at: now() });
    conversation.lastMessage = text;
    conversation.updatedAt = now();
    conversation.status = from === 'ai' ? 'open' : conversation.status;
    await saveStore();
  };

  if (isStartCommand && automationEnabled(state, 'welcome')) {
    await sendAutoReply('سلام، به پشتیبانی نوا خوش آمدید 🌿 پیام‌تون رو بنویسید تا راهنمایی‌تون کنیم.');
    return;
  }
  if (automationEnabled(state, 'handoff') && handoffTerms.test(messageText)) {
    conversation.status = 'waiting';
    await sendAutoReply('درخواست شما ثبت شد و به تیم پشتیبانی انسانی ارجاع داده شد. همکاران ما در اولین فرصت پاسخ می‌دهند.', 'ai');
    conversation.status = 'waiting';
    await saveStore();
    return;
  }
  if (!state.settings.aiEnabled || !state.settings.autoReply || !automationEnabled(state, 'smart-reply') || !aiApiKey(state)) return;

  try {
    const text = await generateAiReply(state, conversation);
    if (text === HANDOFF_MARKER) {
      await sendAutoReply('برای اینکه پاسخ دقیق‌تری دریافت کنید، پیام شما به همکار پشتیبانی ارجاع شد. به‌زودی پاسخ می‌دهیم.', 'ai');
      conversation.status = 'waiting';
      await saveStore();
      return;
    }
    await sendAutoReply(text, 'ai');
  } catch {
    // The customer message is already safely stored. Do not echo credentials or provider errors into logs.
    console.warn(`AI reply failed for bot ${bot.id}; the conversation remains in the human inbox.`);
  }
}

app.post('/telegram/:botId', asyncRoute(async (req, res) => {
  const state = getStore();
  const bot = state.bots.find((entry) => entry.id === req.params.botId);
  if (!bot || !bot.tokenEnc || !bot.webhookSecretEnc) return res.status(404).json({ ok: false });
  const expected = decryptSecret(bot.webhookSecretEnc);
  const supplied = String(req.get('x-telegram-bot-api-secret-token') || '');
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  const secretIsValid = expectedBuffer.length === suppliedBuffer.length && crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
  if (!secretIsValid) return res.status(401).json({ ok: false });

  const update = req.body || {};
  if (Number.isInteger(update.update_id)) {
    state.processedUpdates ||= [];
    if (state.processedUpdates.includes(update.update_id)) return res.json({ ok: true });
  }
  const incoming = update.message;
  if (!incoming?.chat?.id || !incoming?.from || typeof (incoming.text || incoming.caption) !== 'string') {
    if (Number.isInteger(update.update_id)) {
      state.processedUpdates ||= [];
      state.processedUpdates.push(update.update_id);
      state.processedUpdates = state.processedUpdates.slice(-1000);
      await saveStore();
    }
    return res.json({ ok: true });
  }

  const chatId = String(incoming.chat.id);
  const messageText = String(incoming.text || incoming.caption).trim().slice(0, 4000);
  if (!messageText) return res.json({ ok: true });
  let conversation = state.conversations.find((entry) => !entry.demo && entry.botId === bot.id && entry.telegramChatId === chatId);
  const isNewConversation = !conversation;
  if (!conversation) {
    const displayName = [incoming.from.first_name, incoming.from.last_name].filter(Boolean).join(' ') || incoming.from.username || 'کاربر تلگرام';
    conversation = {
      id: newId(),
      name: displayName.slice(0, 80),
      username: incoming.from.username || '',
      initials: displayName.slice(0, 2),
      avatar: 'mint',
      botId: bot.id,
      botName: bot.name,
      telegramChatId: chatId,
      status: 'waiting',
      unread: 0,
      tags: [],
      lastMessage: '',
      updatedAt: now(),
      demo: false,
      messages: [],
    };
    state.conversations.unshift(conversation);
    bot.users = (bot.users || 0) + 1;
  }

  conversation.messages.push({ id: newId(), from: 'customer', text: messageText, at: now() });
  conversation.lastMessage = messageText;
  conversation.updatedAt = now();
  conversation.status = 'waiting';
  conversation.unread = (conversation.unread || 0) + 1;
  const today = now().slice(0, 10);
  if (bot.metricsDay !== today) {
    bot.metricsDay = today;
    bot.messagesToday = 0;
  }
  bot.messagesToday = (bot.messagesToday || 0) + 1;
  bot.lastSeenAt = now();
  if (automationEnabled(state, 'auto-tag')) {
    const tag = inferredTag(messageText);
    if (tag && !conversation.tags.includes(tag)) conversation.tags.push(tag);
  }
  if (Number.isInteger(update.update_id)) {
    state.processedUpdates ||= [];
    state.processedUpdates.push(update.update_id);
    state.processedUpdates = state.processedUpdates.slice(-1000);
  }
  await saveStore();
  res.json({ ok: true });

  const isStartCommand = isNewConversation && /^\/start(?:\s|$)/i.test(messageText);
  void processIncomingUpdate(bot.id, chatId, messageText, conversation.id, isStartCommand).catch(() => {
    console.warn(`Automation failed for bot ${bot.id}; the conversation remains in the human inbox.`);
  });
}));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'tel-admin', time: now() });
});

app.use((err, req, res, _next) => {
  const status = Number(err.status) || 500;
  if (status >= 500) console.error(`Request failed: ${req.method} ${req.path} (${err.name || 'Error'})`);
  res.status(status).json({ error: status >= 500 && !err.status ? 'خطای داخلی سرور. گزارش سرور را بررسی کنید.' : err.message });
});

async function start() {
  await initializeStore();
  if (production) {
    const staticDirectory = path.join(root, 'dist');
    app.use(express.static(staticDirectory, { index: false, maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/telegram/')) return next();
      res.sendFile(path.join(staticDirectory, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      configFile: path.join(root, 'vite.config.js'),
      server: {
        middlewareMode: true,
        allowedHosts: true,
      },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.get('*', asyncRoute(async (req, res) => {
      const indexPath = path.join(root, 'index.html');
      const template = await fs.readFile(indexPath, 'utf8');
      const html = await vite.transformIndexHtml(req.originalUrl, template);
      res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
    }));
  }

  app.listen(port, host, () => {
    console.log(`Tel Admin listening on ${host}:${port} (${production ? 'production' : 'development'})`);
  });
}

start().catch((error) => {
  console.error('Tel Admin could not start:', error.message);
  process.exit(1);
});
