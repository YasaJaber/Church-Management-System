import type { Metadata } from 'next'
import './globals.css'
import { AuthProvider } from '@/context/AuthContextSimple'
import { NotificationProvider } from '@/context/NotificationContext'
import { ThemeProvider } from '@/context/ThemeContext'
import ErrorBoundary from '@/components/ErrorBoundary'
import { Toaster } from 'react-hot-toast'

export const metadata: Metadata = {
  title: 'كنيسة الشهيد مار جرجس - بأولاد علي - نظام إدارة الكنيسة',
  description: 'نظام إدارة شئون الكنيسة والأطفال والخدام',
  keywords: ['كنيسة', 'إدارة', 'أطفال', 'خدام', 'حضور'],
  authors: [{ name: 'Church Management Team' }],
  icons: {
    icon: '/saint-george.png',
    shortcut: '/saint-george.png',
    apple: '/saint-george.png',
  },
}

// Script to prevent flash of unstyled content
const themeScript = `
  (function() {
    try {
      var theme = localStorage.getItem('theme');
      if (theme === 'dark' || (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        document.documentElement.classList.add('dark');
      }
    } catch (e) {}
  })();
`;

// Boot guard: the first screen is server-rendered, so if a JS chunk fails to load or the
// server is waking up, the loading screen would stay forever with no way out. This runs
// before React: after 12s it offers a retry, and a failed chunk load retries once on its own.
const bootGuardScript = `
  (function () {
    var RETRY_KEY = 'cm_boot_retry_at';
    function clearStuck() {
      var el = document.getElementById('cm-boot-stuck');
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }
    window.__cmMarkReady = function () {
      window.__cmBootOk = true;
      clearStuck();
    };
    function reloadOnce() {
      try {
        var last = Number(sessionStorage.getItem(RETRY_KEY) || 0);
        if (Date.now() - last < 60000) return;
        sessionStorage.setItem(RETRY_KEY, String(Date.now()));
      } catch (e) {}
      location.reload();
    }
    function showStuck() {
      if (window.__cmBootOk || document.getElementById('cm-boot-stuck')) return;
      var box = document.createElement('div');
      box.id = 'cm-boot-stuck';
      box.setAttribute('dir', 'rtl');
      box.style.cssText = 'position:fixed;left:0;right:0;bottom:24px;margin:0 auto;max-width:330px;background:#fff;border:1px solid #d4af37;border-radius:14px;padding:16px;text-align:center;font-family:Tajawal,Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.12);z-index:2147483647';
      var title = document.createElement('div');
      title.textContent = 'السيرفر بيصحى دلوقتي';
      title.style.cssText = 'font-weight:700;color:#14255a;margin-bottom:6px;font-size:15px';
      var sub = document.createElement('div');
      sub.textContent = 'استنى شوية وجرب تاني';
      sub.style.cssText = 'font-size:13px;color:#6b7280;margin-bottom:12px';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'إعادة المحاولة';
      btn.style.cssText = 'background:#14255a;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-family:inherit;font-size:14px;cursor:pointer';
      btn.onclick = function () { location.reload(); };
      box.appendChild(title);
      box.appendChild(sub);
      box.appendChild(btn);
      document.body.appendChild(box);
    }
    setTimeout(showStuck, 12000);
    window.addEventListener('error', function (event) {
      var message = (event && (event.message || (event.error && event.error.message))) || '';
      var target = event && event.target;
      if (/ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(message)) {
        reloadOnce();
      } else if (target && target.tagName === 'SCRIPT') {
        reloadOnce();
      }
    }, true);
  })();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: bootGuardScript }} />
      </head>
      <body className="bg-gray-50 dark:bg-gray-900 min-h-screen transition-colors duration-300">
        <ThemeProvider>
          <ErrorBoundary>
            <AuthProvider>
              <NotificationProvider>
                {children}
                <Toaster 
                  position="top-center"
                  reverseOrder={false}
                  gutter={8}
                  containerClassName=""
                  containerStyle={{}}
                  toastOptions={{
                    className: '',
                    duration: 4000,
                    style: {
                      background: '#14255a',
                      color: '#fff',
                      fontFamily: 'Tajawal',
                      borderRadius: '14px',
                      border: '1px solid #d4af37',
                      direction: 'rtl',
                    },
                    success: {
                      duration: 3000,
                      style: {
                        background: '#15803d',
                      },
                    },
                    error: {
                      duration: 5000,
                      style: {
                        background: '#dc2626',
                      },
                    },
                  }}
                />
              </NotificationProvider>
            </AuthProvider>
          </ErrorBoundary>
        </ThemeProvider>
      </body>
    </html>
  )
}
