import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUpLeft,
  ArrowUpRight,
  Bell,
  Bot,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Cloud,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Filter,
  Globe2,
  Headphones,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  LockKeyhole,
  LogOut,
  Menu,
  MessageCircle,
  MoreHorizontal,
  PanelRightClose,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  SquareArrowOutUpRight,
  Timer,
  UserRound,
  Users,
  WandSparkles,
  X,
  Zap,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'overview', label: 'نمای کلی', icon: LayoutDashboard, section: 'فضای کاری' },
  { id: 'inbox', label: 'صندوق گفت‌وگو', icon: Inbox, badge: true },
  { id: 'bots', label: 'ربات‌های من', icon: Bot },
  { id: 'automations', label: 'اتوماسیون‌ها', icon: Zap, section: 'هوشمندسازی' },
  { id: 'ai', label: 'هوش مصنوعی', icon: Sparkles },
  { id: 'analytics', label: 'گزارش‌ها', icon: Activity, section: 'گزارش و تنظیمات' },
  { id: 'settings', label: 'تنظیمات', icon: Settings2 },
];

const PAGE_META = {
  overview: ['نمای کلی', 'همه‌چیز دربارهٔ ربات‌های تلگرام شما، یک‌جا'],
  inbox: ['صندوق گفت‌وگو', 'پیام‌های مشتریان را در یک فضای منظم مدیریت کنید'],
  bots: ['ربات‌های من', 'ربات بسازید، تنظیم کنید و با یک کلیک منتشر کنید'],
  automations: ['اتوماسیون‌ها', 'کارهای تکراری را به دست ربات‌ها بسپارید'],
  ai: ['هوش مصنوعی', 'پاسخ‌گویی هوشمند را با لحن برندتان هماهنگ کنید'],
  analytics: ['گزارش‌ها', 'عملکرد پاسخ‌گویی و ربات‌ها را مرور کنید'],
  settings: ['تنظیمات', 'دامنه، امنیت و اتصال سرور خود را مدیریت کنید'],
};

