import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  KeyRound,
  Smartphone,
  Lock,
  Phone,
  AlertCircle,
  QrCode,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useAuth } from '../context/AuthContext';
import { api, extractErrorMessage, toAsciiDigits } from '../lib/api';
import { BrandLogo } from '../components/BrandLogo';
import type { TwoFASetupResponse } from '../types/auth';

type LoginMode = 'hr_otp' | 'employee_pin';

export function LoginPage() {
  const { login, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<LoginMode>('hr_otp');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // حالة إعداد المصادقة الثنائية لأول مرة (Enroll Flow)
  const [show2FASetup, setShow2FASetup] = useState(false);
  const [enrollToken, setEnrollToken] = useState<string | null>(null);
  const [setupData, setSetupData] = useState<TwoFASetupResponse | null>(null);
  const [verifyOtp, setVerifyOtp] = useState('');

  const beginEnrollmentWithToken = async (token: string) => {
    const setupRes = await api.post<TwoFASetupResponse>(
      '/auth/2fa/setup',
      {},
      { headers: { Authorization: `Bearer ${token}` } }
    );
    setEnrollToken(token);
    setSetupData(setupRes.data);
    setShow2FASetup(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const cleanPhone = toAsciiDigits(phoneNumber).trim();
      const cleanCode = toAsciiDigits(code).trim();

      const res = await login({
        phone_number: cleanPhone,
        password,
        pin: mode === 'employee_pin' ? cleanCode : undefined,
        otp: mode === 'hr_otp' && cleanCode ? cleanCode : undefined,
      });

      if (res.requires_2fa_enrollment) {
        await beginEnrollmentWithToken(res.access_token);
        return;
      }

      navigate('/');
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStart2FASetup = async () => {
    setErrorMsg(null);
    if (!phoneNumber.trim() || !password) {
      setErrorMsg('يرجى إدخال رقم الهاتف وكلمة المرور أولاً لبدء إعداد المصادقة الثنائية');
      return;
    }
    setSubmitting(true);
    try {
      const res = await login({
        phone_number: toAsciiDigits(phoneNumber).trim(),
        password,
      });

      if (res.requires_2fa_enrollment) {
        await beginEnrollmentWithToken(res.access_token);
      } else {
        navigate('/');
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
      setErrorMsg('انتهت جلسة الإعداد المؤقتة، يرجى المحاولة مجدداً');
      setShow2FASetup(false);
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const cleanOtp = toAsciiDigits(verifyOtp).trim();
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
        navigate('/');
      }
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSubmitting(false);
    }
  };

  const qrImageSrc = setupData?.qr_svg_data_uri || null;

  const otpAuthUri =
    setupData?.otpauth_uri ||
    (setupData?.secret
      ? `otpauth://totp/MOAD-HRMS:${encodeURIComponent(toAsciiDigits(phoneNumber).trim())}?secret=${setupData.secret}&issuer=MOAD-HRMS`
      : null);

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-4 bg-gradient-to-b from-[#061F18] via-[#0B2E25] to-[#114235] relative overflow-hidden">
      <div className="fixed top-0 inset-x-0 h-2 bg-gradient-to-r from-[#9E824C] via-[#BBA168] to-[#9E824C]" />

      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border-2 border-[#BBA168] overflow-hidden">
        <div className="bg-[#FAF7F0] px-6 py-6 border-b border-[#BBA168]/40 flex flex-col items-center text-center">
          <BrandLogo variant="light" size="lg" />
          <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B2E25] text-[#CEB682] text-xs font-bold border border-[#BBA168]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>بوابة الدخول الموحد لنظام الموارد البشرية المركزي</span>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {!show2FASetup && (
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#F4EFE2] rounded-xl border border-[#BBA168]/40">
              <button
                type="button"
                onClick={() => {
                  setMode('hr_otp');
                  setCode('');
                  setErrorMsg(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  mode === 'hr_otp'
                    ? 'bg-[#0B2E25] text-[#CEB682] shadow-xs'
                    : 'text-[#0B2E25]/70 hover:text-[#0B2E25]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>إدارة / HR (Google Auth)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('employee_pin');
                  setCode('');
                  setErrorMsg(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  mode === 'employee_pin'
                    ? 'bg-[#0B2E25] text-[#CEB682] shadow-xs'
                    : 'text-[#0B2E25]/70 hover:text-[#0B2E25]'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>بوابة الموظف (PIN)</span>
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!show2FASetup ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                  رقم الهاتف المعتمد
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
                  {mode === 'hr_otp'
                    ? 'رمز Google Authenticator (اتركه فارغاً عند التفعيل لأول مرة)'
                    : 'الرمز السري الشخصي للموظف (PIN - 6 أرقام)'}
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#9E824C] absolute right-3.5 top-3" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required={mode === 'employee_pin'}
                    dir="ltr"
                    placeholder="000000"
                    value={code}
                    onChange={(e) => setCode(toAsciiDigits(e.target.value).replace(/\D/g, ''))}
                    className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/40 outline-none text-base font-bold tracking-[0.35em] text-center"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] font-bold text-sm border border-[#BBA168] shadow-md transition-all disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'جاري التحقق والدخول...' : 'تسجيل الدخول إلى النظام'}
              </button>

              {mode === 'hr_otp' && (
                <div className="pt-2 text-center border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleStart2FASetup}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#9E824C] hover:text-[#0B2E25] transition-colors cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>إعداد تطبيق Google Authenticator لأول مرة</span>
                  </button>
                </div>
              )}
            </form>
          ) : (
            <form onSubmit={handleConfirm2FA} className="space-y-4">
              <div className="p-4 rounded-xl bg-[#FAF7F0] border border-[#BBA168] text-center space-y-3">
                <p className="text-xs font-bold text-[#0B2E25]">
                  أضف الحساب إلى تطبيق Google Authenticator عبر مسح رمز QR أو إدخال المفتاح السري يدوياً:
                </p>

                {qrImageSrc ? (
                  <img
                    src={qrImageSrc}
                    alt="2FA QR Code"
                    className="w-44 h-44 mx-auto rounded-lg border border-[#BBA168] bg-white p-1"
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
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-slate-500">
                      المفتاح السري (انقر للنسخ):
                    </span>
                    <div
                      className="p-2.5 bg-white rounded-lg border border-slate-200 font-mono text-xs font-bold tracking-wider text-[#0B2E25] select-all break-all"
                      dir="ltr"
                    >
                      {setupData.secret}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B2E25] mb-1.5">
                  أدخل الرمز المكون من 6 أرقام من التطبيق لتأكيد التفعيل
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  dir="ltr"
                  placeholder="000000"
                  value={verifyOtp}
                  onChange={(e) => setVerifyOtp(toAsciiDigits(e.target.value).replace(/\D/g, ''))}
                  className="w-full py-2.5 px-4 rounded-xl border border-slate-300 focus:border-[#0B2E25] text-center font-bold tracking-[0.35em]"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 rounded-xl bg-[#0B2E25] text-[#CEB682] font-bold text-xs border border-[#BBA168] cursor-pointer"
                >
                  {submitting ? 'جاري التفعيل...' : 'تأكيد وتفعيل 2FA والدخول'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShow2FASetup(false);
                    setEnrollToken(null);
                    setSetupData(null);
                    setVerifyOtp('');
                  }}
                  className="py-2.5 px-4 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  رجوع
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      <p className="mt-6 text-xs text-[#CEB682]/80 font-medium">
        الجمهورية العربية السورية — وزارة التنمية الإدارية © {new Date().getFullYear()}
      </p>
    </div>
  );
}