import { useState } from 'react';

interface BrandLogoProps {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
}

export function BrandLogo({ variant = 'light', size = 'md' }: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);

  const heightClass =
    size === 'sm' ? 'h-10' : size === 'lg' ? 'h-20' : 'h-14';

  const textColor = variant === 'dark' ? 'text-white' : 'text-[#0B2E25]';
  const subTextColor = variant === 'dark' ? 'text-[#CEB682]' : 'text-[#9E824C]';

  return (
    <div className="flex items-center gap-3 select-none">
      {!imgError ? (
        <img
          src="/moad-logo.png"
          alt="وزارة التنمية الإدارية"
          onError={() => setImgError(true)}
          className={`${heightClass} w-auto object-contain`}
        />
      ) : (
        <div className="flex items-center gap-3 border-r-2 border-[#BBA168] pr-3">
          {/* شعار النسر الذهبي والنجوم الثلاث كبديل فيكتوري مطابق للهوية */}
          <div className="flex flex-col items-center justify-center rounded-lg bg-[#0B2E25] p-2 shadow-sm border border-[#BBA168]/40">
            <div className="flex gap-0.5 text-[8px] text-[#BBA168] leading-none mb-0.5">
              <span>★</span>
              <span>★</span>
              <span>★</span>
            </div>
            <svg
              viewBox="0 0 24 24"
              className="w-6 h-6 fill-[#BBA168]"
              aria-hidden="true"
            >
              <path d="M12 2L9.5 6.5L4 5L6 11L2 14L7.5 15.5L6 21L12 18L18 21L16.5 15.5L22 14L18 11L20 5L14.5 6.5L12 2Z" />
            </svg>
          </div>
          <div className="flex flex-col">
            <span className={`font-bold tracking-wide ${size === 'lg' ? 'text-xl' : 'text-base'} ${textColor}`}>
              وزارة التنمية الإدارية
            </span>
            <span className={`text-[10px] font-semibold tracking-wider uppercase ${subTextColor}`}>
              Ministry of Administrative Development
            </span>
          </div>
        </div>
      )}
    </div>
  );
}