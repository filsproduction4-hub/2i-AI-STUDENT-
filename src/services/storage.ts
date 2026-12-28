import type { Conversation, UserSettings } from '../types';

const CONVERSATIONS_KEY = '2i_ai_student_conversations_v1';
const SETTINGS_KEY = '2i_ai_student_settings_v1';

const DEFAULT_SETTINGS: UserSettings = {
  customLogoDataUrl: null,
  fontScale: 'normal',
};

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/**
 * Storage adapter backed by localStorage for immediate persistence.
 * Easily swappable for Cloudflare D1 / KV / backend storage in a future phase.
 */
export const storageService = {
  loadConversations(): Conversation[] {
    const list = safeReadJson<Conversation[]>(CONVERSATIONS_KEY, []);
    if (!Array.isArray(list)) return [];
    return list
      .filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },

  saveConversations(conversations: Conversation[]): boolean {
    const sanitized = conversations.slice(0, 60).map((conv) => ({
      ...conv,
      messages: conv.messages.map((msg) => ({
        ...msg,
        // Avoid storing heavy base64 preview URLs in localStorage
        attachments: msg.attachments?.map(({ previewUrl: _preview, ...rest }) => rest),
      })),
    }));
    return safeWriteJson(CONVERSATIONS_KEY, sanitized);
  },

  clearConversations(): void {
    try {
      window.localStorage.removeItem(CONVERSATIONS_KEY);
    } catch {
      // Ignore storage errors
    }
  },

  loadSettings(): UserSettings {
    const raw = safeReadJson<Partial<UserSettings>>(SETTINGS_KEY, {});
    return {
      customLogoDataUrl:
        typeof raw.customLogoDataUrl === 'string' ? raw.customLogoDataUrl : null,
      fontScale:
        raw.fontScale === 'comfort' || raw.fontScale === 'large' ? raw.fontScale : 'normal',
    };
  },

  saveSettings(settings: UserSettings): boolean {
    return safeWriteJson(SETTINGS_KEY, {
      ...DEFAULT_SETTINGS,
      ...settings,
    });
  },
};

export function createConversationTitle(firstMessage: string): string {
  const clean = firstMessage.replace(/\s+/g, ' ').trim();
  if (!clean) return 'Nouvelle conversation';
  return clean.length > 52 ? `${clean.slice(0, 52).trim()}…` : clean;
}
