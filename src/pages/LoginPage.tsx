import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Mail, ArrowRight, Database, ShieldCheck } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useAssetHub } from '../store/assetHubStore';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { signIn } = useAuth();
  const { data } = useAssetHub();
  const [email, setEmail] = useState('musa.alsaadi@ruwa.sa');
  const [password, setPassword] = useState('');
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

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg-deep)' }}>
      <div className="w-full max-w-md glass-panel rounded-[16px] border-[rgba(249,115,22,0.25)] p-7 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-orange-600 flex items-center justify-center text-white font-display font-extrabold text-lg shadow-md">
            R
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-white font-display">
              {t('brandName')}
            </h1>
            <p className="text-xs text-slate-500">{t('brandSub')} • Option C</p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 dark:bg-white/5 border border-wms-border-subtle text-xs">
          <Database size={14} className={isSupabaseConfigured ? 'text-emerald-500' : 'text-orange-500'} />
          <span>
            {isSupabaseConfigured
              ? 'Supabase Live Authentication Enabled'
              : 'Local Demo Mode Active (1,689 RUWA Assets Pre-Seeded)'}
          </span>
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-3 text-xs">
          <div>
            <label className="fleet-form-label">Work Email</label>
            <div className="relative">
              <Mail size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="glass-input w-full ps-8"
              />
            </div>
          </div>

          <div>
            <label className="fleet-form-label">Password</label>
            <div className="relative">
              <Lock size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSupabaseConfigured ? 'Enter password' : 'Optional in Demo Mode'}
                className="glass-input w-full ps-8"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="glass-button w-full"
          >
            <span>{isSupabaseConfigured ? t('signIn') : 'Enter Local Demo Mode'}</span>
            <ArrowRight size={14} />
          </button>
        </form>

        <div className="pt-3 border-t border-wms-border-subtle flex items-center justify-between text-[11px] text-slate-500">
          <span className="flex items-center gap-1">
            <ShieldCheck size={12} className="text-emerald-500" /> Saudi PDPL Ready
          </span>
          <span>{data.warehouses.length} RUWA Sites • EN / العربية</span>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
