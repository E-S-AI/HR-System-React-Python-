const SOCIAL_LINKS = [
  {
    name: 'Telegram',
    label: 'تلغرام وزارة التنمية الإدارية',
    href: 'https://t.me/SyMOAD',
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
        <path d="M21.944 4.667a1.5 1.5 0 0 0-1.63-.217L2.95 11.79a1.48 1.48 0 0 0 .095 2.752l4.38 1.46 1.728 5.29a1.2 1.2 0 0 0 1.99.486l2.49-2.46 4.49 3.31a1.5 1.5 0 0 0 2.357-.883l2.99-15.46a1.5 1.5 0 0 0-.526-1.618ZM9.65 15.17l-.45 3.63-1.08-3.31 9.57-6.95-8.04 6.63Z" />
      </svg>
    ),
  },
  {
    name: 'Facebook',
    label: 'فيسبوك وزارة التنمية الإدارية',
    href: 'https://www.facebook.com/share/1AMGk8PfXJ/?mibextid=wwXIfr',
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
        <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.7V4.9c-.3 0-1.3-.1-2.5-.1-2.4 0-4.1 1.5-4.1 4.2V11H7.5v3h2.7v8h3.3Z" />
      </svg>
    ),
  },
  {
    name: 'Instagram',
    label: 'إنستغرام وزارة التنمية الإدارية',
    href: 'https://www.instagram.com/syrmoad?dmpr=MTJ2YXhoMW56ZnR6aw==',
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
        <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 2A3.75 3.75 0 0 0 4 7.75v8.5A3.75 3.75 0 0 0 7.75 20h8.5A3.75 3.75 0 0 0 20 16.25v-8.5A3.75 3.75 0 0 0 16.25 4h-8.5Zm9.5 1.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />
      </svg>
    ),
  },
  {
    name: 'LinkedIn',
    label: 'لينكدإن وزارة التنمية الإدارية',
    href: 'https://www.linkedin.com/company/moad-syria/',
    icon: (
      <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
        <path d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3A1.97 1.97 0 1 0 5.28 6.94 1.97 1.97 0 0 0 5.25 3ZM20.44 13.02c0-3.27-1.74-4.79-4.07-4.79-1.88 0-2.72 1.03-3.19 1.76V8.5H9.8c.04.95 0 11 0 11h3.38v-6.14c0-.33.02-.66.12-.89.26-.66.86-1.34 1.86-1.34 1.31 0 1.84 1 1.84 2.47v5.9h3.44v-6.48Z" />
      </svg>
    ),
  },
];

export function SocialLinksBar({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {SOCIAL_LINKS.map((item) => (
        <a
          key={item.name}
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          title={item.label}
          aria-label={item.label}
          className={`${
            compact ? 'w-8 h-8' : 'w-9 h-9'
          } rounded-full bg-[#114235] hover:bg-[#BBA168] text-[#CEB682] hover:text-[#061F18] border border-[#BBA168]/60 flex items-center justify-center transition-all shadow-xs`}
        >
          {item.icon}
        </a>
      ))}
    </div>
  );
}

export function MinistryWatermark() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 flex items-center justify-center pointer-events-none select-none z-0 overflow-hidden"
    >
      <img
        src="/brand/logo.png"
        alt=""
        className="w-[440px] max-w-[75vw] opacity-[0.035]"
      />
    </div>
  );
}

export function MinistryFooter() {
  return (
    <footer className="relative z-10 mt-auto bg-[#0B2E25] border-t-2 border-[#BBA168] text-[#CEB682] overflow-hidden">
      {/* شريط الزخرفة الهندسية الرسمي */}
      <div
        className="h-10 w-full opacity-45 pointer-events-none"
        style={{
          backgroundImage: "url('/brand/footer-pattern.png')",
          backgroundRepeat: 'repeat-x',
          backgroundSize: 'auto 100%',
          backgroundPosition: 'center',
        }}
      />

      {/* سطر الحقوق وأيقونات التواصل الرسمي */}
      <div className="px-5 py-3 bg-[#061F18]/85 border-t border-[#BBA168]/25 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] font-semibold">
        <span>الجمهورية العربية السورية — وزارة التنمية الإدارية</span>

        <SocialLinksBar compact />

        <span className="text-[#CEB682]/75">
          نظام الموارد البشرية المركزي © {new Date().getFullYear()}
        </span>
      </div>
    </footer>
  );
}