# تلگرا — پنل مدیریت هوشمند تلگرام

پنل فارسی و راست‌چین برای مدیریت چند ربات تلگرام، پاسخ‌گویی به مشتری‌ها، اتوماسیون و انتشار webhook روی سرور Ubuntu.

## امکانات

- داشبورد وضعیت ربات‌ها، پیام‌ها و گفت‌وگوها
- صندوق ورودی یکپارچه با پاسخ دستی، برچسب‌گذاری، ارجاع و بستن گفت‌وگو
- افزودن ربات با توکن BotFather، بررسی توکن با Telegram API و انتشار از داخل پنل
- ثبت webhook امن هر ربات با `setWebhook`؛ نیازی به اجرای دستی یک اسکریپت برای هر ربات نیست
- دستیار OpenAI-compatible، آزمایش پاسخ، تنظیم مدل و دستورالعمل اختصاصی
- ذخیرهٔ رمزگذاری‌شدهٔ توکن‌های تلگرام و کلید AI با AES-256-GCM
- ورود امن پنل در محیط production، کوکی HttpOnly/SameSite و محدودیت تلاش ورود
- سرویس systemd برای اجرای پایدار و راه‌اندازی خودکار پس از reboot
- Nginx و HTTPS برای دسترسی عمومی و webhook تلگرام

## اجرای محلی

نیازمندی‌ها: Node.js نسخهٔ ۲۰ به بالا و npm.

```bash
cp .env.example .env
npm install
npm run dev
```

پنل به‌صورت پیش‌فرض روی `http://localhost:3000` اجرا می‌شود. اجرای توسعه، دادهٔ نمونهٔ قابل‌تشخیص دارد؛ این داده‌ها ربات یا پیام واقعی نیستند. با ساخت اولین ربات واقعی، داده‌های نمونه از فضای کاری پاک می‌شوند.

بدون `ENCRYPTION_KEY` پایدار، برنامه عمداً ذخیرهٔ توکن واقعی تلگرام و کلید AI را مسدود می‌کند. برای استفاده از کلیدهای واقعی حتی در توسعه، فایل `.env` را تکمیل کنید. کلیدها را در Git ثبت نکنید. برای تولید مقدارهای رمزنگاری:

```bash
openssl rand -hex 32
```

برای production هر سه مقدار `ADMIN_PASSWORD`، `ENCRYPTION_KEY` و `SESSION_SECRET` الزامی‌اند. `ENCRYPTION_KEY` را در جای امن نگه دارید؛ عوض کردن آن، توکن‌ها و کلیدهای رمزگذاری‌شدهٔ قبلی را غیرقابل‌خواندن می‌کند.

## راه‌اندازی روی Ubuntu

### نصب خودکار با یک فرمان (پیشنهادی)

روی سرور Ubuntu اجرا کنید؛ مخزن عمومی GitHub به‌طور خودکار دریافت می‌شود و نصب آغاز می‌شود:

```bash
curl -fsSL https://raw.githubusercontent.com/amirrzairan/tel/main/install-from-github.sh | sudo bash -s -- insta.amirrezasalehi.ir admin@insta.amirrezasalehi.ir
```

ایمیل آرگومان دوم، ایمیل Certbot است؛ اگر حذف شود، در ترمینال تعاملی از شما پرسیده می‌شود. نصب‌کننده Git را در صورت نیاز می‌گیرد، سورس شاخهٔ `main` را موقتاً از مخزن عمومی clone می‌کند، Node.js و پیش‌نیازها را نصب می‌کند، برنامه را build می‌کند، secrets امن می‌سازد و systemd، Nginx و HTTPS را تنظیم می‌کند. گذرواژهٔ اولیهٔ پنل در پایان فقط روی ترمینال سرور نمایش داده می‌شود؛ آن را در محل امن نگه دارید.

**پیش‌نیازها:** رکورد DNS دامنه باید از قبل به IP سرور اشاره کند و پورت‌های `80` و `443` از اینترنت باز باشند. اسکریپت DNS یا قوانین فایروال ارائه‌دهندهٔ VPS را تغییر نمی‌دهد. فرمان بالا اسکریپت مخزن عمومی را با دسترسی root اجرا می‌کند؛ پیش از اجرا فقط از مخزنی استفاده کنید که به آن اعتماد دارید.

