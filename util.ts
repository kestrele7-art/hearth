import { supabase } from './supabase'

export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/
export const MAX_MESSAGE = 2000

export const avatarUrl = (path: string | null) =>
  path ? supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl : null

/** Server icons and banners live in a public bucket, like profile pictures. */
export const serverArtUrl = (path: string | null) =>
  path ? supabase.storage.from('server-art').getPublicUrl(path).data.publicUrl : null

/** Throws the database's error message so callers can show it. */
export function check<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message)
  return res.data as NonNullable<T>
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Run an action and show a popup if it fails. */
export async function attempt(action: () => Promise<unknown>): Promise<boolean> {
  try {
    await action()
    return true
  } catch (e) {
    alert(errorText(e))
    return false
  }
}

export function formatTime(iso: string) {
  const d = new Date(iso)
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString() ? `Today at ${time}` : `${d.toLocaleDateString()} ${time}`
}

const STILL_TYPES = ['image/png', 'image/jpeg', 'image/webp']

/** Crop to the middle (like a "cover" image) and resize to exactly width x height. */
export async function resizeCover(file: File, width: number, height: number): Promise<Blob> {
  if (!STILL_TYPES.includes(file.type)) throw new Error('Use a PNG, JPG or WebP image.')
  const img = await createImageBitmap(file)
  const scale = Math.max(width / img.width, height / img.height)
  const sw = width / scale
  const sh = height / scale
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, width, height)
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read that image.'))), 'image/webp', 0.85),
  )
}

/** Crop to a square and shrink to 256px before uploading. */
export const resizeAvatar = (file: File) => resizeCover(file, 256, 256)

export const CHAT_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const MAX_CHAT_IMAGE = 5 * 1024 * 1024

/** Shrink big photos (max 1600px) so uploads are fast. GIFs are sent as they are. */
export async function prepareChatImage(file: File): Promise<{ blob: Blob; ext: string; type: string }> {
  if (!CHAT_IMAGE_TYPES.includes(file.type)) throw new Error('Use a PNG, JPG, WebP or GIF image.')
  if (file.type === 'image/gif') {
    if (file.size > MAX_CHAT_IMAGE) throw new Error('GIFs can be at most 5 MB.')
    return { blob: file, ext: 'gif', type: 'image/gif' }
  }
  const img = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.width * scale))
  canvas.height = Math.max(1, Math.round(img.height * scale))
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85))
  if (!blob) throw new Error('Could not read that image.')
  if (blob.size > MAX_CHAT_IMAGE) throw new Error('That image is too big even after shrinking (5 MB max).')
  return { blob, ext: 'webp', type: 'image/webp' }
}
