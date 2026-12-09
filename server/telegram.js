const TELEGRAM_API = 'https://api.telegram.org';

export async function telegramRequest(token, method, payload = {}) {
  const response = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error('Telegram returned an invalid response.');
  }

  if (!response.ok || !body.ok) {
    const description = typeof body.description === 'string' ? body.description : 'Telegram request failed.';
    throw new Error(description.slice(0, 240));
  }
  return body.result;
}

export function safeTelegramError(error) {
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
    return 'پاسخی از تلگرام دریافت نشد. اتصال سرور را بررسی کنید و دوباره تلاش کنید.';
  }
  const message = error?.message || '';
  if (message.includes('fetch failed') || message.includes('ENOTFOUND') || message.includes('ECONNREFUSED')) {
    return 'ارتباط با Telegram API برقرار نشد. دسترسی خروجی سرور به api.telegram.org را بررسی کنید.';
  }
  return message || 'درخواست تلگرام ناموفق بود.';
}