### نصب دستی (جایگزین)

### ۱) آماده‌سازی سرور و دامنه

- یک سرور Ubuntu با دسترسی خروجی HTTPS به `api.telegram.org` و ارائه‌دهندهٔ هوش مصنوعی لازم است؛ نصب خودکار Node.js، Nginx و Certbot را انجام می‌دهد.
- یک دامنه یا زیردامنه مثل `insta.amirrezasalehi.ir` به IP سرور اشاره کند.
- در فایروال فقط پورت‌های `22`، `80` و `443` را عمومی کنید. پورت Node (`3000`) باید فقط در دسترس Nginx باشد.
- کد پروژه را در `/opt/tel-admin` قرار دهید. برای نمونهٔ مخزن Git:

```bash
sudo useradd --system --user-group --create-home --home-dir /opt/tel-admin --shell /usr/sbin/nologin teladmin
sudo install -d -o teladmin -g teladmin /opt/tel-admin /var/lib/tel-admin
sudo install -d -o root -g root -m 700 /etc/tel-admin
# کلون کنید یا فایل‌های همین پروژه را در /opt/tel-admin بارگذاری کنید.
```

بعد از قرار دادن کد:

```bash
sudo chown -R teladmin:teladmin /opt/tel-admin
sudo -u teladmin -H bash -lc 'cd /opt/tel-admin && npm ci && npm run build'
```

### ۲) ساخت تنظیمات production

یک فایل امن بسازید:

```bash
sudo nano /etc/tel-admin/tel-admin.env
sudo chmod 600 /etc/tel-admin/tel-admin.env
```

نمونهٔ محتوا؛ دامنه از پیش روی `insta.amirrezasalehi.ir` تنظیم شده است. مقدارهای مخفی را با مقدارهای تصادفی و امن خودتان جایگزین کنید:

```dotenv
PORT=3000
DATA_DIR=/var/lib/tel-admin
PUBLIC_URL=https://insta.amirrezasalehi.ir
ADMIN_PASSWORD=یک-گذرواژه-تصادفی-و-بلند
ENCRYPTION_KEY=خروجی-یک-بار-openssl-rand-hex-32
SESSION_SECRET=یک-مقدار-تصادفی-مجزا
AI_BASE_URL=https://api.openai.com/v1
```

برای ساخت دو secret جداگانه، دوبار `openssl rand -hex 32` اجرا کنید. مقدار `ADMIN_PASSWORD` را دست‌کم ۲۴ نویسهٔ تصادفی بگذارید. کلید AI را می‌توانید در بخش «هوش مصنوعی» پنل وارد کنید؛ کلید در فایل تنظیمات یا مرورگر نمایش داده نمی‌شود. در صورت تمایل می‌توان `OPENAI_API_KEY` را هم به همین فایل افزود.

### ۳) نصب و فعال‌کردن systemd

```bash
sudo install -m 644 /opt/tel-admin/deploy/telegram-admin.service /etc/systemd/system/tel-admin.service
sudo systemctl daemon-reload
sudo systemctl enable --now tel-admin
sudo systemctl status tel-admin
```

گزارش سرویس:

```bash
sudo journalctl -u tel-admin -f
```

systemd برنامه را پس از خطا دوباره راه‌اندازی می‌کند و آن را بعد از reboot خودکار بالا می‌آورد.

### ۴) Nginx و HTTPS

Nginx را نصب کنید و برای `insta.amirrezasalehi.ir` گواهی معتبر TLS بگیرید؛ Certbot/Let's Encrypt گزینهٔ رایج است. پس از صدور گواهی، مسیرهای آن را در `deploy/nginx.conf.example` بررسی کنید و سایت را فعال کنید. اگر نام دامنه را عوض کردید، `server_name` و مسیرهای گواهی را هم به‌روزرسانی کنید:

```bash
sudo cp /opt/tel-admin/deploy/nginx.conf.example /etc/nginx/sites-available/tel-admin
sudo ln -s /etc/nginx/sites-available/tel-admin /etc/nginx/sites-enabled/tel-admin
sudo nginx -t
sudo systemctl reload nginx
```