const faNumber = (value) => Number(value || 0).toLocaleString('fa-IR');
const timeOf = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' }).format(date);
};
const todayText = () => new Intl.DateTimeFormat('fa-IR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
const shortRelative = (value) => {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return 'همین حالا';
  if (minutes < 60) return `${faNumber(minutes)} دقیقه پیش`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${faNumber(hours)} ساعت پیش`;
  return `${faNumber(Math.floor(hours / 24))} روز پیش`;
};

function getInsights(conversations) {
  const messages = conversations.flatMap((conversation) => conversation.messages || []);
  const inbound = messages.filter((message) => message.from === 'customer');
  const aiReplies = messages.filter((message) => message.from === 'ai').length;
  const humanReplies = messages.filter((message) => message.from === 'agent').length;
  const outgoing = aiReplies + humanReplies;
  const closed = conversations.filter((conversation) => conversation.status === 'closed').length;
  const responseDelays = [];
  for (const conversation of conversations) {
    const ordered = [...(conversation.messages || [])].sort((a, b) => new Date(a.at) - new Date(b.at));
    let waitingSince = null;
    for (const message of ordered) {
      if (message.from === 'customer' && waitingSince === null) waitingSince = new Date(message.at).getTime();
      else if (message.from !== 'customer' && waitingSince !== null) {
        const delay = new Date(message.at).getTime() - waitingSince;
        if (Number.isFinite(delay) && delay >= 0) responseDelays.push(delay);
        waitingSince = null;
      }
    }
  }
  const avgMs = responseDelays.length ? responseDelays.reduce((sum, value) => sum + value, 0) / responseDelays.length : null;
  let averageReply = '—';
  if (avgMs !== null) {
    const seconds = Math.round(avgMs / 1000);
    averageReply = seconds < 60 ? `${faNumber(seconds)} ثانیه` : `${faNumber(Math.round(seconds / 60))} دقیقه`;
  }
  return {
    messages,
    inboundCount: inbound.length,
    aiReplies,
    humanReplies,
    outgoing,
    aiShare: outgoing ? Math.round((aiReplies / outgoing) * 100) : 0,
    closed,
    resolution: conversations.length ? Math.round((closed / conversations.length) * 100) : 0,
    averageReply,
  };
}

function getWeeklyActivity(conversations) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    return { date, inbound: 0, outbound: 0, ai: 0 };
  });
  const keyFor = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  const byKey = new Map(days.map((day) => [keyFor(day.date), day]));
  for (const conversation of conversations) {
    for (const message of conversation.messages || []) {
      const date = new Date(message.at);
      const bucket = byKey.get(keyFor(date));
      if (!bucket) continue;
      if (message.from === 'customer') bucket.inbound += 1;
      else {
        bucket.outbound += 1;
        if (message.from === 'ai') bucket.ai += 1;
      }
    }
  }
  return days;
}

function linePath(values, maxValue) {
  const points = values.map((value, index) => ({ x: (index / Math.max(1, values.length - 1)) * 720, y: 194 - (value / maxValue) * 158 }));
  if (!points.length) return '';
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const midpoint = (previous.x + current.x) / 2;
    path += ` C ${midpoint} ${previous.y}, ${midpoint} ${current.y}, ${current.x} ${current.y}`;
  }
  return path;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && path !== '/api/auth/login' && response.headers.get('X-Session-Expired')) {
      window.dispatchEvent(new CustomEvent('session-expired'));
    }
    throw new Error(payload.error || 'ارتباط با سرور ناموفق بود.');
  }
  return payload;
}

function App() {
  const [page, setPage] = useState('overview');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState('');
  const [auth, setAuth] = useState({ checked: false, required: false, authenticated: true });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState(null);
  const [globalSearch, setGlobalSearch] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const toastTimer = useRef(null);
  const globalSearchRef = useRef(null);

  const notify = useCallback((message, kind = 'success') => {
    setToast({ message, kind });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3600);
  }, []);

  const refresh = useCallback(async () => {
    const result = await api('/api/bootstrap');
    setData(result);
    setBootError('');
    return result;
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const status = await api('/api/auth/status');
        if (!mounted) return;
        setAuth({ checked: true, ...status });
        if (status.required && !status.authenticated) {
          setLoading(false);
          return;
        }
        const result = await api('/api/bootstrap');
        if (mounted) {
          setData(result);
          setLoading(false);
        }
      } catch (error) {
        if (mounted) {
          setBootError(error.message);
          setLoading(false);
        }
      }
    })();
    return () => { mounted = false; };
  }, []);

  const openPage = (nextPage) => {
    setPage(nextPage);
    setSidebarOpen(false);
    setNotificationsOpen(false);
    setProfileOpen(false);
  };

  const activePage = PAGE_META[page] ? page : 'overview';
  const allConversations = data?.conversations || [];
  const unreadCount = allConversations.reduce((sum, conversation) => sum + (conversation.unread || 0), 0);

  const reload = useCallback(async () => {
    try {
      await refresh();
    } catch (error) {
      setBootError(error.message);
      notify(error.message, 'error');
    }
  }, [refresh, notify]);

  const handleLogout = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
      setAuth((current) => ({ ...current, authenticated: false }));
      setData(null);
    } catch (error) {
      notify(error.message, 'error');
    }
  };

  const handleLogin = async (password) => {
    await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ password }) });
    setAuth((current) => ({ ...current, authenticated: true }));
    await refresh();
  };

  const handleGlobalSearch = (value) => {
    setGlobalSearch(value);
    if (value.trim()) setPage('inbox');
  };

  useEffect(() => {
    const navigate = (event) => {
      if (PAGE_META[event.detail]) openPage(event.detail);
    };
    const dismissToast = () => setToast(null);
    const expireSession = () => {
      setAuth((current) => ({ ...current, authenticated: false }));
      setData(null);
    };
    const keyboardShortcut = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openPage('inbox');
        setTimeout(() => globalSearchRef.current?.focus(), 0);
      }
    };
    window.addEventListener('navigate-page', navigate);
    window.addEventListener('dismiss-toast', dismissToast);
    window.addEventListener('session-expired', expireSession);
    window.addEventListener('keydown', keyboardShortcut);
    return () => {
      window.removeEventListener('navigate-page', navigate);
      window.removeEventListener('dismiss-toast', dismissToast);
      window.removeEventListener('session-expired', expireSession);
      window.removeEventListener('keydown', keyboardShortcut);
    };
  }, []);

  if (loading || !auth.checked) return <LoadingScreen />;
  if (auth.required && !auth.authenticated) {
    return <LoginScreen onLogin={handleLogin} notify={notify} toast={toast} />;
  }
  if (!data) return <ConnectionScreen error={bootError} onRetry={reload} />;

  return (
    <div className="app-shell" dir="rtl">
      {sidebarOpen && <button className="mobile-scrim" aria-label="بستن منو" onClick={() => setSidebarOpen(false)} />}
      <Sidebar
        activePage={activePage}
        onNavigate={openPage}
        data={data}
        unreadCount={unreadCount}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu-button" onClick={() => setSidebarOpen(true)} aria-label="باز کردن منو"><Menu size={20} /></button>
          <div className="topbar-titles">
            <div className="breadcrumb"><span>تلگرا</span><ChevronLeft size={14} /><span>{PAGE_META[activePage][0]}</span></div>
            <p className="topbar-subtitle">{PAGE_META[activePage][1]}</p>
          </div>
          <div className="topbar-actions">
            <label className={`global-search ${mobileSearchOpen ? 'mobile-search-open' : ''}`} aria-label="جست‌وجو در گفت‌وگوها" onClick={() => { if (window.matchMedia('(max-width: 760px)').matches) { setMobileSearchOpen(true); setTimeout(() => globalSearchRef.current?.focus(), 0); } }}>
              <Search size={17} />
              <input
                ref={globalSearchRef}
                value={globalSearch}
                onChange={(event) => handleGlobalSearch(event.target.value)}
                onFocus={() => { if (globalSearch) setPage('inbox'); }}
                onBlur={() => { if (!globalSearch.trim()) setMobileSearchOpen(false); }}
                placeholder="جست‌وجوی گفت‌وگوها..."
              />
              <kbd>⌘ K</kbd>
            </label>
            <div className="popover-anchor">
              <button className={`icon-button notification-button ${notificationsOpen ? 'is-active' : ''}`} onClick={() => { setNotificationsOpen((value) => !value); setProfileOpen(false); }} aria-label="اعلان‌ها">
                <Bell size={19} />{unreadCount > 0 && <span className="notification-dot" />}
              </button>
              {notificationsOpen && <NotificationPopover conversations={allConversations} onOpenInbox={() => openPage('inbox')} />}
            </div>
            <div className="topbar-divider" />
            <div className="popover-anchor profile-anchor">
              <button className="profile-menu-button" onClick={() => { setProfileOpen((value) => !value); setNotificationsOpen(false); }}>
                <span className="profile-avatar">م</span>
                <span className="profile-copy"><strong>مدیر سیستم</strong><small>دسترسی کامل</small></span>
                <ChevronDown size={15} />
              </button>
              {profileOpen && <div className="profile-popover">
                <button onClick={() => { openPage('settings'); setProfileOpen(false); }}><Settings2 size={16} /> تنظیمات پنل</button>
                {auth.required && <button onClick={handleLogout}><LogOut size={16} /> خروج امن</button>}
              </div>}
            </div>
          </div>
        </header>

        {bootError && <div className="inline-alert alert-error"><CircleHelp size={17} />{bootError}<button onClick={reload}>تلاش دوباره</button></div>}
        {data.runtime.demoData && <div className="demo-banner"><span className="demo-banner-icon"><Sparkles size={15} /></span><span><strong>محیط نمونه</strong> — اطلاعات اولیه نمایشی است. با افزودن توکن BotFather، ربات واقعی خود را متصل کنید.</span><button onClick={() => { openPage('bots'); setModal({ type: 'add-bot' }); }}>افزودن ربات واقعی <ArrowLeft size={15} /></button></div>}

        <div className="page-content">
          {activePage === 'overview' && <OverviewPage data={data} onNavigate={openPage} onAddBot={() => setModal({ type: 'add-bot' })} />}
          {activePage === 'inbox' && <InboxPage data={data} reload={reload} notify={notify} search={globalSearch} onSearchChange={setGlobalSearch} />}
          {activePage === 'bots' && <BotsPage data={data} reload={reload} notify={notify} onAddBot={() => setModal({ type: 'add-bot' })} onConnect={(bot) => setModal({ type: 'connect-bot', bot })} />}
          {activePage === 'automations' && <AutomationsPage data={data} reload={reload} notify={notify} />}
          {activePage === 'ai' && <AIPage data={data} reload={reload} notify={notify} />}
          {activePage === 'analytics' && <AnalyticsPage data={data} />}
          {activePage === 'settings' && <SettingsPage data={data} reload={reload} notify={notify} />}
        </div>
        <footer className="app-footer"><span>تلگرا <span className="footer-dot">·</span> مدیریت هوشمند تلگرام</span><span><ShieldCheck size={14} /> اتصال امن و رمزگذاری‌شده</span></footer>
      </main>
      {modal?.type === 'add-bot' && <BotModal onClose={() => setModal(null)} onCreated={async (message) => { setModal(null); await refresh(); openPage('bots'); notify(message); }} notify={notify} />}
      {modal?.type === 'connect-bot' && <ConnectBotModal bot={modal.bot} onClose={() => setModal(null)} onConnected={async () => { setModal(null); await refresh(); notify('توکن ربات تأیید و ذخیره شد. حالا می‌توانید آن را منتشر کنید.'); }} />}
      {toast && <Toast toast={toast} />}
    </div>
  );
}

function LoadingScreen() {
  return <div className="loading-screen" dir="rtl"><Brand /><div className="loading-spinner" /><p>در حال آماده‌سازی فضای کاری...</p></div>;
}

function ConnectionScreen({ error, onRetry }) {
  return <div className="connection-screen" dir="rtl"><div className="connection-card"><Brand /><div className="empty-icon"><Cloud size={26} /></div><h1>ارتباط با سرور برقرار نشد</h1><p>{error || 'لطفاً اتصال را بررسی کنید و دوباره تلاش کنید.'}</p><button className="button button-primary" onClick={onRetry}><RefreshCw size={16} /> تلاش دوباره</button></div></div>;
}

function Brand({ compact = false }) {
  return <div className={`brand-lockup ${compact ? 'brand-compact' : ''}`}>
    <span className="brand-mark"><MessageCircle size={22} strokeWidth={2.3} /><span className="brand-mark-spark">✦</span></span>
    <span className="brand-copy"><strong>تلگرا</strong><small>مدیریت هوشمند تلگرام</small></span>
  </div>;
}

function Sidebar({ activePage, onNavigate, data, unreadCount, isOpen, onClose }) {
  const bots = data?.bots || [];
  const realActive = bots.filter((bot) => !bot.demo && bot.status === 'active').length;
  const shownActive = bots.filter((bot) => bot.status === 'active').length;
  return <aside className={`sidebar ${isOpen ? 'sidebar-open' : ''}`}>
    <div className="sidebar-top"><Brand /><button className="icon-button sidebar-close" onClick={onClose} aria-label="بستن منو"><X size={18} /></button></div>
    <div className="workspace-switcher">
      <span className="workspace-avatar">N</span>
      <span className="workspace-copy"><strong>فروشگاه نوا</strong><small>فضای کاری اصلی</small></span>
      <ChevronDown size={15} className="workspace-chevron" />
    </div>
    <nav className="sidebar-nav" aria-label="ناوبری اصلی">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return <div key={item.id}>
          {item.section && <div className="nav-section-label">{item.section}</div>}
          <button className={`nav-item ${activePage === item.id ? 'nav-item-active' : ''}`} onClick={() => onNavigate(item.id)}>
            <Icon size={18} strokeWidth={activePage === item.id ? 2.2 : 1.9} />
            <span>{item.label}</span>
            {item.id === 'inbox' && unreadCount > 0 && <span className="nav-badge">{faNumber(unreadCount)}</span>}
            {item.id === 'bots' && <span className="nav-count">{faNumber(bots.length)}</span>}
          </button>
        </div>;
      })}
    </nav>
    <div className="sidebar-spacer" />
    <div className="sidebar-live-card">
      <div className="sidebar-live-top"><span className="live-pulse" /> <span>وضعیت سامانه</span><span className="live-small">آنلاین</span></div>
      <div className="sidebar-live-stat"><strong>{faNumber(shownActive)}</strong><span>ربات فعال</span><span className="mini-stack"><i /><i /><i /></span></div>
      {data.runtime.demoData && <small className="sidebar-demo-note">{faNumber(realActive)} ربات واقعی متصل</small>}
    </div>
    <div className="sidebar-help"><span className="help-icon"><LifeBuoy size={17} /></span><span><strong>نیاز به راهنمایی دارید؟</strong><small>راهنمای راه‌اندازی پنل</small></span><ChevronLeft size={15} /></div>
    <div className="sidebar-footer"><span>نسخه ۱.۰.۰</span><span className="status-led" /> <span>همگام‌سازی فعال</span></div>
  </aside>;
}

function NotificationPopover({ conversations, onOpenInbox }) {
  const unread = conversations.filter((conversation) => conversation.unread > 0).slice(0, 3);
  return <div className="notification-popover">
    <div className="popover-heading"><strong>اعلان‌ها</strong><span>{faNumber(unread.length)} مورد جدید</span></div>
    {unread.length ? unread.map((conversation) => <button key={conversation.id} className="notification-item" onClick={onOpenInbox}>
      <span className={`avatar avatar-${conversation.avatar}`}>{conversation.initials}</span>
      <span><strong>{conversation.name}</strong><small>{conversation.lastMessage}</small></span><span className="notification-time">{shortRelative(conversation.updatedAt)}</span>
    </button>) : <div className="notification-empty"><CheckCircle2 size={19} /> همه‌چیز به‌روز است</div>}
    <button className="popover-footer-link" onClick={onOpenInbox}>مشاهدهٔ همهٔ گفت‌وگوها <ArrowLeft size={14} /></button>
  </div>;
}

function OverviewPage({ data, onNavigate, onAddBot }) {
  const bots = data.bots || [];
  const conversations = data.conversations || [];
  const activeBots = bots.filter((bot) => bot.status === 'active').length;
  const hasLiveBot = bots.some((bot) => !bot.demo && bot.status === 'active');
  const messages = bots.reduce((sum, bot) => sum + (bot.messagesToday || 0), 0);
  const pending = conversations.filter((conversation) => conversation.status === 'waiting').length;
  const insights = getInsights(conversations);
  const activity = getWeeklyActivity(conversations);
  const chartScale = Math.max(5, ...activity.flatMap((day) => [day.inbound, day.outbound]));
  const inboundPath = linePath(activity.map((day) => day.inbound), chartScale);
  const outboundPath = linePath(activity.map((day) => day.outbound), chartScale);
  const inboundArea = `${inboundPath} L 720 220 L 0 220 Z`;
  const outboundArea = `${outboundPath} L 720 220 L 0 220 Z`;
  const lastInboundY = 194 - ((activity.at(-1)?.inbound || 0) / chartScale) * 158;
  const lastOutboundY = 194 - ((activity.at(-1)?.outbound || 0) / chartScale) * 158;
  const latest = [...conversations].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 5);

  return <div className="overview-page">
    <section className="welcome-row">
      <div><span className="eyebrow"><span className="today-dot" />{todayText()}</span><h1>سلام، روزتون بخیر <span className="wave-emoji">👋</span></h1><p>پاسخ‌گویی به مشتری‌ها و وضعیت ربات‌های تلگرام در یک نگاه.</p></div>
      <button className="button button-primary" onClick={onAddBot}><Plus size={17} /> افزودن ربات جدید</button>
    </section>

    <section className="hero-status-card">
      <div className="hero-glow hero-glow-one" /><div className="hero-glow hero-glow-two" />
      <div className="hero-status-copy"><span className="hero-status-label"><span className={`hero-status-dot ${!data.runtime.demoData && !hasLiveBot ? 'hero-status-dot-idle' : ''}`} />{data.runtime.demoData ? 'حالت پیش‌نمایش' : hasLiveBot ? 'وضعیت پایدار' : 'آمادهٔ انتشار'}</span><h2>{data.runtime.demoData ? 'پنل شما آماده است' : hasLiveBot ? 'همه‌چیز رو به راه است' : 'اولین ربات را منتشر کنید'}</h2><p>{data.runtime.demoData ? 'محیط نمونه آماده است؛ ربات خودتان را وصل کنید تا گفت‌وگوهای واقعی اینجا نمایش داده شوند.' : hasLiveBot ? 'ربات‌های متصل بدون وقفه در حال پاسخ‌گویی به مشتری‌های شما هستند.' : 'یک ربات را با توکن BotFather متصل کنید و با یک کلیک روی سرور فعالش کنید.'}</p><button className="hero-link" onClick={() => onNavigate('bots')}>مشاهدهٔ وضعیت ربات‌ها <ArrowLeft size={16} /></button></div>
      <div className="hero-illustration" aria-hidden="true"><div className="hero-orbit hero-orbit-a" /><div className="hero-orbit hero-orbit-b" /><span className="hero-telegram"><Send size={34} fill="currentColor" /></span><span className="hero-float hero-float-chat"><MessageCircle size={18} /></span><span className="hero-float hero-float-check"><Check size={18} /></span><span className="hero-float hero-float-spark"><Sparkles size={17} /></span></div>
      <div className="hero-status-side"><span className="hero-side-label">ربات‌های فعال</span><strong>{faNumber(activeBots)}<small> / {faNumber(bots.length)}</small></strong><div className="hero-progress"><span style={{ width: `${bots.length ? Math.max(12, (activeBots / bots.length) * 100) : 0}%` }} /></div><span className="hero-side-foot"><span className="hero-side-check"><Check size={12} /></span> {data.runtime.demoData ? 'شامل ربات‌های نمونه' : 'همگام‌سازی لحظه‌ای'}</span></div>
    </section>

    <section className="metric-grid">
      <MetricCard label="پیام‌های امروز" value={faNumber(messages)} change={`${faNumber(insights.inboundCount)} پیام ثبت‌شده`} trend="neutral" icon={MessageCircle} tone="blue" hint="مجموع ربات‌های فعال" chart={activity.map((day) => day.inbound)} />
      <MetricCard label="گفت‌وگوهای باز" value={faNumber(conversations.filter((conversation) => conversation.status !== 'closed').length)} change={`${faNumber(pending)} نیازمند پاسخ`} trend="neutral" icon={Inbox} hint="در صف پشتیبانی" chart={activity.map((day) => day.outbound)} />
      <MetricCard label="میانگین پاسخ‌گویی" value={insights.averageReply} change="از پیام‌های ثبت‌شده" trend="neutral" icon={Timer} tone="green" hint="زمان پاسخ‌های موجود" chart={activity.map((day) => day.outbound)} />
      <MetricCard label="پاسخ هوشمند" value={data.runtime.aiConfigured ? `${faNumber(insights.aiShare)}٪` : data.runtime.demoData ? 'نمونه' : '—'} change={data.runtime.aiConfigured ? `${faNumber(insights.aiReplies)} پاسخ ثبت‌شده` : 'کلید API لازم است'} trend="neutral" icon={Sparkles} tone="amber" hint="سهم پاسخ‌های AI" chart={activity.map((day) => day.ai)} />
    </section>

    <section className="dashboard-grid main-dashboard-grid">
      <div className="panel activity-panel">
        <div className="panel-heading"><div><h2>فعالیت پیام‌ها</h2><p>روند گفت‌وگوهای دریافتی در ۷ روز گذشته</p></div><button className="select-pill" onClick={() => onNavigate('analytics')}>این هفته <ChevronDown size={14} /></button></div>
        <div className="activity-legend"><span><i className="legend-dot legend-blue" /> پیام‌های دریافتی</span><span><i className="legend-dot legend-mint" /> پاسخ‌های ارسال‌شده</span></div>
        <div className="chart-frame">
          <div className="chart-y-labels">{Array.from({ length: 6 }, (_, index) => <span key={index}>{faNumber(Math.round((chartScale * (5 - index)) / 5))}</span>)}</div>
          <div className="chart-main">
            <div className="chart-grid-lines"><i /><i /><i /><i /><i /><i /></div>
            <svg className="activity-svg" viewBox="0 0 720 220" preserveAspectRatio="none" role="img" aria-label="نمودار فعالیت هفتگی">
              <defs><linearGradient id="blueArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#6485f5" stopOpacity=".18" /><stop offset="100%" stopColor="#6485f5" stopOpacity="0" /></linearGradient><linearGradient id="greenArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#42c8a7" stopOpacity=".13" /><stop offset="100%" stopColor="#42c8a7" stopOpacity="0" /></linearGradient></defs>
              <path d={inboundArea} fill="url(#blueArea)" />
              <path d={outboundArea} fill="url(#greenArea)" />
              <path d={inboundPath} fill="none" stroke="#7189f4" strokeWidth="3" strokeLinecap="round" />
              <path d={outboundPath} fill="none" stroke="#54c6a9" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="7 5" />
              <circle cx="720" cy={lastInboundY} r="5" fill="#fff" stroke="#7189f4" strokeWidth="3" /><circle cx="720" cy={lastOutboundY} r="4" fill="#fff" stroke="#54c6a9" strokeWidth="2.5" />
            </svg>
            <div className="chart-x-labels">{activity.map((day) => <span key={day.date.toISOString()}>{new Intl.DateTimeFormat('fa-IR', { weekday: 'short' }).format(day.date)}</span>)}</div>
          </div>
        </div>
      </div>

      <div className="panel ai-coverage-panel">
        <div className="panel-heading"><div><h2>عملکرد دستیار هوشمند</h2><p>وضعیت پاسخ‌گوی خودکار شما</p></div><span className={`status-pill ${data.runtime.aiConfigured ? 'status-success' : 'status-warning'}`}><i />{data.runtime.aiConfigured ? 'آماده' : 'نیاز به تنظیم'}</span></div>
        <div className="ai-progress-wrap"><div className="ai-progress-ring" style={{ background: `conic-gradient(#8b78df 0 ${data.runtime.aiConfigured || data.runtime.demoData ? insights.aiShare : 0}%, #f0edf9 ${data.runtime.aiConfigured || data.runtime.demoData ? insights.aiShare : 0}% 100%)` }}><div className="ai-ring-inner"><Sparkles size={20} /><strong>{data.runtime.aiConfigured || data.runtime.demoData ? `${faNumber(insights.aiShare)}٪` : '—'}</strong><small>سهم پاسخ‌های AI</small></div></div></div>
        <div className="ai-stats"><div><span className="ai-stat-mark mark-lilac" /><span>پاسخ‌داده‌شده توسط AI</span><strong>{faNumber(insights.aiReplies)}</strong></div><div><span className="ai-stat-mark mark-gray" /><span>گفت‌وگوهای منتظر پاسخ</span><strong>{faNumber(pending)}</strong></div></div>
        {!data.runtime.aiConfigured && <div className="ai-not-configured"><span><Sparkles size={15} /></span><p>کلید API را اضافه کنید تا پاسخ‌های واقعی فعال شوند.</p><button onClick={() => onNavigate('ai')}>تنظیم هوش مصنوعی <ArrowLeft size={14} /></button></div>}
        {data.runtime.aiConfigured && <button className="panel-footer-action" onClick={() => onNavigate('ai')}>مدیریت تنظیمات دستیار <ArrowLeft size={14} /></button>}
      </div>
    </section>

    <section className="dashboard-grid lower-dashboard-grid">
      <div className="panel recent-panel">
        <div className="panel-heading"><div><h2>گفت‌وگوهای اخیر</h2><p>آخرین پیام‌های دریافت‌شده از مشتریان</p></div><button className="text-button" onClick={() => onNavigate('inbox')}>مشاهدهٔ صندوق <ArrowLeft size={15} /></button></div>
        <div className="table-scroll"><table className="recent-table"><thead><tr><th>مشتری</th><th>ربات</th><th>آخرین پیام</th><th>وضعیت</th><th>زمان</th><th /></tr></thead><tbody>
          {latest.map((conversation) => <tr key={conversation.id} onClick={() => onNavigate('inbox')}>
            <td><div className="customer-cell"><span className={`avatar avatar-${conversation.avatar}`}>{conversation.initials}</span><span><strong>{conversation.name}</strong><small>@{conversation.username || 'کاربر'}</small></span></div></td>
            <td><span className="bot-name-cell"><span className="bot-mini-dot" />{conversation.botName}</span></td>
            <td><span className="message-preview-cell">{conversation.lastMessage}</span></td>
            <td><ConversationStatus status={conversation.status} /></td>
            <td className="time-cell">{shortRelative(conversation.updatedAt)}</td>
            <td><ChevronLeft size={16} className="row-chevron" /></td>
          </tr>)}
        </tbody></table></div>
        {!latest.length && <EmptyState icon={Inbox} title="هنوز گفت‌وگویی ندارید" text="بعد از اتصال ربات، پیام‌های مشتری‌ها اینجا دیده می‌شوند." />}
      </div>
      <div className="panel bots-overview-panel">
        <div className="panel-heading"><div><h2>ربات‌های تلگرام</h2><p>وضعیت اتصال و فعالیت امروز</p></div><button className="icon-button small-icon-button" onClick={onAddBot} aria-label="افزودن ربات"><Plus size={17} /></button></div>
        <div className="mini-bot-list">{bots.slice(0, 3).map((bot) => <MiniBotRow key={bot.id} bot={bot} />)}</div>
        <button className="panel-footer-action" onClick={() => onNavigate('bots')}>مشاهدهٔ همهٔ ربات‌ها <ArrowLeft size={14} /></button>
      </div>
    </section>
  </div>;
}

function MetricCard({ label, value, change, trend, icon: Icon, tone, hint, chart }) {
  return <div className="metric-card"><div className="metric-top"><span className={`metric-icon metric-icon-${tone}`}><Icon size={19} /></span><button className="metric-more" aria-label={`جزئیات ${label}`}><MoreHorizontal size={19} /></button></div><div className="metric-value-row"><div><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong></div><MiniSparkline values={chart} tone={tone} /></div><div className="metric-foot"><span className={`metric-change ${trend === 'up' ? 'change-up' : trend === 'neutral' ? 'change-neutral' : ''}`}>{trend === 'up' && <ArrowUpRight size={13} />}{change}</span><span>{hint}</span></div></div>;
}

function MiniSparkline({ values, tone }) {
  const max = Math.max(1, ...values);
  const points = values.map((value, index) => `${(index / Math.max(1, values.length - 1)) * 76},${32 - (value / max) * 26}`).join(' ');
  return <svg className={`mini-sparkline spark-${tone}`} viewBox="0 0 76 36" aria-hidden="true"><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ConversationStatus({ status }) {
  const labels = { waiting: 'در انتظار پاسخ', open: 'در حال پیگیری', closed: 'بسته‌شده' };
  const statusClass = { waiting: 'status-waiting', open: 'status-open', closed: 'status-closed' };
  return <span className={`conversation-status ${statusClass[status] || 'status-open'}`}><i />{labels[status] || 'در حال پیگیری'}</span>;
}

function MiniBotRow({ bot }) {
  return <div className="mini-bot-row"><BotAvatar bot={bot} /><span className="mini-bot-copy"><strong>{bot.name}</strong><small>@{bot.username || 'توکن ثبت نشده'}</small></span><span className={`mini-bot-status ${bot.status === 'active' ? 'mini-active' : 'mini-inactive'}`}><i />{bot.status === 'active' ? 'فعال' : bot.status === 'paused' ? 'متوقف' : 'پیش‌نویس'}</span></div>;
}

function BotAvatar({ bot, size = 'normal' }) {
  return <span className={`bot-avatar bot-avatar-${bot.color || 'mint'} ${size === 'large' ? 'bot-avatar-large' : ''}`}><Bot size={size === 'large' ? 23 : 18} /><span className="bot-avatar-spark">✦</span></span>;
}

function BotsPage({ data, reload, notify, onAddBot, onConnect }) {
  const [busyId, setBusyId] = useState('');
  const bots = data.bots || [];
  const active = bots.filter((bot) => bot.status === 'active').length;
  const deployed = bots.filter((bot) => !bot.demo && bot.status === 'active').length;
  const perform = async (bot, action) => {
      if (bot.demo) {
      notify('این کارت نمونهٔ نمایشی است. برای اجرای واقعی، ربات خودتان را با توکن BotFather اضافه کنید.', 'info');
      return;
    }
    if (action === 'more') {
      notify(`ربات «${bot.name}» — وضعیت: ${bot.status === 'active' ? 'فعال' : bot.status === 'paused' ? 'متوقف' : 'پیش‌نویس'}.`, 'info');
      return;
    }
    setBusyId(bot.id);
    try {
      if (action === 'deploy') await api(`/api/bots/${bot.id}/deploy`, { method: 'POST' });
      else await api(`/api/bots/${bot.id}/status`, { method: 'PATCH', body: JSON.stringify({ active: action === 'resume' }) });
      await reload();
      notify(action === 'pause' ? 'ربات متوقف شد.' : 'ربات روی سرور منتشر و فعال شد.');
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  return <div className="bots-page">
    <PageIntro eyebrow="مرکز مدیریت ربات‌ها" title="ربات‌های تلگرام شما" description="هر ربات را به صندوق پشتیبانی وصل کنید و انتشارش را مستقیماً از همین پنل انجام دهید." action={<button className="button button-primary" onClick={onAddBot}><Plus size={17} /> ساخت ربات جدید</button>} />
    <section className="bot-summary-grid">
      <SummaryTile icon={Bot} label="همهٔ ربات‌ها" value={faNumber(bots.length)} foot="در فضای کاری" tone="blue" />
      <SummaryTile icon={Activity} label="در حال اجرا" value={faNumber(active)} foot={data.runtime.demoData ? `${faNumber(deployed)} اتصال واقعی` : 'روی سرور تلگرام'} tone="green" />
      <SummaryTile icon={Users} label="کل کاربران" value={faNumber(bots.reduce((sum, bot) => sum + (bot.users || 0), 0))} foot="مجموع کاربران ربات‌ها" tone="violet" />
      <SummaryTile icon={MessageCircle} label="پیام امروز" value={faNumber(bots.reduce((sum, bot) => sum + (bot.messagesToday || 0), 0))} foot="مجموع پیام‌های دریافتی" tone="amber" />
    </section>
    <div className="bot-list-heading"><div><h2>فهرست ربات‌ها <span>{faNumber(bots.length)}</span></h2><p>وضعیت اتصال، انتشار و عملکرد هر ربات</p></div><button className="filter-button"><Filter size={15} /> همهٔ وضعیت‌ها <ChevronDown size={14} /></button></div>
    <div className="bot-card-grid">{bots.map((bot) => <BotCard key={bot.id} bot={bot} busy={busyId === bot.id} onAction={perform} onConnect={onConnect} onPublish={() => perform(bot, 'deploy')} />)}</div>
    {bots.length === 0 && <EmptyState icon={Bot} title="رباتی اضافه نشده" text="با توکن BotFather اولین ربات خود را بسازید و روی سرور منتشر کنید." action={<button className="button button-primary" onClick={onAddBot}><Plus size={16} /> افزودن ربات</button>} />}
    <section className="publish-info-card"><div className="publish-info-icon"><Cloud size={20} /></div><div><strong>همیشه روشن، بدون اجرای دستی</strong><p>ربات‌های منتشرشده از طریق webhook و یک سرویس پایدار روی سرور پاسخ می‌دهند. با راه‌اندازی systemd، بعد از خاموش و روشن شدن اوبونتو هم خودکار بالا می‌آیند.</p></div><button className="text-button" onClick={() => notify('مراحل نصب Ubuntu در فایل README پروژه قرار دارد.', 'info')}>راهنمای راه‌اندازی <ArrowLeft size={14} /></button></section>
  </div>;
}

function SummaryTile({ icon: Icon, label, value, foot, tone }) {
  return <div className="summary-tile"><span className={`summary-tile-icon tone-${tone}`}><Icon size={19} /></span><div><span>{label}</span><strong>{value}</strong><small>{foot}</small></div></div>;
}

function BotCard({ bot, busy, onAction, onConnect, onPublish }) {
  const live = bot.status === 'active';
  const paused = bot.status === 'paused';
  const hasToken = Boolean(bot.username);
  return <article className="bot-card">
    <div className="bot-card-top"><BotAvatar bot={bot} size="large" /><button className="icon-button small-icon-button" aria-label={`گزینه‌های ${bot.name}`} onClick={() => onAction(bot, 'more')}><MoreHorizontal size={18} /></button></div>
    <div className="bot-card-title-row"><div><h3>{bot.name}</h3><span className="bot-username">@{bot.username || 'توکن ثبت نشده'}</span></div><span className={`bot-card-status ${live ? 'bot-live' : paused ? 'bot-paused' : 'bot-draft'}`}><i />{live ? 'در حال اجرا' : paused ? 'متوقف' : 'پیش‌نویس'}</span></div>
    <div className="bot-card-tags"><span className="category-tag">{bot.category || 'پشتیبانی'}</span>{bot.demo && <span className="demo-tag"><Sparkles size={12} /> نمونه</span>}{bot.lastDeploymentAt && <span className="deploy-time"><CheckCircle2 size={12} /> منتشرشده</span>}</div>
    <div className="bot-card-stats"><div><span>کاربران</span><strong>{faNumber(bot.users)}</strong></div><div><span>پیام امروز</span><strong>{faNumber(bot.messagesToday)}</strong></div><div><span>میانگین پاسخ</span><strong>{bot.responseTime || '—'}</strong></div></div>
    <div className="bot-card-footer"><span className="last-active"><span className={`tiny-status ${live ? 'tiny-online' : ''}`} />{bot.lastSeenAt ? `آخرین فعالیت ${shortRelative(bot.lastSeenAt)}` : 'هنوز منتشر نشده'}</span>
      {bot.demo ? <button className="bot-action-button" onClick={() => onAction(bot, 'demo')}>جزئیات <ArrowLeft size={14} /></button>
        : !hasToken ? <button className="bot-action-button bot-action-primary" onClick={() => onConnect(bot)}><Plus size={14} /> افزودن توکن</button>
          : live ? <button className="bot-action-button" disabled={busy} onClick={() => onAction(bot, 'pause')}><span className="button-dot button-dot-pause" /> توقف ربات</button>
            : paused ? <button className="bot-action-button bot-action-primary" disabled={busy} onClick={() => onAction(bot, 'resume')}><RefreshCw size={14} /> راه‌اندازی</button>
              : <button className="bot-action-button bot-action-primary" disabled={busy} onClick={onPublish}>{busy ? <span className="button-spinner" /> : <Cloud size={15} />} انتشار روی سرور</button>}
    </div>
  </article>;
}

function PageIntro({ eyebrow, title, description, action }) {
  return <div className="page-intro"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function BotModal({ onClose, onCreated }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('پشتیبانی');
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true); setError('');
    try {
      const result = await api('/api/bots', { method: 'POST', body: JSON.stringify({ name, category, token }) });
      onCreated(result.message);
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  };
  return <ModalFrame title="افزودن ربات تلگرام" subtitle="ربات را یک‌بار متصل کنید؛ اجرای بعدی را پنل انجام می‌دهد." onClose={onClose} icon={Bot}>
    <form onSubmit={handleSubmit} className="modal-form">
      <label className="form-field"><span>نام نمایشی ربات <b>*</b></span><input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="مثلاً پشتیبانی فروشگاه" required minLength={2} maxLength={48} /></label>
      <label className="form-field"><span>نوع استفاده</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option>پشتیبانی</option><option>فروشگاه</option><option>اطلاع‌رسانی</option><option>رزرو و نوبت‌دهی</option><option>سایر</option></select></label>
      <label className="form-field"><span>توکن BotFather <small>برای اتصال واقعی</small></span><div className="password-input"><input value={token} onChange={(event) => setToken(event.target.value)} type={showToken ? 'text' : 'password'} placeholder="123456789:AA..." autoComplete="off" /><button type="button" onClick={() => setShowToken((value) => !value)} aria-label="نمایش یا پنهان کردن توکن">{showToken ? <EyeOff size={17} /> : <Eye size={17} />}</button></div><small className="field-help">توکن فقط برای اتصال به تلگرام استفاده و به‌صورت رمزگذاری‌شده روی سرور ذخیره می‌شود. برای ساخت ربات به <a href="https://t.me/BotFather" target="_blank" rel="noreferrer">@BotFather</a> پیام دهید.</small></label>
      <div className="modal-note"><ShieldCheck size={16} /><span>توکن هرگز در پنل نمایش داده نمی‌شود. اگر هنوز آماده نیستید، ربات را بدون توکن به‌صورت پیش‌نویس بسازید.</span></div>
      {error && <div className="inline-alert alert-error modal-error">{error}</div>}
      <div className="modal-actions"><button type="button" className="button button-ghost" onClick={onClose}>انصراف</button><button className="button button-primary" disabled={saving || name.trim().length < 2}>{saving ? <span className="button-spinner" /> : <Plus size={16} />}{saving ? 'در حال بررسی...' : 'ساخت ربات'}</button></div>
    </form>
  </ModalFrame>;
}

function ConnectBotModal({ bot, onClose, onConnected }) {
  const [token, setToken] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await api(`/api/bots/${bot.id}/connect`, { method: 'POST', body: JSON.stringify({ token }) });
      await onConnected();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return <ModalFrame title="اتصال توکن تلگرام" subtitle={`ربات «${bot.name}» را به BotFather متصل کنید.`} onClose={onClose} icon={LockKeyhole}>
    <form onSubmit={submit} className="modal-form"><label className="form-field"><span>توکن BotFather <b>*</b></span><div className="password-input"><input autoFocus value={token} onChange={(event) => setToken(event.target.value)} type={show ? 'text' : 'password'} placeholder="توکن را اینجا وارد کنید" autoComplete="off" required /><button type="button" onClick={() => setShow((value) => !value)}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button></div><small className="field-help">سرور با متد getMe توکن را بررسی می‌کند؛ سپس می‌توانید ربات را منتشر کنید.</small></label>
      {error && <div className="inline-alert alert-error modal-error">{error}</div>}
      <div className="modal-actions"><button type="button" className="button button-ghost" onClick={onClose}>انصراف</button><button className="button button-primary" disabled={busy || !token.trim()}>{busy ? <span className="button-spinner" /> : <Check size={16} />}{busy ? 'در حال بررسی...' : 'تأیید اتصال'}</button></div>
    </form>
  </ModalFrame>;
}

function ModalFrame({ title, subtitle, icon: Icon, children, onClose }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-header"><span className="modal-icon"><Icon size={20} /></span><div><h2 id="modal-title">{title}</h2><p>{subtitle}</p></div><button className="icon-button" onClick={onClose} aria-label="بستن"><X size={18} /></button></div>{children}</div></div>;
}

function InboxPage({ data, reload, notify, search, onSearchChange }) {
  const conversations = data.conversations || [];
  const [selectedId, setSelectedId] = useState(conversations[0]?.id || '');
  const [filter, setFilter] = useState('all');
  const selected = conversations.find((conversation) => conversation.id === selectedId) || conversations[0];
  const visible = useMemo(() => conversations.filter((conversation) => {
    const matchesFilter = filter === 'all' || (filter === 'waiting' ? conversation.status === 'waiting' : conversation.status !== 'closed');
    const needle = search.trim().toLowerCase();
    const matchesSearch = !needle || `${conversation.name} ${conversation.username} ${conversation.lastMessage} ${conversation.botName}`.toLowerCase().includes(needle);
    return matchesFilter && matchesSearch;
  }).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)), [conversations, filter, search]);

  useEffect(() => {
    if (!selectedId && conversations[0]) setSelectedId(conversations[0].id);
  }, [selectedId, conversations]);
  useEffect(() => {
    if (selected?.unread) api(`/api/conversations/${selected.id}/read`, { method: 'PUT' }).then(reload).catch(() => {});
  }, [selectedId]);

  const sendReply = async (text) => {
    try {
      await api(`/api/conversations/${selected.id}/reply`, { method: 'POST', body: JSON.stringify({ text }) });
      await reload();
    } catch (error) { notify(error.message, 'error'); throw error; }
  };
  const resolve = async () => {
    try {
      const resolved = selected.status !== 'closed';
      await api(`/api/conversations/${selected.id}/resolve`, { method: 'PUT', body: JSON.stringify({ resolved }) });
      await reload();
      notify(resolved ? 'گفت‌وگو به‌عنوان حل‌شده ثبت شد.' : 'گفت‌وگو دوباره باز شد.');
    } catch (error) { notify(error.message, 'error'); }
  };

  return <div className="inbox-page">
    <PageIntro eyebrow="میز پشتیبانی" title="صندوق گفت‌وگو" description="گفت‌وگوهای ربات‌های تلگرام را یک‌جا ببینید و پاسخ دهید." action={<div className="inbox-live"><span className="live-pulse" /> همگام‌سازی فعال</div>} />
    <div className="inbox-workspace">
      <aside className="conversation-list-panel">
        <div className="conversation-list-head"><div><h2>گفت‌وگوها</h2><span>{faNumber(conversations.length)} مورد</span></div><button className="icon-button small-icon-button" aria-label="فیلترها"><Filter size={16} /></button></div>
        <label className="inbox-search"><Search size={16} /><input value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="جست‌وجوی نام یا پیام..." /></label>
        <div className="conversation-tabs"><button className={filter === 'all' ? 'tab-active' : ''} onClick={() => setFilter('all')}>همه <span>{faNumber(conversations.length)}</span></button><button className={filter === 'waiting' ? 'tab-active' : ''} onClick={() => setFilter('waiting')}>در انتظار <span>{faNumber(conversations.filter((conversation) => conversation.status === 'waiting').length)}</span></button><button className={filter === 'open' ? 'tab-active' : ''} onClick={() => setFilter('open')}>باز</button></div>
        <div className="conversation-list-scroll">{visible.map((conversation) => <button key={conversation.id} className={`conversation-list-item ${selected?.id === conversation.id ? 'conversation-selected' : ''}`} onClick={() => setSelectedId(conversation.id)}>
          <span className={`avatar avatar-${conversation.avatar}`}>{conversation.initials}</span><span className="conversation-list-copy"><span className="conversation-name-row"><strong>{conversation.name}</strong><time>{timeOf(conversation.updatedAt)}</time></span><span className="conversation-last-message">{conversation.lastMessage}</span><span className="conversation-list-meta"><span className="conversation-bot-label"><Bot size={11} />{conversation.botName}</span>{conversation.unread > 0 && <i className="unread-count">{faNumber(conversation.unread)}</i>}</span></span>
        </button>)}
          {!visible.length && <div className="inbox-empty"><Inbox size={23} /><strong>موردی پیدا نشد</strong><span>فیلتر یا عبارت جست‌وجو را تغییر دهید.</span></div>}
        </div>
      </aside>
      {selected ? <ConversationThread key={selected.id} conversation={selected} onSend={sendReply} onResolve={resolve} notify={notify} /> : <div className="conversation-empty-state"><MessageCircle size={30} /><h3>یک گفت‌وگو را انتخاب کنید</h3><p>پیام‌های مشتری‌ها اینجا نمایش داده می‌شود.</p></div>}
    </div>
  </div>;
}

function ConversationThread({ conversation, onSend, onResolve, notify }) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestionSource, setSuggestionSource] = useState('');
  const [showInfo, setShowInfo] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [conversation.messages.length]);

  const useSuggestion = async () => {
    setSuggesting(true); setSuggestionSource('');
    try {
      const result = await api(`/api/conversations/${conversation.id}/suggest`, { method: 'POST' });
      setDraft(result.text);
      setSuggestionSource(result.source);
      notify(result.source === 'ai' ? 'پیشنهاد هوش مصنوعی آماده شد.' : result.source === 'handoff' ? 'پیشنهاد ارجاع به اپراتور آماده شد.' : 'پاسخ نمونه آماده شد؛ برای AI واقعی کلید API را ثبت کنید.', result.source === 'demo' ? 'info' : 'success');
    } catch (error) { notify(error.message, 'error'); }
    finally { setSuggesting(false); }
  };
  const submit = async () => {
    if (!draft.trim() || sending) return;
    setSending(true);
    try { await onSend(draft.trim()); setDraft(''); setSuggestionSource(''); }
    catch { /* Error is presented by the parent. Keep the draft for editing. */ }
    finally { setSending(false); }
  };
  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); submit(); }
  };

  return <section className="conversation-thread">
    <div className="thread-header"><div className="thread-customer"><span className={`avatar avatar-${conversation.avatar} thread-avatar`}>{conversation.initials}</span><span><strong>{conversation.name}</strong><small><span className="online-indicator" /> @{conversation.username || 'کاربر تلگرام'} <i /> از طریق {conversation.botName}</small></span></div><div className="thread-actions"><ConversationStatus status={conversation.status} /><button className={`icon-button ${showInfo ? 'is-active' : ''}`} aria-label="اطلاعات گفت‌وگو" onClick={() => setShowInfo((value) => !value)}><UserRound size={17} /></button><button className="icon-button" aria-label="گزینه‌های بیشتر" onClick={() => notify('تنظیمات بیشتر گفت‌وگو به‌زودی در دسترس است.', 'info')}><MoreHorizontal size={18} /></button></div></div>
    <div className="thread-date"><span /> امروز <span /></div>
    <div className="thread-content-area">
      <div className="messages-scroll">{conversation.messages.map((message) => <MessageBubble key={message.id} message={message} conversation={conversation} />)}<div ref={messagesEndRef} /></div>
      {showInfo && <div className="thread-info-panel"><div className="info-panel-head"><strong>اطلاعات مشتری</strong><button onClick={() => setShowInfo(false)}><X size={15} /></button></div><span className={`avatar avatar-${conversation.avatar} info-avatar`}>{conversation.initials}</span><h3>{conversation.name}</h3><p>@{conversation.username || 'کاربر تلگرام'}</p><div className="info-detail-row"><span>ربات</span><strong>{conversation.botName}</strong></div><div className="info-detail-row"><span>وضعیت</span><ConversationStatus status={conversation.status} /></div><div className="info-tags"><span>برچسب‌ها</span><div>{(conversation.tags || []).map((tag) => <i key={tag}>{tag}</i>)}{!conversation.tags?.length && <small>بدون برچسب</small>}</div></div></div>}
    </div>
    <div className="thread-composer-area">
      {suggestionSource === 'demo' && <div className="suggestion-notice"><Sparkles size={13} /> این یک پاسخ نمونه است؛ برای پیشنهاد واقعی، کلید AI را در تنظیمات ثبت کنید.</div>}
      {suggestionSource === 'handoff' && <div className="suggestion-notice"><Headphones size={13} /> مدل این پیام را برای پاسخ دقیق‌تر نیازمند بررسی اپراتور تشخیص داد.</div>}
      <div className="composer-box"><textarea value={draft} onChange={(event) => { setDraft(event.target.value); setSuggestionSource(''); }} onKeyDown={onKeyDown} placeholder="پاسخ خود را بنویسید... (Enter برای ارسال)" rows={2} /><div className="composer-toolbar"><div className="composer-tools"><button className="composer-tool ai-composer-tool" onClick={useSuggestion} disabled={suggesting}><WandSparkles size={15} />{suggesting ? 'در حال نوشتن...' : 'پیشنهاد پاسخ با AI'}</button><span className="composer-hint">Shift + Enter برای خط جدید</span></div><button className="send-button" onClick={submit} disabled={!draft.trim() || sending} aria-label="ارسال پاسخ">{sending ? <span className="button-spinner" /> : <Send size={16} />}<span>ارسال</span></button></div></div>
      <div className="composer-bottom"><span><LockKeyhole size={12} /> پاسخ از طریق ربات تلگرام ارسال می‌شود</span><button className={`resolve-button ${conversation.status === 'closed' ? 'is-resolved' : ''}`} onClick={onResolve}>{conversation.status === 'closed' ? <><RefreshCw size={13} /> بازگشایی گفت‌وگو</> : <><CheckCircle2 size={14} /> بستن گفت‌وگو</>}</button></div>
    </div>
  </section>;
}

