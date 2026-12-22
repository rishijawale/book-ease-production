export interface BrowserAuthStorage {
  getItem: (key: string) => string | null | Promise<string | null>;
  setItem: (key: string, value: string) => void | Promise<void>;
  removeItem: (key: string) => void | Promise<void>;
}

export function browserAuthStorage(): BrowserAuthStorage | undefined {
  if (typeof window === 'undefined') return undefined;

  try {
    localStorage.getItem('__supabase_auth_storage_probe__');
  } catch {
    return undefined;
  }

  return {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: (key) => localStorage.removeItem(key),
  };
}