در فایل نمونه، Nginx درخواست‌ها را به `127.0.0.1:3000` پروکسی می‌کند؛ پورت ۳۰۰۰ را در فایروال عمومی باز نکنید. `PUBLIC_URL` باید دقیقاً origin عمومی HTTPS باشد، مثلاً `https://insta.amirrezasalehi.ir`، بدون مسیر اضافه.

### ۵) اتصال و انتشار ربات

1. در تلگرام به [@BotFather](https://t.me/BotFather) بروید و با `/newbot` یک ربات بسازید.
2. وارد پنل شوید؛ در «تنظیمات» دامنهٔ HTTPS را ذخیره کنید.
3. از «ربات‌های من» ربات را اضافه و توکن را وارد کنید. پنل توکن را با `getMe` بررسی می‌کند.
4. روی «انتشار روی سرور» بزنید. پنل webhook امن را ثبت می‌کند و پیام‌ها به همین سرویس می‌رسند.
5. از بخش «هوش مصنوعی» کلید API و دستورالعمل کسب‌وکار را تنظیم کنید. تا قبل از ثبت کلید، فقط پاسخ نمونهٔ محلی در پنل نشان داده می‌شود؛ پاسخ واقعی AI فعال نیست.

## نحوهٔ اجرا و انتشار

این پروژه از **یک سرویس مرکزی Node.js و webhook** برای چند ربات استفاده می‌کند. با زدن «انتشار»، پنل webhook همان ربات را به Telegram API معرفی می‌کند؛ لازم نیست برای هر ربات process جداگانه‌ای روی Ubuntu بسازید. systemd سرویس مرکزی را همیشه روشن نگه می‌دارد و پس از reboot اجرا می‌کند. ربات‌های جدیدی که از همین پنل اضافه و منتشر می‌شوند به‌صورت خودکار از همان dispatcher استفاده می‌کنند.

نسخهٔ فعلی برای ربات‌های پیکربندی‌شده در همین پنل است. اگر برای هر ربات **کد دلخواه و جداگانه** می‌نویسید، منطق اختصاصی آن باید در backend به‌عنوان handler اضافه شود؛ اجرای امن کد دلخواهِ بارگذاری‌شده از پنل در این نسخه فعال نیست.

برای انتشار نسخهٔ جدید خود پنل، فایل‌های کد را به سرور منتقل کنید، `npm ci && npm run build` را اجرا کنید و سپس:

```bash
sudo systemctl restart tel-admin
```

## نکات امنیتی و نگهداری

- در production ورود پنل فعال و وجود سه secret امنیتی الزامی است. گذرواژه را با کسی به اشتراک نگذارید.
- توکن تلگرام و کلید AI در پاسخ API برگردانده نمی‌شوند؛ در فایل داده با AES-256-GCM رمزگذاری می‌شوند.
- پوشهٔ دادهٔ پایدار در `/var/lib/tel-admin` است. از آن نسخهٔ پشتیبان رمزگذاری‌شده بگیرید و با دسترسی محدود نگه دارید.
- `ENCRYPTION_KEY` را داخل فایل پشتیبان یا Git قرار ندهید؛ جداگانه و امن نگهداری کنید.
- برای تغییر کلید encryption ابتدا توکن‌ها و کلید AI را از پنل حذف/دوباره ثبت کنید؛ تغییر مستقیم کلید باعث می‌شود مقدارهای قبلی قابل رمزگشایی نباشند.
- قبل از فعال‌کردن پاسخ خودکار، دستورالعمل AI را با مرزهای روشن تکمیل و چند نمونه را آزمایش کنید. برای داده‌های حساس مشتری، سیاست‌های Telegram و ارائه‌دهندهٔ AI را هم بررسی کنید.

## فرمان‌های توسعه

```bash
npm run dev      # پنل + API توسعه روی 0.0.0.0:3000
npm run build    # ساخت فایل‌های استاتیک production در dist/
npm start        # اجرای production؛ secretهای production الزامی هستند
```
