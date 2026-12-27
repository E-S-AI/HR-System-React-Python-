import { useEffect, useState } from 'react';

const CANDIDATE_SRCS = [
  '/brand/splash-screen.jpg',
  '/brand/splash-screen.jpeg',
  '/brand/splash-screen.png',
];

export function SplashScreen() {
  const [visible, setVisible] = useState(true);
  const [fading, setFading] = useState(false);
  const [srcIndex, setSrcIndex] = useState(0);

  const dismiss = () => {
    setFading(true);
    setTimeout(() => {
      setVisible(false);
    }, 450);
  };

  useEffect(() => {
    if (!visible) return;

    const fadeTimer = setTimeout(() => setFading(true), 3000);
    const hideTimer = setTimeout(() => {
      setVisible(false);
    }, 3500);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      onClick={dismiss}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-end bg-[#061F18] overflow-hidden cursor-pointer select-none transition-opacity duration-500 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <style>{`
        @keyframes splashZoom {
          0% { opacity: 0; transform: scale(1.08); }
          20% { opacity: 1; }
          100% { opacity: 1; transform: scale(1); }
        }
        @keyframes goldSweep {
          0% { transform: translateX(120%) skewX(-20deg); opacity: 0; }
          40% { opacity: 0.25; }
          100% { transform: translateX(-140%) skewX(-20deg); opacity: 0; }
        }
        @keyframes splashProgress {
          0% { width: 0%; }
          100% { width: 100%; }
        }
      `}</style>

      {srcIndex < CANDIDATE_SRCS.length && (
        <img
          src={CANDIDATE_SRCS[srcIndex]}
          onError={() => setSrcIndex((i) => i + 1)}
          alt="وزارة التنمية الإدارية — نظام الموارد البشرية المركزي"
          className="absolute inset-0 w-full h-full object-cover object-center"
          style={{ animation: 'splashZoom 3.2s cubic-bezier(0.22, 1, 0.36, 1) forwards' }}
          draggable={false}
        />
      )}

      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_45%,rgba(4,20,16,0.65)_100%)] pointer-events-none" />

      <div
        className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-[#CEB682]/35 to-transparent pointer-events-none"
        style={{ animation: 'goldSweep 2.2s ease-in-out 0.4s forwards' }}
      />

      <div className="relative z-10 w-full max-w-xs px-6 pb-10 flex flex-col items-center gap-2.5">
        <div className="w-full h-1.5 rounded-full bg-black/35 overflow-hidden border border-[#BBA168]/45 backdrop-blur-xs">
          <div
            className="h-full rounded-full bg-gradient-to-l from-[#E6D3A3] via-[#BBA168] to-[#9E824C]"
            style={{ animation: 'splashProgress 3s ease-in-out forwards' }}
          />
        </div>
        <span className="text-[11px] font-bold text-[#CEB682]/85 tracking-wide">
          جاري تهيئة البوابة الإلكترونية...
        </span>
      </div>
    </div>
  );
}