import { detect } from './recognition.ts'
import type { Frame, Template } from './recognition.ts'

self.onmessage = ({ data }: MessageEvent<{ frame: Frame; samples: Template[] }>) => {
  self.postMessage(detect(data.frame, data.samples))
}
