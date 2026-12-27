import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, Lock, Phone, AlertCircle, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage, toAsciiDigits } from '../lib/api';
import { AuthShell } from '../components/AuthShell';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanPin = toAsciiDigits(pin).replace(/\D/g, '');
    if (cleanPin.length !== 6) {
      setErrorMsg('يرجى إدخال الرمز السري الشخصي المكوّن من 6 أرقام');
      return;
    }

    setSubmitting(true);
    try {
      await login({
        phone_number: toAsciiDigits(phoneNumber).trim(),
        password,
        pin: cleanPin,
        portal: 'employee',
      });
      navigate('/leaves', { replace: true });
    } catch (err) {
      setErrorMsg(extractErrorMessage(err).summary);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      variant="employee"
      badgeText="بوابة الخدمات الذاتية للموظفين"
      badgeIcon={<UserCheck className="w-3.5 h-3.5" />}
      subtitle="متابعة الإجازات والطلبات الشخصية للعاملين في الوزارة"
    >
      <div className="space-y-4">
        {errorMsg && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{errorMsg}</span>
          </div>
        )}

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
              الرمز السري الشخصي للموظف (PIN - 6 أرقام)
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
                value={pin}
                onChange={(e) => setPin(toAsciiDigits(e.target.value).replace(/\D/g, ''))}
                className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-slate-300 focus:border-[#0B2E25] focus:ring-2 focus:ring-[#BBA168]/40 outline-none text-base font-bold tracking-[0.35em] text-center"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 rounded-xl bg-[#0B2E25] hover:bg-[#114235] text-[#CEB682] font-bold text-sm border border-[#BBA168] shadow-md transition-all disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'جاري التحقق والدخول...' : 'تسجيل الدخول'}
          </button>
        </form>
      </div>
    </AuthShell>
  );
}