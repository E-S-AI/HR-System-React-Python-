import { useEffect, useState } from 'react';

export function SplashScreen() {
  const [visible, setVisible] = useState(true);
  const [fading, setFading] = useState(false);

  const dismiss = () => {
    setFading(true);
    setTimeout(() => {
      setVisible(false);
    }, 450);
  };

  useEffect(() => {
    if (!visible) return;

    const fadeTimer = setTimeout(() => setFading(true), 2400);
    const hideTimer = setTimeout(() => {
      setVisible(false);
    }, 2900);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      onClick={dismiss}
      className={`fixed inset-0 h-[100dvh] w-full z-[100] flex flex-col items-center justify-end bg-[#071B19] overflow-hidden cursor-pointer select-none transition-opacity duration-500 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <style>{`
        @keyframes splashZoom {
          0% { opacity: 0; transform: scale(1.03); }
          20% { opacity: 1; }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes goldSweep {
          0% { transform: translateX(120%) skewX(-20deg); opacity: 0; }
          40% { opacity: 0.22; }
          100% { transform: translateX(-140%) skewX(-20deg); opacity: 0; }
        }
        @keyframes splashProgress {
          0% { width: 0%; }
          100% { width: 100%; }
        }
      `}</style>

      <picture className="absolute inset-0 w-full h-full">
        {/* للموبايل بالوضع الطولي: صورة 9:16 بدقة عالية 1242x2208 */}
        <source
          media="(orientation: portrait)"
          srcSet="/brand/splash-screen-mobile.webp"
          type="image/webp"
        />
        <source
          media="(orientation: portrait)"
          srcSet="/brand/splash-screen-mobile.png"
          type="image/png"
        />
        {/* للكمبيوتر والوضع الأفقي: صورة 16:9 الأصلية عالية الدقة */}
        <img
          src="/brand/splash-screen.png"
          alt="وزارة التنمية الإدارية — نظام الموارد البشرية المركزي"
          className="w-full h-full object-cover object-center"
          style={{ animation: 'splashZoom 2.6s cubic-bezier(0.22, 1, 0.36, 1) forwards' }}
          draggable={false}
        />
      </picture>

      <div
        className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-[#CEB682]/30 to-transparent pointer-events-none"
        style={{ animation: 'goldSweep 2s ease-in-out 0.3s forwards' }}
      />

      <div
        className="relative z-10 w-full max-w-xs px-6 flex flex-col items-center gap-2.5"
        style={{ paddingBottom: 'max(2.25rem, env(safe-area-inset-bottom))' }}
      >
        <div className="w-full h-1.5 rounded-full bg-black/40 overflow-hidden border border-[#BBA168]/50 backdrop-blur-xs">
          <div
            className="h-full rounded-full bg-gradient-to-l from-[#E6D3A3] via-[#BBA168] to-[#9E824C]"
            style={{ animation: 'splashProgress 2.4s ease-in-out forwards' }}
          />
        </div>
        <span className="text-[11px] font-bold text-[#CEB682] tracking-wide">
          جاري تهيئة البوابة الإلكترونية...
        </span>
      </div>
    </div>
  );
}