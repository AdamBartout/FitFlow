import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

// Which FitFlow server the app talks to, in this order:
// 1. EXPO_PUBLIC_API_URL in mobile/.env (e.g. http://localhost:8000 to test a server on your laptop)
// 2. expo.extra.apiUrl in app.json (the team's Render server, so phones work on any network)
// 3. port 8000 on the computer running Expo
function defaultBase(): string {
  if (process.env.EXPO_PUBLIC_API_URL) return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, '');
  const configured = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl;
  if (configured) return configured.replace(/\/$/, '');
  if (Platform.OS === 'web') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'localhost';
    return `http://${host || 'localhost'}:8000`;
  }
  // Expo Go on a phone: the API runs on the same computer as the dev server.
  const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${host}:8000`;
}

export const API_URL = defaultBase();
const TOKEN_KEY = 'fitflow.token';
let token: string | null = null;

export async function loadToken() {
  token = await AsyncStorage.getItem(TOKEN_KEY);
  return token;
}
export async function setToken(t: string | null) {
  token = t;
  if (t) await AsyncStorage.setItem(TOKEN_KEY, t);
  else await AsyncStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// Story 117: every failure becomes a sentence a person can act on.
function friendly(status: number, detail: unknown): string {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail[0]?.msg) {
    const d = detail[0];
    const field = Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : 'value';
    return `Please check the ${field}: ${String(d.msg).replace(/^Value error, /, '')}.`;
  }
  if (status === 401) return 'Please sign in again.';
  if (status >= 500) return 'Something went wrong on our side. Please try again.';
  return 'That did not work. Please try again.';
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData; timeoutMs?: number } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: any;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 60_000);
  try {
    res = await fetch(`${API_URL}${path}`, { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body, signal: controller.signal });
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      throw new ApiError('FitFlow is taking too long. If it was idle, the server may be waking up (about a minute); please try again.', 0);
    }
    throw new ApiError(`Can't reach FitFlow at ${API_URL}. Check that you're online; if it was idle, wait a minute and try again.`, 0);
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(friendly(res.status, data?.detail), res.status);
  return data as T;
}

export const imageUrl = (path?: string | null) => (path ? `${API_URL}${path}` : undefined);

export type Item = {
  id: string; name: string; category: string; type?: string; color?: string; secondary_color?: string | null;
  pattern?: string; material?: string | null; material_confidence?: string; formality?: number | null;
  brand?: string | null; size?: string | null; notes?: string | null; favorite?: boolean; status?: string;
  waterproof?: boolean; image_url?: string | null; match?: number; ai?: string;
};
export type Outfit = { name: string; item_ids: string[]; accessory_ids: string[]; why: string[]; warnings: string[]; items: Item[]; accessories: Item[] };
export type Missing = { slot: string; suggestion: string; shop_links: { store: string; url: string }[] };
export type Weather = { place: string; date: string; temp_max_c: number; temp_min_c: number; precip_prob: number; wind_kmh: number; summary: string };
export type ChatReply = { conversation_id: string; reply: string; outfits: Outfit[]; missing: Missing[]; weather: Weather | null; dress_code: string; event: { id: string; title: string } | null; ai: string };
export type EventT = { id: string; title: string; start: string; location?: string | null; dress_code?: string | null; notes?: string | null; source: string; weather?: Weather | null; weather_at_home?: boolean; outfit_id?: string | null };
export type Prefs = {
  accessories: boolean; accessory_types: string[]; use_weather: boolean; use_fabric: boolean; use_color: boolean;
  use_color_heat: boolean; color_mode: 'strict' | 'gentle'; use_trends: boolean; priority: 'comfort' | 'balance' | 'appearance';
  favorite_colors: string[]; avoid_colors: string[]; brands: string[]; excluded_brands: string[]; budget: number | null;
  temp_unit: 'C' | 'F'; speed_unit: 'kmh' | 'mph'; time_format: '12h' | '24h'; length_unit: 'cm' | 'in';
};
export type User = { id: string; email: string; name: string; onboarded: boolean; prefs: Prefs;
  profile: { city?: string | null; lat?: number | null; lon?: number | null; height_cm?: number | null; sizes?: Record<string, string>; styles?: string[]; modesty?: string | null; notes?: string | null } };

/** Phone photos are 3,000-8,000 px wide. The AI needs about 1,280, so shrink first: uploads get ~10x smaller and faster. */
async function shrink(uri: string): Promise<string | null> {
  try {
    const ref = await ImageManipulator.manipulate(uri, { maxWidth: 1280, maxHeight: 1280 }).renderAsync();
    const out = await ref.saveAsync({ compress: 0.82, format: SaveFormat.JPEG });
    return out.uri;
  } catch {
    return null; // fall back to the original photo; the server shrinks it too
  }
}

export async function uploadPhoto(asset: { uri: string; file?: File; fileName?: string | null; mimeType?: string | null }, hint?: string) {
  const form = new FormData();
  const small = await shrink(asset.uri);
  if (Platform.OS === 'web') {
    if (small) form.append('photo', await (await fetch(small)).blob(), 'item.jpg');
    else if (asset.file) form.append('photo', asset.file);
  } else if (small) {
    form.append('photo', { uri: small, name: 'item.jpg', type: 'image/jpeg' } as any);
  } else {
    form.append('photo', { uri: asset.uri, name: asset.fileName ?? 'item.jpg', type: asset.mimeType ?? 'image/jpeg' } as any);
  }
  if (hint) form.append('hint', hint);
  return api<Item>('/closet', { form, timeoutMs: 120_000 }); // wake-up + AI tagging can take a while
}
