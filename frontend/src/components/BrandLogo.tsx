interface BrandLogoProps {
  variant?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'h-16',   // للشريط العلوي
  md: 'h-24',   // للقائمة الجانبية
  lg: 'h-32',   // لشاشات تسجيل الدخول
};

export function BrandLogo({ variant = 'light', size = 'md' }: BrandLogoProps) {
  if (variant === 'dark') {
    return (
      <div className="inline-flex items-center justify-center rounded-2xl bg-[#FAF7F0] px-4 py-2 border-2 border-[#BBA168]/80 shadow-sm select-none overflow-hidden">
        <img
          src="/brand/logo.png"
          alt="وزارة التنمية الإدارية"
          className={`${SIZE_CLASSES[size]} w-auto object-contain scale-110`}
          draggable={false}
        />
      </div>
    );
  }

  return (
    <div className="inline-flex items-center justify-center overflow-hidden select-none">
      <img
        src="/brand/logo.png"
        alt="وزارة التنمية الإدارية"
        className={`${SIZE_CLASSES[size]} w-auto object-contain scale-110`}
        draggable={false}
      />
    </div>
  );
}