function MessageBubble({ message, conversation }) {
  const customer = message.from === 'customer';
  const ai = message.from === 'ai';
  return <div className={`message-row ${customer ? 'message-customer' : 'message-outgoing'} ${ai ? 'message-ai' : ''}`}>
    {!customer && <span className={`message-sender-avatar ${ai ? 'sender-ai' : 'sender-agent'}`}>{ai ? <Sparkles size={13} /> : 'م'}</span>}
    <div className="message-bubble-wrap"><div className="message-sender-label">{customer ? conversation.name : ai ? 'دستیار هوشمند' : 'مدیر سیستم'}{ai && <span className="ai-message-chip">AI</span>}</div><div className="message-bubble">{message.text}</div><div className="message-time">{timeOf(message.at)}{!customer && <CheckCheck size={13} />}</div></div>
    {customer && <span className={`avatar avatar-${conversation.avatar} message-customer-avatar`}>{conversation.initials}</span>}
  </div>;
}

function AutomationsPage({ data, reload, notify }) {
  const automations = data.settings.automations || [];
  const [savingId, setSavingId] = useState('');
  const [openRule, setOpenRule] = useState('smart-reply');
  const icons = { welcome: MessageCircle, 'smart-reply': Sparkles, handoff: Headphones, 'auto-tag': FileText };
  const toggle = async (rule) => {
    const updated = automations.map((item) => item.id === rule.id ? { ...item, enabled: !item.enabled } : item);
    setSavingId(rule.id);
    try {
      await api('/api/automations', { method: 'PUT', body: JSON.stringify({ automations: updated }) });
      await reload();
      notify(rule.enabled ? 'اتوماسیون غیرفعال شد.' : 'اتوماسیون فعال شد.');
    } catch (error) { notify(error.message, 'error'); }
    finally { setSavingId(''); }
  };
  return <div className="automations-page">
    <PageIntro eyebrow="جریان‌های کاری" title="اتوماسیون‌های هوشمند" description="برای پیام‌های تکراری، یک‌بار قانون تعریف کنید و بگذارید ربات بقیه را انجام دهد." action={<span className="automation-count"><Zap size={15} />{faNumber(automations.filter((rule) => rule.enabled).length)} فعال از {faNumber(automations.length)}</span>} />
    <div className="automation-hero"><div className="automation-hero-art"><span className="automation-orbit" /><span className="automation-bolt"><Zap size={23} fill="currentColor" /></span><i /><i /><i /></div><div><span className="eyebrow">جریان کاری شما</span><h2>زمان بیشتری برای کارهای مهم‌تر داشته باشید</h2><p>اتوماسیون‌ها روی webhookهای تلگرام اجرا می‌شوند و وضعیت هر گفت‌وگو در صندوق ورودی ثبت می‌شود.</p></div><div className="automation-hero-metric"><strong>{faNumber(automations.filter((rule) => rule.enabled).length)}</strong><span>قانون فعال</span><small>همگام‌سازی آنی</small></div></div>
    <div className="automation-layout"><section className="panel automation-list-panel"><div className="panel-heading"><div><h2>قوانین فعال</h2><p>روشن یا خاموش کردن هر جریان در لحظه</p></div><span className="live-label"><span className="live-pulse" /> زنده</span></div>
      <div className="automation-list">{automations.map((rule) => { const Icon = icons[rule.id] || Zap; return <article className={`automation-row ${openRule === rule.id ? 'automation-row-open' : ''}`} key={rule.id}>
        <button className="automation-row-main" onClick={() => setOpenRule(openRule === rule.id ? '' : rule.id)}><span className={`automation-icon automation-icon-${rule.tone}`}><Icon size={19} /></span><span className="automation-copy"><strong>{rule.title}</strong><small>{rule.description}</small></span><span className="automation-state-text">{rule.enabled ? 'فعال' : 'خاموش'}</span><ToggleSwitch checked={rule.enabled} busy={savingId === rule.id} onChange={(event) => { event.stopPropagation?.(); toggle(rule); }} /><ChevronDown size={16} className={`automation-chevron ${openRule === rule.id ? 'is-open' : ''}`} /></button>
        {openRule === rule.id && <div className="automation-expanded"><div><span className="expanded-label">زمان اجرا</span><strong>{rule.id === 'smart-reply' ? 'پس از دریافت هر پیام مشتری' : rule.id === 'handoff' ? 'هنگام درخواست اپراتور' : rule.id === 'welcome' ? 'در شروع گفت‌وگوی جدید' : 'پس از تشخیص موضوع پیام'}</strong></div><div><span className="expanded-label">ربات‌های مشمول</span><strong>{faNumber(data.bots.filter((bot) => bot.status === 'active').length)} ربات فعال</strong></div><button className="text-button" onClick={() => notify('تنظیمات جزئی این قانون در نسخهٔ فعلی از توضیحات بالا پیروی می‌کند.', 'info')}>جزئیات قانون <ArrowLeft size={13} /></button></div>}
      </article>; })}</div>
    </section><aside className="automation-side-column"><div className="panel automation-guide-card"><span className="guide-icon"><CircleHelp size={18} /></span><h3>اتوماسیون چطور کار می‌کند؟</h3><p>پیام مشتری با webhook امن دریافت می‌شود. قوانین فعال به ترتیب بررسی می‌شوند و نتیجه در صندوق گفت‌وگو ثبت می‌شود.</p><ol><li><i>۱</i> پیام وارد تلگرام می‌شود</li><li><i>۲</i> قانون مرتبط اجرا می‌شود</li><li><i>۳</i> پاسخ یا ارجاع ثبت می‌شود</li></ol></div><div className="automation-tip-card"><Sparkles size={16} /><span><strong>نکتهٔ حرفه‌ای</strong><small>برای پاسخ‌های دقیق‌تر، لحن و اطلاعات کسب‌وکارتان را در راهنمای هوش مصنوعی بنویسید.</small><button onClick={() => window.dispatchEvent(new CustomEvent('navigate-page', { detail: 'ai' }))}>تنظیم هوش مصنوعی <ArrowLeft size={13} /></button></span></div></aside></div>
  </div>;
}

