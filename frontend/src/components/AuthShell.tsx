import type { ReactNode } from 'react';
import { BrandLogo } from './BrandLogo';

interface AuthShellProps {
  badgeText: string;
  badgeIcon: ReactNode;
  subtitle?: string;
  variant?: 'employee' | 'staff';
  children: ReactNode;
}

export function AuthShell({
  badgeText,
  badgeIcon,
  subtitle,
  variant = 'employee',
  children,
}: AuthShellProps) {
  const isStaff = variant === 'staff';

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-4 pb-24 bg-[#061F18] relative overflow-hidden">
      <style>{`
        @keyframes cardReveal {
          0% { opacity: 0; transform: translateY(20px) scale(0.97); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes orbDrift {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(20px, -16px) scale(1.06); }
        }
      `}</style>

      {/* شريط ذهبي علوي */}
      <div className="fixed top-0 inset-x-0 h-1.5 bg-gradient-to-r from-[#8E723D] via-[#E2CE9B] to-[#8E723D] z-20" />

      {/* تدرج الخلفية الزمردي */}
      <div
        className={`absolute inset-0 pointer-events-none ${
          isStaff
            ? 'bg-[radial-gradient(ellipse_at_top,#124738_0%,#08251D_55%,#041410_100%)]'
            : 'bg-[radial-gradient(ellipse_at_top,#165544_0%,#0B2E25_55%,#051913_100%)]'
        }`}
      />

      {/* علامة مائية كبيرة وناعمة للشعار في الخلفية */}
      <img
        src="/brand/logo.png"
        alt=""
        aria-hidden="true"
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] max-w-[90vw] opacity-[0.035] pointer-events-none select-none"
      />

      {/* هالات ضوء محيطية ناعمة */}
      <div
        className="absolute -top-28 -right-24 w-[420px] h-[420px] rounded-full bg-[#BBA168]/15 blur-3xl pointer-events-none"
        style={{ animation: 'orbDrift 10s ease-in-out infinite' }}
      />
      <div
        className="absolute -bottom-24 -left-24 w-[400px] h-[400px] rounded-full bg-emerald-400/10 blur-3xl pointer-events-none"
        style={{ animation: 'orbDrift 12s ease-in-out infinite reverse' }}
      />

      {/* بطاقة الدخول */}
      <div
        className="relative z-10 w-full max-w-md bg-white/95 backdrop-blur-md rounded-2xl shadow-[0_28px_75px_rgba(0,0,0,0.52)] border-2 border-[#BBA168] overflow-hidden"
        style={{ animation: 'cardReveal 0.5s ease-out forwards' }}
      >
        <div
          className={`px-6 py-6 border-b border-[#BBA168]/45 flex flex-col items-center text-center ${
            isStaff
              ? 'bg-gradient-to-b from-[#FAF7F0] to-[#F3EDE0]'
              : 'bg-[#FAF7F0]'
          }`}
        >
          <BrandLogo variant="light" size="lg" />

          <div
            className={`mt-3.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold border shadow-xs ${
              isStaff
                ? 'bg-[#061F18] text-[#E5D3A3] border-[#BBA168]'
                : 'bg-[#0B2E25] text-[#CEB682] border-[#BBA168]/80'
            }`}
          >
            {badgeIcon}
            <span>{badgeText}</span>
          </div>

          {subtitle && (
            <p className="mt-2 text-[11px] font-semibold text-slate-500">
              {subtitle}
            </p>
          )}
        </div>

        <div className="p-6">{children}</div>
      </div>

      {/* حقوق الوزارة */}
      <p className="relative z-10 mt-5 text-xs text-[#CEB682]/85 font-semibold text-center">
        الجمهورية العربية السورية — وزارة التنمية الإدارية © {new Date().getFullYear()}
      </p>

      {/* شريط الزخرفة الهندسية الرسمي في أسفل الشاشة */}
      <div
        className="fixed bottom-0 inset-x-0 h-16 opacity-35 pointer-events-none z-0"
        style={{
          backgroundImage: "url('/brand/footer-pattern.png')",
          backgroundRepeat: 'repeat-x',
          backgroundSize: 'auto 100%',
          backgroundPosition: 'bottom center',
        }}
      />
    </div>
  );
}