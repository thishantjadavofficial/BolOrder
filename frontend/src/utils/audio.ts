/**
 * Client-side Web Audio API normalization (zero FFmpeg dependency).
 * Decodes recorded or uploaded audio and resamples via OfflineAudioContext
 * into 16kHz, 16-bit, mono PCM WAV encoded as base64.
 */

export interface NormalizedAudioResult {
  wavBase64: string
  durationSeconds: number
  sampleRate: number
  channels: number
  bitDepth: number
  wavByteLength: number
}

const TARGET_SAMPLE_RATE = 16000
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024 // 15 MB
const MAX_UPLOAD_DURATION_SEC = 300 // 5 minutes
const ACCEPTED_EXTENSIONS = ['mp3', 'm4a', 'wav', 'ogg', 'webm', 'opus']

export function validateAudioFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() || ''
  if (!ACCEPTED_EXTENSIONS.includes(ext) && !file.type.startsWith('audio/')) {
    return 'Unsupported format. Please upload MP3, M4A, WAV, OGG, WebM, or OPUS.'
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return `File is ${(file.size / (1024 * 1024)).toFixed(1)} MB — max allowed size is 15 MB.`
  }
  return null
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  const chunks: string[] = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)))
  }
  return btoa(chunks.join(''))
}

function encodeMonoPcmWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const dataLength = samples.length * 2 // 16-bit = 2 bytes per sample
  const buffer = new ArrayBuffer(44 + dataLength)
  const view = new DataView(buffer)

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i))
    }
  }

  // RIFF chunk descriptor
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + dataLength, true)
  writeStr(8, 'WAVE')

  // fmt sub-chunk
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM header size
  view.setUint16(20, 1, true) // PCM format = 1
  view.setUint16(22, 1, true) // Mono = 1 channel
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // ByteRate = SampleRate * NumChannels * BitsPerSample/8
  view.setUint16(32, 2, true) // BlockAlign = NumChannels * BitsPerSample/8
  view.setUint16(34, 16, true) // BitsPerSample = 16

  // data sub-chunk
  writeStr(36, 'data')
  view.setUint32(40, dataLength, true)

  let offset = 44
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
    offset += 2
  }
  return buffer
}

export async function normalizeBlobTo16kMonoWav(
  blob: Blob,
  enforceFiveMinLimit = false
): Promise<NormalizedAudioResult> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext

  if (!AudioCtx) {
    throw new Error('Web Audio API is not supported in this browser.')
  }

  const arrayBuffer = await blob.arrayBuffer()
  const decodeCtx = new AudioCtx()
  let decoded: AudioBuffer
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuffer.slice(0))
  } finally {
    await decodeCtx.close().catch(() => {})
  }

  if (enforceFiveMinLimit && decoded.duration > MAX_UPLOAD_DURATION_SEC) {
    throw new Error(
      `Audio is ${Math.round(decoded.duration)}s — maximum allowed call upload length is 5 minutes (300s).`
    )
  }

  const targetLength = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE))
  const offlineCtx = new OfflineAudioContext(1, targetLength, TARGET_SAMPLE_RATE)

  // Mix all channels evenly down to mono before resampling
  const monoBuffer = offlineCtx.createBuffer(1, decoded.length, decoded.sampleRate)
  const monoOut = monoBuffer.getChannelData(0)
  const channelCount = decoded.numberOfChannels
  for (let ch = 0; ch < channelCount; ch++) {
    const chData = decoded.getChannelData(ch)
    for (let i = 0; i < decoded.length; i++) {
      monoOut[i] += chData[i] / channelCount
    }
  }

  const source = offlineCtx.createBufferSource()
  source.buffer = monoBuffer
  source.connect(offlineCtx.destination)
  source.start(0)

  const resampled = await offlineCtx.startRendering()
  const pcmData = resampled.getChannelData(0)
  const wavBuffer = encodeMonoPcmWav(pcmData, TARGET_SAMPLE_RATE)

  return {
    wavBase64: arrayBufferToBase64(wavBuffer),
    durationSeconds: decoded.duration,
    sampleRate: TARGET_SAMPLE_RATE,
    channels: 1,
    bitDepth: 16,
    wavByteLength: wavBuffer.byteLength,
  }
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}