function ToggleSwitch({ checked, onChange, busy = false, label }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label || (checked ? 'غیرفعال‌کردن' : 'فعال‌کردن')} className={`toggle-switch ${checked ? 'toggle-checked' : ''} ${busy ? 'toggle-busy' : ''}`} onClick={(event) => { event.stopPropagation(); if (!busy) onChange?.(event); }}><span /></button>;
}

function AIPage({ data, reload, notify }) {
  const settings = data.settings;
  const [form, setForm] = useState({
    aiEnabled: settings.aiEnabled,
    autoReply: settings.autoReply,
    confidence: settings.confidence,
    model: settings.model,
    systemPrompt: settings.systemPrompt,
  });
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [keySaving, setKeySaving] = useState(false);
  const [testMessage, setTestMessage] = useState('سلام، سفارش من هنوز به دستم نرسیده. چطور می‌تونم پیگیری کنم؟');
  const [testResult, setTestResult] = useState('');
  const [testing, setTesting] = useState(false);
  useEffect(() => { setForm({ aiEnabled: settings.aiEnabled, autoReply: settings.autoReply, confidence: settings.confidence, model: settings.model, systemPrompt: settings.systemPrompt }); }, [settings]);

  const saveSettings = async (event) => {
    event.preventDefault(); setSaving(true);
    try { await api('/api/settings', { method: 'PUT', body: JSON.stringify(form) }); await reload(); notify('تنظیمات هوش مصنوعی ذخیره شد.'); }
    catch (error) { notify(error.message, 'error'); }
    finally { setSaving(false); }
  };
  const saveApiKey = async () => {
    if (!apiKey.trim()) { notify('کلید API را وارد کنید.', 'error'); return; }
    setKeySaving(true);
    try { await api('/api/settings/ai-key', { method: 'PUT', body: JSON.stringify({ apiKey }) }); setApiKey(''); await reload(); notify('کلید API به‌صورت رمزگذاری‌شده ذخیره شد.'); }
    catch (error) { notify(error.message, 'error'); }
    finally { setKeySaving(false); }
  };
  const removeApiKey = async () => {
    setKeySaving(true);
    try { await api('/api/settings/ai-key', { method: 'PUT', body: JSON.stringify({ remove: true }) }); await reload(); notify('کلید ذخیره‌شده حذف شد.'); }
    catch (error) { notify(error.message, 'error'); }
    finally { setKeySaving(false); }
  };
  const runTest = async () => {
    setTesting(true); setTestResult('');
    try { const result = await api('/api/ai/test', { method: 'POST', body: JSON.stringify({ message: testMessage }) }); setTestResult(result.handoff ? `ارجاع به اپراتور انسانی: ${result.text}` : result.text); }
    catch (error) { notify(error.message, 'error'); }
    finally { setTesting(false); }
  };

  return <div className="ai-page">
    <PageIntro eyebrow="دستیار اختصاصی برند شما" title="پاسخ‌گوی هوشمند" description="با مدل زبانی و دستورالعمل اختصاصی، پیام‌ها را سریع و یکدست پاسخ دهید." action={<div className={`ai-overall-status ${data.runtime.aiConfigured ? 'ai-status-ready' : 'ai-status-missing'}`}><span className="ai-status-orb"><Sparkles size={16} /></span><span><strong>{data.runtime.aiConfigured ? 'سرویس متصل است' : 'کلید API ثبت نشده'}</strong><small>{data.runtime.aiConfigured ? `مدل ${settings.model}` : 'برای استفاده، کلید سرویس را وارد کنید'}</small></span></div>} />
    <div className="ai-page-grid"><section className="panel ai-config-panel"><div className="panel-heading"><div><h2>تنظیمات دستیار</h2><p>نحوهٔ آماده‌سازی و ارسال پاسخ خودکار</p></div><ToggleSwitch label="فعال یا غیرفعال کردن هوش مصنوعی" checked={form.aiEnabled} onChange={() => setForm((current) => ({ ...current, aiEnabled: !current.aiEnabled }))} /></div>
      <form className="ai-config-form" onSubmit={saveSettings}>
        <div className="form-two-columns"><label className="form-field"><span>مدل هوش مصنوعی</span><select value={form.model} onChange={(event) => setForm((current) => ({ ...current, model: event.target.value }))}><option value="gpt-4o-mini">GPT-4o mini · سریع و اقتصادی</option><option value="gpt-4.1-mini">GPT-4.1 mini · دقیق‌تر</option><option value="gpt-4o">GPT-4o · پیشرفته</option></select><small className="field-help">مدل باید در حساب سرویس شما فعال باشد.</small></label><div className="form-field confidence-field"><span>حساسیت ارجاع به اپراتور <strong>{faNumber(form.confidence)}٪</strong></span><input dir="ltr" type="range" min="50" max="100" value={form.confidence} onChange={(event) => setForm((current) => ({ ...current, confidence: Number(event.target.value) }))} /><div className="range-labels"><span>پاسخ‌گویی بیشتر</span><span>ارجاع محتاطانه‌تر</span></div><small className="field-help">این عدد راهنمای رفتاری مدل است، نه امتیاز آماری یا تضمین صحت.</small></div></div>
        <label className="form-field prompt-field"><span>راهنمای رفتاری و لحن پاسخ <small>System prompt</small></span><textarea rows={6} maxLength={6000} value={form.systemPrompt} onChange={(event) => setForm((current) => ({ ...current, systemPrompt: event.target.value }))} placeholder="مثلاً: شما دستیار فروشگاه هستید و به فارسی مؤدبانه پاسخ می‌دهید..." /><small className="field-help prompt-counter">{faNumber(form.systemPrompt.length)} / ۶۰۰۰ نویسه — اطلاعات واقعی کسب‌وکار، لحن برند و محدودیت‌ها را اضافه کنید.</small></label>
        <div className="auto-reply-row"><span className="auto-reply-icon"><MessageCircle size={16} /></span><span><strong>ارسال خودکار پاسخ AI</strong><small>پاسخ تولیدشده توسط AI بدون تأیید اپراتور برای مشتری فرستاده شود.</small></span><ToggleSwitch checked={form.autoReply} onChange={() => setForm((current) => ({ ...current, autoReply: !current.autoReply }))} /></div>
        <div className="ai-safety-note"><ShieldCheck size={16} /><span>اگر پاسخ مطمئن نباشد، دستورالعمل را طوری تنظیم کنید که مشتری به اپراتور انسانی ارجاع داده شود. کلید API رمزگذاری‌شده ذخیره می‌شود.</span></div>
        <div className="form-footer"><span><CheckCircle2 size={14} /> تغییرات فقط پس از ذخیره اعمال می‌شوند</span><button className="button button-primary" disabled={saving}>{saving ? <span className="button-spinner" /> : <Check size={16} />}{saving ? 'در حال ذخیره...' : 'ذخیرهٔ تنظیمات'}</button></div>
      </form>
    </section>
    <aside className="ai-side-column"><div className="panel api-key-panel"><div className="panel-heading"><div><h2>اتصال سرویس AI</h2><p>کلید API ارائه‌دهندهٔ مدل</p></div><span className={`key-status-dot ${data.runtime.aiConfigured ? 'key-status-on' : ''}`} /></div><div className={`key-state-box ${data.runtime.aiConfigured ? 'key-state-configured' : ''}`}><span className="key-state-icon">{data.runtime.aiConfigured ? <CheckCircle2 size={18} /> : <LockKeyhole size={18} />}</span><span><strong>{data.runtime.aiConfigured ? 'کلید API متصل است' : 'کلید API لازم است'}</strong><small>{data.runtime.aiConfigured ? 'مقدار کلید برای امنیت نمایش داده نمی‌شود.' : 'کلید از تنظیمات سرور دریافت نمی‌شود؛ از همین‌جا امن ذخیره کنید.'}</small></span></div><label className="form-field api-key-field"><span>کلید API</span><div className="password-input"><input value={apiKey} onChange={(event) => setApiKey(event.target.value)} type={showKey ? 'text' : 'password'} placeholder={data.runtime.aiConfigured ? 'برای تغییر، کلید جدید وارد کنید' : 'sk-...'} autoComplete="new-password" /><button type="button" onClick={() => setShowKey((value) => !value)}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></label><button className="button button-primary full-width-button" onClick={saveApiKey} disabled={keySaving || !apiKey.trim()}>{keySaving ? <span className="button-spinner" /> : <LockKeyhole size={15} />}{data.runtime.aiConfigured ? 'به‌روزرسانی کلید' : 'ذخیرهٔ امن کلید'}</button>{settings.aiKeySaved && <button className="remove-key-button" onClick={removeApiKey} disabled={keySaving}>حذف کلید ذخیره‌شده</button>}<p className="key-security-caption"><ShieldCheck size={13} /> رمزگذاری AES-256-GCM روی سرور</p></div>
      <div className="panel ai-test-panel"><div className="panel-heading"><div><h2>آزمایش پاسخ</h2><p>قبل از فعال‌سازی، لحن را بررسی کنید</p></div><WandSparkles size={18} className="test-heading-icon" /></div><label className="form-field"><span>پیام نمونهٔ مشتری</span><textarea rows={3} value={testMessage} onChange={(event) => setTestMessage(event.target.value)} /></label><button className="button button-secondary full-width-button" onClick={runTest} disabled={testing || !data.runtime.aiConfigured}>{testing ? <span className="button-spinner" /> : <Sparkles size={15} />}{testing ? 'در حال دریافت پاسخ...' : 'تولید پاسخ آزمایشی'}</button>{!data.runtime.aiConfigured && <small className="field-help centered-help">برای اجرای آزمایش، ابتدا کلید API را ثبت کنید.</small>}{testResult && <div className="test-result"><span><Sparkles size={14} /> پاسخ پیشنهادی</span><p>{testResult}</p></div>}</div></aside></div>
  </div>;
}

