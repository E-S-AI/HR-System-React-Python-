import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Smartphone,
  KeyRound,
  Lock,
  Phone,
  AlertCircle,
  QrCode,
  Copy,
  Check,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useAuth } from '../context/AuthContext';
import { api, extractErrorMessage, toAsciiDigits } from '../lib/api';
import { AuthShell } from '../components/AuthShell';
import type { TwoFASetupResponse } from '../types/auth';

type ViewMode = 'login' | 'setup_step1' | 'setup_step2' | 'setup_step3';

export function AdminLoginPage() {
  const { login, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [view, setView] = useState<ViewMode>('login');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [setupPin, setSetupPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // بيانات معالج إعداد Google Authenticator
  const [enrollToken, setEnrollToken] = useState<string | null>(null);
  const [setupData, setSetupData] = useState<TwoFASetupResponse | null>(null);
  const [verifyOtp, setVerifyOtp] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);

  const beginEnrollmentWithToken = async (token: string) => {
    const setupRes = await api.post<TwoFASetupResponse>(
      '/auth/2fa/setup',
      {},
      { headers: { Authorization: `Bearer ${token}` } }
    );
    setEnrollToken(token);
    setSetupData(setupRes.data);
    setView('setup_step2');
  };

  const resetToLogin = () => {
    setView('login');
    setSetupPin('');
    setEnrollToken(null);
    setSetupData(null);
    setVerifyOtp('');
    setErrorMsg(null);
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanOtp = toAsciiDigits(otp).replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setErrorMsg(
        'أدخل رمز Google Authenticator المكوّن من 6 أرقام، أو استخدم زر «إعداد تطبيق Google Authenticator لأول مرة» بالأسفل.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const cleanPhone = toAsciiDigits(phoneNumber).trim();

      const res = await login({
        phone_number: cleanPhone,
        password,
        otp: cleanOtp,
        portal: 'staff',
      });

      if (res.requires_2fa_enrollment) {
        await beginEnrollmentWithToken(res.access_token);
        return;
      }

      navigate('/', { replace: true });
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenSetupWizard = () => {
    setErrorMsg(null);
    setSetupPin('');
    setView('setup_step1');
  };

  const handleSetupStep1Submit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanPin = toAsciiDigits(setupPin).replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      setErrorMsg('يرجى إدخال الرمز المؤقت (PIN) المكوّن من 6 أرقام');
      return;
    }

    setSubmitting(true);
    try {
      const res = await login({
        phone_number: toAsciiDigits(phoneNumber).trim(),
        password,
        pin: cleanPin,
        portal: 'staff',
      });

      if (res.requires_2fa_enrollment) {
        await beginEnrollmentWithToken(res.access_token);
      } else {
        setErrorMsg(
          'تطبيق Google Authenticator مفعّل مسبقاً على هذا الحساب. يمكنك تسجيل الدخول مباشرة بالرمز.'
        );
        setView('login');
      }
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirm2FA = async (e: FormEvent) => {
    e.preventDefault();
    if (!enrollToken || !setupData?.setup_token) {
      setErrorMsg('انتهت جلسة الإعداد المؤقتة، يرجى البدء من جديد');
      setView('setup_step1');
      return;
    }

    const cleanOtp = toAsciiDigits(verifyOtp).replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setErrorMsg('يرجى إدخال الرمز المكوّن من 6 أرقام من تطبيق Google Authenticator');
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await api.post<{ access_token: string }>(
        '/auth/2fa/confirm',
        {
          setup_token: setupData.setup_token,
          code: cleanOtp,
        },
        { headers: { Authorization: `Bearer ${enrollToken}` } }
      );
      if (res.data?.access_token) {
        localStorage.setItem('hrms_token', res.data.access_token);
        await refreshUser();
        navigate('/', { replace: true });
      }
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopySecret = async () => {
    if (!setupData?.secret) return;
    try {
      await navigator.clipboard.writeText(setupData.secret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      // تجاهل في حال عدم دعم الحافظة
    }
  };

  const qrImageSrc = setupData?.qr_svg_data_uri || null;
  const otpAuthUri =
    setupData?.otpauth_uri ||
    (setupData?.secret
      ? `otpauth://totp/MOAD-HRMS:${encodeURIComponent(toAsciiDigits(phoneNumber).trim())}?secret=${setupData.secret}&issuer=MOAD-HRMS`
      : null);

  const currentStep =
    view === 'setup_step1' ? 1 : view === 'setup_step2' ? 2 : view === 'setup_step3' ? 3 : 0;

  return (
    <AuthShell
      variant="staff"
      badgeText="بوابة الإدارة والمدراء والموارد البشرية المركزية والفرعية"
      badgeIcon={<ShieldCheck className="w-3.5 h-3.5" />}
      subtitle={
        view === 'login'
          ? 'دخول مؤمّن بالمصادقة الثنائية (Google Authenticator)'
          : 'معالج تفعيل تطبيق Google Authenticator لأول مرة'
      }
    >
      <div className="space-y-4">
        {/* شريط خطوات معالج التفعيل */}
        {currentStep > 0 && (
          <div className="grid grid-cols-3 gap-1.5 bg-[#FAF7F0] p-2 rounded-xl border border-[#BBA168]/40 text-center">
            {[
              { n: 1, label: 'تأكيد الحساب' },
              { n: 2, label: 'مسح رمز QR' },
              { n: 3, label: 'تفعيل الدخول' },
            ].map((s) => {
              const done = currentStep > s.n;
              const active = currentStep === s.n;
              return (
                <div
                  key={s.n}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 transition-all ${
                    active
                      ? 'bg-[#0B2E25] text-[#CEB682] shadow-xs'
                      : done
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'text-slate-400'
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-current text-[10px] inline-flex items-center justify-center shrink-0">
                      {s.n}
                    </span>
                  )}
                  <span className="truncate">{s.label}</span>
                </div>
              );
            })}
          </div>
        )}

        {errorMsg && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* ===== شاشة الدخول العادية للإدارة و HR ===== */}
        {view === 'login' && (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                رقم الهاتف الإداري المعتمد
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#9E824C] absolute right-3.5 top-3" />
                <input
                  type="text"
                  required
                  dir="ltr"
                  placeholder="09XXXXXXXX"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(toAsciiDigits(e.target.value))}
                  className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/40 outline-none text-sm font-semibold text-right"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                كلمة المرور
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#9E824C] absolute right-3.5 top-3" />
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/40 outline-none text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                رمز تطبيق Google Authenticator (6 أرقام)
              </label>
              <div className="relative">
                <Smartphone className="w-4 h-4 text-[#9E824C] absolute right-3.5 top-3" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  dir="ltr"
                  placeholder="000000"
                  value={otp}
                  onChange={(e) => setOtp(toAsciiDigits(e.target.value).replace(/\D/g, ''))}
                  className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/40 outline-none text-base font-bold tracking-[0.35em] text-center"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] font-bold text-sm border border-[#BBA168] shadow-md transition-all disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'جاري التحقق والدخول...' : 'تسجيل الدخول إلى لوحة الإدارة'}
            </button>

            <div className="pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleOpenSetupWizard}
                className="w-full py-2.5 px-3 rounded-xl bg-[#FAF7F0] hover:bg-[#F1EBD9] border border-[#BBA168]/60 text-xs font-bold text-[#0B2E25] flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <QrCode className="w-4 h-4 text-[#9E824C]" />
                <span>إعداد تطبيق Google Authenticator لأول مرة</span>
              </button>
            </div>
          </form>
        )}

        {/* ===== الخطوة 1: الهاتف + كلمة المرور + الرمز المؤقت (PIN) ===== */}
        {view === 'setup_step1' && (
          <form onSubmit={handleSetupStep1Submit} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/50 text-xs text-[#0B2E25] leading-relaxed">
              أدخل <strong>رقم الهاتف وكلمة المرور والرمز المؤقت (PIN)</strong> المُسلّم من مسؤول النظام لتوليد رمز الـ QR الخاص بتطبيق{' '}
              <strong>Google Authenticator</strong>.
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                رقم الهاتف الإداري
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#9E824C] absolute right-3.5 top-3" />
                <input
                  type="text"
                  required
                  dir="ltr"
                  placeholder="09XXXXXXXX"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(toAsciiDigits(e.target.value))}
                  className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/40 outline-none text-sm font-semibold text-right"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                كلمة المرور
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#9E824C] absolute right-3.5 top-3" />
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/40 outline-none text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                الرمز المؤقت (PIN - 6 أرقام من مسؤول النظام)
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#9E824C] absolute right-3.5 top-3" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  dir="ltr"
                  placeholder="000000"
                  value={setupPin}
                  onChange={(e) =>
                    setSetupPin(toAsciiDigits(e.target.value).replace(/\D/g, ''))
                  }
                  className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/40 outline-none text-base font-bold tracking-[0.35em] text-center"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] font-bold text-xs border border-[#BBA168] flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <span>{submitting ? 'جاري التحقق...' : 'التالي: عرض رمز QR'}</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={resetToLogin}
                className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                رجوع
              </button>
            </div>
          </form>
        )}

        {/* ===== الخطوة 2: مسح رمز QR أو نسخ المفتاح السري ===== */}
        {view === 'setup_step2' && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#FAF7F0] border border-[#BBA168] text-center space-y-3">
              <ol className="text-right text-xs text-[#0B2E25] space-y-1 list-decimal list-inside font-semibold">
                <li>افتح تطبيق Google Authenticator على هاتفك.</li>
                <li>اضغط على زر (+) واختر «مسح رمز استجابة سريعة (QR)».</li>
                <li>امسح الرمز الظاهر أدناه أو انسخ المفتاح السري يدوياً.</li>
              </ol>

              {qrImageSrc ? (
                <img
                  src={qrImageSrc}
                  alt="2FA QR Code"
                  className="w-44 h-44 mx-auto rounded-xl border-2 border-[#BBA168] bg-white p-1.5 shadow-xs"
                />
              ) : otpAuthUri ? (
                <div className="inline-flex p-3 rounded-xl bg-white border-2 border-[#BBA168] shadow-xs mx-auto">
                  <QRCodeSVG
                    value={otpAuthUri}
                    size={176}
                    bgColor="#FFFFFF"
                    fgColor="#0B2E25"
                    level="M"
                  />
                </div>
              ) : null}

              {setupData?.secret && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] font-bold text-slate-500 block">
                    المفتاح السري للإدخال اليدوي:
                  </span>
                  <div className="flex items-center gap-1.5">
                    <div
                      className="flex-1 p-2 bg-white rounded-lg border border-slate-200 font-mono text-xs font-bold tracking-wider text-[#0B2E25] select-all break-all"
                      dir="ltr"
                    >
                      {setupData.secret}
                    </div>
                    <button
                      type="button"
                      onClick={handleCopySecret}
                      className="px-2.5 py-2 rounded-lg bg-[#0B2E25] text-[#CEB682] hover:bg-[#114235] text-xs font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      title="نسخ المفتاح"
                    >
                      {copiedSecret ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>تم</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>نسخ</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setView('setup_step3');
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] font-bold text-xs border border-[#BBA168] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>مسحت الرمز — الانتقال للتأكيد</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={resetToLogin}
                className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        {/* ===== الخطوة 3: إدخال الرمز المؤقت وتفعيل الدخول ===== */}
        {view === 'setup_step3' && (
          <form onSubmit={handleConfirm2FA} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#BBA168]/50 text-xs text-[#0B2E25] leading-relaxed">
              أدخل الرمز المتغيّر المكوّن من <strong>6 أرقام</strong> الظاهر الآن داخل تطبيق{' '}
              <strong>Google Authenticator</strong> لإتمام التفعيل والدخول مباشرة.
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                رمز التحقق (6 أرقام)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                autoFocus
                dir="ltr"
                placeholder="000000"
                value={verifyOtp}
                onChange={(e) => setVerifyOtp(toAsciiDigits(e.target.value).replace(/\D/g, ''))}
                className="w-full py-3 px-4 rounded-xl border-2 border-[#BBA168] focus:border-[#0B2E25] outline-none text-center text-lg font-extrabold tracking-[0.4em] text-[#0B2E25]"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] font-bold text-xs border border-[#BBA168] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'جاري التفعيل...' : 'تأكيد التفعيل والدخول'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setView('setup_step2');
                }}
                className="py-2.5 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>الرمز QR</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </AuthShell>
  );
}