import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * Supabase is entirely optional. With nothing configured the app is a local-only khata
 * and every screen still works — sync is backup, never a precondition for recording money.
 *
 * Config comes from build-time env vars, or from what the owner pasted into Settings →
 * Backup (kept in localStorage, so connecting needs no rebuild). The anon key is a public
 * key by design; row-level security is what protects the data.
 */
export interface SupabaseConfig {
  url: string
  anonKey: string
}

const LS_KEY = 'khata.supabase'

function fromEnv(): SupabaseConfig | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  return url && anonKey ? { url, anonKey } : null
}

function fromStorage(): SupabaseConfig | null {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SupabaseConfig
    return parsed.url && parsed.anonKey ? parsed : null
  } catch {
    return null
  }
}

export function getConfig(): SupabaseConfig | null {
  return fromEnv() ?? fromStorage()
}

export function configSource(): 'env' | 'settings' | 'none' {
  if (fromEnv()) return 'env'
  if (fromStorage()) return 'settings'
  return 'none'
}

export function saveConfig(config: SupabaseConfig | null) {
  if (config) localStorage.setItem(LS_KEY, JSON.stringify(config))
  else localStorage.removeItem(LS_KEY)
  client = undefined
}

let client: SupabaseClient | undefined

export function supabase(): SupabaseClient | null {
  if (client) return client
  const config = getConfig()
  if (!config) return null
  client = createClient(config.url, config.anonKey, {
    auth: { persistSession: true, autoRefreshToken: true },
  })
  return client
}

export const isConfigured = () => getConfig() !== null