function AnalyticsPage({ data }) {
  const bots = data.bots || [];
  const conversations = data.conversations || [];
  const insights = getInsights(conversations);
  const weeks = getWeeklyActivity(conversations);
  const maxDayCount = Math.max(1, ...weeks.flatMap((day) => [day.inbound, day.outbound]));
  const openConversations = conversations.filter((conversation) => conversation.status === 'waiting').length;
  return <div className="analytics-page">
    <PageIntro eyebrow="گزارش عملکرد" title="گزارش‌ها و تحلیل‌ها" description="نمایی روشن از حجم پیام‌ها، وضعیت پاسخ‌گویی و عملکرد ربات‌ها." action={<button className="button button-secondary" onClick={() => window.print()}><FileText size={16} /> خروجی گزارش</button>} />
    <div className="analytics-kpis"><SummaryTile icon={MessageCircle} label="پیام‌های ثبت‌شده" value={faNumber(insights.messages.length)} foot="در گفت‌وگوهای موجود" tone="blue" /><SummaryTile icon={CheckCircle2} label="گفت‌وگوهای حل‌شده" value={conversations.length ? `${faNumber(insights.resolution)}٪` : '—'} foot={`${faNumber(insights.closed)} گفت‌وگوی بسته‌شده`} tone="green" /><SummaryTile icon={Timer} label="میانگین زمان پاسخ" value={insights.averageReply} foot="بر اساس پیام‌های ذخیره‌شده" tone="violet" /><SummaryTile icon={Sparkles} label="سهم پاسخ‌های AI" value={data.runtime.aiConfigured || data.runtime.demoData ? `${faNumber(insights.aiShare)}٪` : '—'} foot={`${faNumber(insights.aiReplies)} پاسخ ثبت‌شده`} tone="amber" /></div>
    <div className="analytics-grid"><section className="panel analytics-chart-panel"><div className="panel-heading"><div><h2>حجم پیام و پاسخ</h2><p>مقایسهٔ پیام‌های دریافتی و پاسخ‌های ارسال‌شده</p></div><span className="select-pill">۷ روز اخیر <ChevronDown size={14} /></span></div><div className="bar-chart">{weeks.map((day) => <div className="bar-day" key={day.date.toISOString()}><div className="bar-pair"><span className="bar-inbound" style={{ height: `${Math.max(3, (day.inbound / maxDayCount) * 100)}%` }} /><span className="bar-outbound" style={{ height: `${Math.max(3, (day.outbound / maxDayCount) * 100)}%` }} /></div><small>{new Intl.DateTimeFormat('fa-IR', { weekday: 'short' }).format(day.date)}</small></div>)}</div><div className="bar-chart-legend"><span><i className="legend-dot legend-blue" /> دریافتی</span><span><i className="legend-dot legend-mint" /> پاسخ‌داده‌شده</span></div></section><section className="panel resolution-panel"><div className="panel-heading"><div><h2>کیفیت پاسخ‌گویی</h2><p>نسبت حل درخواست‌ها</p></div><span className="resolution-icon"><CheckCircle2 size={18} /></span></div><div className="resolution-score"><strong>{conversations.length ? faNumber(insights.resolution) : '—'}<small>{conversations.length ? '٪' : ''}</small></strong><span><CheckCircle2 size={14} /> {faNumber(insights.closed)} بسته</span></div><div className="resolution-track"><span style={{ width: `${insights.resolution}%` }} /></div><div className="resolution-legend"><span>حل‌شده</span><strong>{faNumber(insights.closed)} گفت‌وگو</strong></div><div className="resolution-track muted-track"><span style={{ width: `${conversations.length ? Math.min(100, (openConversations / conversations.length) * 100) : 0}%` }} /></div><div className="resolution-legend"><span>منتظر پاسخ</span><strong>{faNumber(openConversations)} مورد فعال</strong></div><div className="resolution-note"><Sparkles size={14} /> {data.runtime.aiConfigured ? 'نسبت‌ها بر اساس پیام‌ها و گفت‌وگوهای ذخیره‌شده محاسبه می‌شوند.' : 'برای فعال‌شدن پاسخ خودکار واقعی، کلید AI را در تنظیمات ثبت کنید.'}</div></section></div>
    <section className="panel analytics-bots-panel"><div className="panel-heading"><div><h2>عملکرد ربات‌ها</h2><p>مقایسهٔ فعالیت امروز هر ربات</p></div><button className="text-button" onClick={() => window.dispatchEvent(new CustomEvent('navigate-page', { detail: 'bots' }))}>مدیریت ربات‌ها <ArrowLeft size={14} /></button></div><div className="analytics-bot-list">{bots.map((bot) => <div className="analytics-bot-row" key={bot.id}><BotAvatar bot={bot} /><span className="analytics-bot-name"><strong>{bot.name}</strong><small>@{bot.username || 'پیش‌نویس'}</small></span><span className="analytics-bot-messages"><strong>{faNumber(bot.messagesToday)}</strong><small>پیام امروز</small></span><div className="analytics-bar"><span style={{ width: `${Math.max(8, Math.min(100, bot.messagesToday / Math.max(1, ...bots.map((item) => item.messagesToday || 0)) * 100))}%` }} /></div><span className={`mini-bot-status ${bot.status === 'active' ? 'mini-active' : 'mini-inactive'}`}><i />{bot.status === 'active' ? 'فعال' : 'پیش‌نویس'}</span></div>)}</div></section>
  </div>;
}

