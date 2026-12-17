import { Injectable, signal } from '@angular/core';

export type Language = 'en' | 'ka' | 'ru';

type Dictionary = Record<string, string>;

const LOADERS: Record<Exclude<Language, 'en'>, () => Promise<Dictionary>> = {
  ka: () => import('./ka').then((module) => module.KA),
  ru: () => import('./ru').then((module) => module.RU),
};

const asLanguage = (value: string | null | undefined): Language =>
  value === 'ka' || value === 'ru' ? value : 'en';

const STORAGE_KEY = 'webapp1.language';

export type TranslationParams = Record<string, string | number | null | undefined>;

@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly language = signal<Language>(loadLanguage());
  private readonly dictionary = signal<Dictionary | null>(null);
  private readonly loaded = new Map<Language, Dictionary>();

  constructor() {
    document.documentElement.lang = this.language();
  }

  ready(): Promise<void> {
    return this.load(this.language());
  }

  use(language: string | null | undefined): Promise<void> {
    const next = asLanguage(language);
    this.language.set(next);
    document.documentElement.lang = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
    return this.load(next);
  }

  private async load(language: Language): Promise<void> {
    if (language === 'en') {
      this.dictionary.set(null);
      return;
    }
    let dictionary = this.loaded.get(language);
    if (!dictionary) {
      try {
        dictionary = await LOADERS[language]();
      } catch {
        return;
      }
      this.loaded.set(language, dictionary);
    }
    if (this.language() === language) {
      this.dictionary.set(dictionary);
    }
  }

  confirm(text: string, params?: TranslationParams): boolean {
    return window.confirm(this.t(text, params));
  }

  t(text: string, params?: TranslationParams): string {
    const template = this.dictionary()?.[text] ?? text;

    return params
      ? template.replace(/\{(\w+)\}/g, (match, key: string) =>
          key in params ? String(params[key] ?? '') : match,
        )
      : template;
  }
}

function loadLanguage(): Language {
  try {
    return asLanguage(localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'en';
  }
}
