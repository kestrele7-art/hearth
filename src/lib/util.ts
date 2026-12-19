import { supabase } from './supabase'

export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/
export const MAX_MESSAGE = 2000

export const avatarUrl = (path: string | null) =>
  path ? supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl : null

/** Server icons and banners live in a public bucket, like profile pictures. */
export const serverArtUrl = (path: string | null) =>
  path ? supabase.storage.from('server-art').getPublicUrl(path).data.publicUrl : null

/** Community decoration art (PNG / GIF / WebP made by users) lives in its own public bucket. */
export const decorationArtUrl = (path: string) => supabase.storage.from('decoration-art').getPublicUrl(path).data.publicUrl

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

/** Audio and video messages share the chat-images bucket. Files are sent as they are (no re-encoding). */
export const MAX_CHAT_MEDIA = 50 * 1024 * 1024
const MEDIA_EXT: Record<string, { ext: string; kind: 'audio' | 'video' }> = {
  'video/mp4': { ext: 'mp4', kind: 'video' },
  'video/webm': { ext: 'webm', kind: 'video' },
  'video/quicktime': { ext: 'mov', kind: 'video' },
  'video/ogg': { ext: 'ogv', kind: 'video' },
  'audio/mpeg': { ext: 'mp3', kind: 'audio' },
  'audio/mp3': { ext: 'mp3', kind: 'audio' },
  'audio/mp4': { ext: 'm4a', kind: 'audio' },
  'audio/x-m4a': { ext: 'm4a', kind: 'audio' },
  'audio/aac': { ext: 'aac', kind: 'audio' },
  'audio/webm': { ext: 'weba', kind: 'audio' },
  'audio/ogg': { ext: 'ogg', kind: 'audio' },
  'audio/wav': { ext: 'wav', kind: 'audio' },
  'audio/x-wav': { ext: 'wav', kind: 'audio' },
}
export const CHAT_MEDIA_TYPES = Object.keys(MEDIA_EXT)
const AUDIO_EXTS = new Set(['mp3', 'm4a', 'aac', 'weba', 'ogg', 'oga', 'wav'])
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogv'])

/** "audio", "video" or "image", worked out from a stored file name. */
export function mediaKindOfPath(path: string): 'audio' | 'video' | 'image' {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  return AUDIO_EXTS.has(ext) ? 'audio' : VIDEO_EXTS.has(ext) ? 'video' : 'image'
}

/** Checks an audio/video file (or a voice recording) and picks its stored name and type. */
export function prepareChatMedia(file: Blob & { name?: string }): { blob: Blob; ext: string; type: string; kind: 'audio' | 'video' } {
  const type = (file.type || '').split(';')[0].toLowerCase()
  const info = MEDIA_EXT[type]
  if (!info) throw new Error('Use an MP4, WebM, MOV, MP3, M4A, OGG or WAV file.')
  if (file.size > MAX_CHAT_MEDIA) throw new Error('That file is too big (50 MB max).')
  return { blob: file, ext: info.ext, type, kind: info.kind }
}

export const ART_TYPES = ['image/png', 'image/gif', 'image/webp']
export const MAX_ART_BYTES = 3 * 1024 * 1024

async function readArt(file: File): Promise<{ ext: 'png' | 'gif' | 'webp'; width: number; height: number }> {
  if (!ART_TYPES.includes(file.type)) throw new Error('Use a PNG, GIF or WebP file.')
  if (file.size > MAX_ART_BYTES) throw new Error('That file is over 3 MB. Shrink the canvas or trim frames.')
  let img: ImageBitmap
  try {
    img = await createImageBitmap(file)
  } catch {
    throw new Error('Could not read that image.')
  }
  const { width, height } = img
  img.close()
  return { ext: file.type === 'image/gif' ? 'gif' : file.type === 'image/webp' ? 'webp' : 'png', width, height }
}

/**
 * Checks a decoration art file and returns its size. The file itself is uploaded untouched,
 * so animation (GIF, animated PNG, animated WebP) and transparency are kept exactly as drawn.
 */
export async function checkDecorationArt(file: File) {
  const info = await readArt(file)
  const { width, height } = info
  if (Math.abs(width - height) > Math.max(2, width * 0.02)) throw new Error(`Make the canvas square (yours is ${width}×${height}) so it lines up with the profile picture.`)
  if (width < 96) throw new Error('Too small. Use a canvas of at least 96×96 (256 to 512 looks best).')
  if (width > 1024) throw new Error('Too big. Use a canvas of at most 1024×1024 (256 to 512 is plenty).')
  return info
}

/** Same for a profile-effect overlay. It is stretched to cover the profile card, so any shape works. */
export async function checkEffectArt(file: File) {
  const info = await readArt(file)
  const { width, height } = info
  if (Math.min(width, height) < 200) throw new Error('Too small. Use at least 200 px on the short side (something like 640×480 looks great).')
  if (Math.max(width, height) > 1600) throw new Error('Too big. Use at most 1600 px on the long side.')
  if (Math.max(width, height) / Math.min(width, height) > 2.5) throw new Error('Too stretched. Keep the shape between square and about 5:2.')
  return info
}

/**
 * Same for a profile-frame overlay. It is stretched over the whole profile card (which is roughly
 * square), so use a transparent canvas with the middle left empty. Any shape up to about 5:2 works, square is best.
 */
export async function checkFrameArt(file: File) {
  const info = await readArt(file)
  const { width, height } = info
  if (Math.min(width, height) < 200) throw new Error('Too small. Use at least 200 px on the short side (something like 640×640 looks great).')
  if (Math.max(width, height) > 1600) throw new Error('Too big. Use at most 1600 px on the long side.')
  if (Math.max(width, height) / Math.min(width, height) > 2.5) throw new Error('Too stretched. Keep the shape between square and about 5:2.')
  return info
}

/** Percent of a community item's price its creator earns per sale. Keep in step with `creator_cut` in migration-009. */
export const CREATOR_CUT_PERCENT = 80
export const creatorEarns = (price: number) => Math.floor((price * CREATOR_CUT_PERCENT) / 100)