function SettingsPage({ data, reload, notify }) {
  const [publicUrl, setPublicUrl] = useState(data.runtime.publicUrl || '');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => setPublicUrl(data.runtime.publicUrl || ''), [data.runtime.publicUrl]);
  const save = async (event) => {
    event.preventDefault(); setSaving(true);
    try { await api('/api/settings', { method: 'PUT', body: JSON.stringify({ publicUrl }) }); await reload(); notify('نشانی عمومی ذخیره شد.'); }
    catch (error) { notify(error.message, 'error'); }
    finally { setSaving(false); }
  };
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { notify('دسترسی کپی در مرورگر در دسترس نیست.', 'error'); }
  };
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-domain.com';
  const hookExample = `${publicUrl || origin}/telegram/شناسه-ربات`;
  return <div className="settings-page">
    <PageIntro eyebrow="امنیت و پیکربندی" title="تنظیمات پنل" description="دامنهٔ عمومی و روش اتصال ربات‌ها به سرور Ubuntu را مدیریت کنید." action={<span className="settings-secure-badge"><ShieldCheck size={15} /> فضای کاری امن</span>} />
    <div className="settings-layout"><div className="settings-main-column"><section className="panel settings-card"><div className="settings-section-heading"><span className="settings-section-icon icon-blue"><Globe2 size={19} /></span><div><h2>دامنهٔ عمومی سرور</h2><p>تلگرام فقط از طریق HTTPS می‌تواند به webhook سرور شما وصل شود.</p></div></div><form onSubmit={save}><label className="form-field"><span>نشانی اصلی پنل <b>*</b></span><div className="url-input"><span><LockKeyhole size={14} /> https://</span><input value={publicUrl.replace(/^https:\/\//, '')} onChange={(event) => setPublicUrl(event.target.value ? `https://${event.target.value.replace(/^https?:\/\//, '')}` : '')} placeholder="insta.amirrezasalehi.ir" dir="ltr" /></div><small className="field-help">دامنه باید گواهی SSL معتبر داشته باشد و به آدرس عمومی سرور اشاره کند.</small></label><div className="webhook-preview"><span className="webhook-preview-icon"><ExternalLink size={15} /></span><span><small>نمونهٔ webhook پس از انتشار</small><code dir="ltr">{hookExample}</code></span><button type="button" onClick={() => copy(hookExample)} aria-label="کپی نشانی webhook">{copied ? <Check size={15} /> : <Copy size={15} />}</button></div><button className="button button-primary" disabled={saving}>{saving ? <span className="button-spinner" /> : <Check size={15} />}{saving ? 'در حال ذخیره...' : 'ذخیرهٔ دامنه'}</button></form></section>
      <section className="panel settings-card"><div className="settings-section-heading"><span className="settings-section-icon icon-green"><Cloud size={19} /></span><div><h2>وضعیت سرور</h2><p>اطلاعات اجرای فعلی سرویس مدیریت تلگرام</p></div><span className="server-running"><i /> آنلاین</span></div><div className="server-status-list"><div><span>نشانی HTTPS</span><strong>{data.runtime.publicUrlConfigured ? <><CheckCircle2 size={14} /> تنظیم‌شده</> : <><CircleHelp size={14} /> تنظیم نشده</>}</strong></div><div><span>رمزگذاری توکن‌ها</span><strong>{data.runtime.encryptionConfigured ? <><CheckCircle2 size={14} /> کلید پایدار فعال</> : <><CircleHelp size={14} /> فقط محیط توسعه</>}</strong></div><div><span>سرویس هوش مصنوعی</span><strong>{data.runtime.aiConfigured ? <><CheckCircle2 size={14} /> متصل</> : <><CircleHelp size={14} /> کلید ثبت نشده</>}</strong></div><div><span>ربات‌های واقعی فعال</span><strong>{faNumber(data.runtime.counts.active)} ربات</strong></div></div></section>
      <section className="panel settings-card deployment-settings-card"><div className="settings-section-heading"><span className="settings-section-icon icon-purple"><RefreshCw size={19} /></span><div><h2>انتشار خودکار روی Ubuntu</h2><p>سرویس با systemd هنگام راه‌اندازی سرور دوباره اجرا می‌شود.</p></div></div><div className="deploy-steps"><div><span>۱</span><p><strong>ربات را در پنل بسازید</strong><small>توکن BotFather را یک‌بار اضافه و تأیید کنید.</small></p></div><div><span>۲</span><p><strong>دامنه را به سرور وصل کنید</strong><small>پس از تنظیم DNS، نصب‌کننده Nginx و HTTPS را خودکار راه می‌اندازد.</small></p></div><div><span>۳</span><p><strong>روی «انتشار» بزنید</strong><small>پنل webhook را به تلگرام ثبت می‌کند؛ اجرای جداگانه لازم نیست.</small></p></div></div><div className="systemd-note"><Zap size={15} /><span>از VPS اوبونتو با یک فرمان نصب کنید؛ DNS دامنه باید از قبل تنظیم شده و پورت‌های ۸۰ و ۴۴۳ باز باشند.</span><button onClick={() => copy('curl -fsSL https://raw.githubusercontent.com/amirrzairan/tel/main/install-from-github.sh | sudo bash -s -- insta.amirrezasalehi.ir admin@insta.amirrezasalehi.ir')}>کپی فرمان نصب <Copy size={13} /></button></div></section></div>
      <aside className="settings-side-column"><div className="settings-security-card"><div className="security-shield"><ShieldCheck size={23} /></div><h3>امنیت در اولویت است</h3><p>توکن ربات و کلید هوش مصنوعی با AES-256-GCM رمزگذاری می‌شوند. دسترسی پنل را با گذرواژهٔ مدیریت محدود کنید.</p><ul><li><CheckCircle2 size={14} /> کلیدها هرگز به مرورگر برگردانده نمی‌شوند</li><li><CheckCircle2 size={14} /> webhook با secret token اعتبارسنجی می‌شود</li><li><CheckCircle2 size={14} /> پنل HTTPS و SameSite cookie دارد</li></ul></div><div className="panel telegram-setup-card"><div className="telegram-logo-small"><Send size={18} fill="currentColor" /></div><h3>نیاز به ساخت ربات دارید؟</h3><p>در تلگرام به BotFather پیام دهید، /newbot را اجرا کنید و توکن را در این پنل وارد کنید.</p><a href="https://t.me/BotFather" target="_blank" rel="noreferrer">باز کردن BotFather <SquareArrowOutUpRight size={14} /></a></div></aside></div>
  </div>;
}

