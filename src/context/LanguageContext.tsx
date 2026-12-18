import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Lang, translations, TranslationKey } from '../i18n/translations';

interface LanguageContextType {
  lang: Lang;
  isRtl: boolean;
  toggleLang: () => void;
  setLang: (lang: Lang) => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem('ruwa_lang');
      if (saved === 'ar' || saved === 'en') return saved;
    } catch {
      // ignore
    }
    return 'en';
  });

  useEffect(() => {
    const dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.setAttribute('dir', dir);
    document.documentElement.setAttribute('lang', lang);
    try {
      localStorage.setItem('ruwa_lang', lang);
    } catch {
      // ignore
    }
  }, [lang]);

  const toggleLang = () => setLangState((prev) => (prev === 'en' ? 'ar' : 'en'));
  const setLang = (next: Lang) => setLangState(next);
  const t = (key: TranslationKey): string => translations[lang][key] ?? translations.en[key];

  return (
    <LanguageContext.Provider value={{ lang, isRtl: lang === 'ar', toggleLang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = (): LanguageContextType => {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
};
