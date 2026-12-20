import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, ArrowRight, Eye, EyeOff, Moon, Sun } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { signIn } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [email, setEmail] = useState('executive.director@ruwa.sa');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isSupabaseConfigured || !supabase) {
      signIn(email);
      navigate('/dashboard');
      return;
    }
    setLoading(true);
    const { error: authErr } = await supabase.auth.signInWithPassword({ email, password });
    setLoading(false);
    if (authErr) {
      setError(authErr.message);
      return;
    }
    signIn(email);
    navigate('/dashboard');
  };

  const isDark = theme === 'dark';

  return (
    <div
      className="fixed inset-0 z-50 w-screen min-h-screen p-6 flex items-center justify-center transition-colors duration-200"
      style={{
        background: isDark
          ? 'radial-gradient(circle at 10% 20%, rgba(249, 115, 22, 0.06) 0%, transparent 40%), radial-gradient(circle at 90% 80%, rgba(56, 189, 248, 0.06) 0%, transparent 40%), #090c15'
          : 'radial-gradient(circle at 50% 30%, #f1f5f9 0%, #e2e8f0 100%)',
      }}
    >
      {/* Top-Right Theme Toggle */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        className="absolute top-6 end-6 w-[42px] h-[42px] rounded-[12px] flex items-center justify-center cursor-pointer transition-all z-10"
        style={{
          background: isDark ? 'rgba(16, 20, 33, 0.85)' : 'rgba(255, 255, 255, 0.9)',
          border: isDark ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid #cbd5e1',
          backdropFilter: 'blur(10px)',
          boxShadow: '0 2px 10px rgba(0, 0, 0, 0.06)',
        }}
      >
        {isDark ? <Sun size={20} color="#f59e0b" /> : <Moon size={20} color="#0284c7" />}
      </button>

      {/* Centered Login Card */}
      <div
        className="w-full max-w-[440px] rounded-[24px] px-8 py-10 transition-colors duration-200"
        style={{
          background: isDark ? 'rgba(16, 20, 33, 0.82)' : '#ffffff',
          color: isDark ? '#f8fafc' : '#0f172a',
          border: isDark ? '1px solid rgba(255, 255, 255, 0.08)' : '1px solid #e2e8f0',
          boxShadow: isDark
            ? '0 20px 50px rgba(0, 0, 0, 0.6), 0 0 40px rgba(249, 115, 22, 0.05)'
            : '0 25px 50px -12px rgba(15, 23, 42, 0.2)',
        }}
      >
        {/* RUWA Brand Header (Own Logo Mark) */}
        <div className="flex flex-col items-center text-center mb-8">
          <div className="flex items-center justify-center gap-3 mb-4">
            <div
              className="w-12 h-12 rounded-[14px] flex items-center justify-center text-white font-display font-extrabold text-[22px] shrink-0"
              style={{
                background: 'linear-gradient(135deg, #f97316, #ea580c)',
                boxShadow: '0 6px 18px rgba(249, 115, 22, 0.28)',
              }}
            >
              R
            </div>
            <div className="text-start leading-none">
              <div
                className="font-display font-extrabold text-[22px] tracking-[0.04em] uppercase"
                style={{ color: isDark ? '#f8fafc' : '#0f172a' }}
              >
                {t('brandName')}
              </div>
              <div
                className="text-[11px] font-semibold tracking-[0.03em] mt-1"
                style={{ color: isDark ? '#94a3b8' : '#64748b' }}
              >
                {t('brandSub')}
              </div>
            </div>
          </div>

          <p
            className="text-[12px] font-normal uppercase tracking-[0.05em] m-0"
            style={{ color: isDark ? '#94a3b8' : '#334155' }}
          >
            Unified Operations &amp; Asset Portal
          </p>
        </div>

        {error && (
          <div className="mb-5 p-3 rounded-[8px] bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="flex flex-col gap-5">
          {/* Email Field */}
          <div className="flex flex-col gap-2">
            <label
              htmlFor="login-email"
              className="text-[12px] font-medium uppercase tracking-[0.05em]"
              style={{ color: isDark ? '#94a3b8' : '#334155' }}
            >
              Email
            </label>
            <div className="relative flex items-center">
              <Mail
                size={18}
                strokeWidth={2}
                className="absolute start-4 pointer-events-none"
                style={{ color: '#64748b' }}
              />
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@ruwa.sa"
                className="glass-input w-full text-[13px]"
                style={{ padding: '10px 16px 10px 48px', height: 42, borderRadius: 8 }}
              />
            </div>
          </div>

          {/* Password Field */}
          <div className="flex flex-col gap-2">
            <label
              htmlFor="login-password"
              className="text-[12px] font-medium uppercase tracking-[0.05em]"
              style={{ color: isDark ? '#94a3b8' : '#334155' }}
            >
              Password
            </label>
            <div className="relative flex items-center">
              <Lock
                size={18}
                strokeWidth={2}
                className="absolute start-4 pointer-events-none"
                style={{ color: '#64748b' }}
              />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSupabaseConfigured ? 'Enter password' : 'Optional for demo'}
                className="glass-input w-full text-[13px]"
                style={{ padding: '10px 44px 10px 48px', height: 42, borderRadius: 8 }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute end-4 w-6 h-6 flex items-center justify-center bg-transparent border-0 cursor-pointer"
                style={{ color: '#64748b' }}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* Submit CTA */}
          <button
            type="submit"
            disabled={loading}
            className="glass-button w-full mt-2 font-display font-semibold text-[15px] flex items-center justify-center gap-2"
            style={{
              height: 46,
              borderRadius: 8,
              background: 'linear-gradient(135deg, #f97316, #ea580c)',
              boxShadow: '0 4px 14px rgba(249, 115, 22, 0.18)',
            }}
          >
            <span>{isSupabaseConfigured ? t('signIn') : 'Sign In to Demo'}</span>
            <ArrowRight size={18} />
          </button>
        </form>
      </div>
    </div>
  );
};

export default LoginPage;