function EmptyState({ icon: Icon, title, text, action }) {
  return <div className="empty-state"><span><Icon size={23} /></span><strong>{title}</strong><p>{text}</p>{action}</div>;
}

function LoginScreen({ onLogin, notify, toast }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onLogin(password); }
    catch (err) { setError(err.message); notify(err.message, 'error'); }
    finally { setBusy(false); }
  };
  return <div className="login-screen" dir="rtl"><div className="login-decoration login-decoration-one" /><div className="login-decoration login-decoration-two" /><div className="login-card"><Brand /><span className="login-icon"><LockKeyhole size={22} /></span><h1>ورود به پنل مدیریت</h1><p>برای دسترسی به فضای کاری، گذرواژهٔ مدیریت را وارد کنید.</p><form onSubmit={submit}><label className="form-field"><span>گذرواژهٔ مدیریت</span><div className="password-input"><input autoFocus type={show ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="گذرواژه را وارد کنید" autoComplete="current-password" /><button type="button" onClick={() => setShow((value) => !value)}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>{error && <div className="login-error">{error}</div>}<button className="button button-primary full-width-button" disabled={busy || !password}>{busy ? <span className="button-spinner" /> : <ArrowLeft size={16} />}{busy ? 'در حال بررسی...' : 'ورود امن'}</button></form><div className="login-security"><ShieldCheck size={14} /> اتصال رمزگذاری‌شده و امن</div></div>{toast && <Toast toast={toast} />}</div>;
}

function Toast({ toast }) {
  const Icon = toast.kind === 'error' ? CircleHelp : toast.kind === 'info' ? CircleHelp : CheckCircle2;
  return <div className={`toast toast-${toast.kind}`} role="status"><Icon size={17} /><span>{toast.message}</span><button onClick={() => { const event = new CustomEvent('dismiss-toast'); window.dispatchEvent(event); }} aria-label="بستن اعلان"><X size={15} /></button></div>;
}

export default App;
