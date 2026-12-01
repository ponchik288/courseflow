export interface ImageSize {
  width: number
  height: number
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47]

/**
 * Розміри зображення PNG або JPEG у пікселях, прочитані із заголовка файлу.
 * Потрібні, щоб вставити рисунок у документ із правильними пропорціями.
 */
export function imageSize(data: Uint8Array): ImageSize | null {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)

  // PNG: одразу після підпису йде блок IHDR, ширина й висота — по 4 байти з позиції 16.
  if (PNG_SIGNATURE.every((byte, index) => data[index] === byte)) {
    if (data.byteLength < 24) return null
    return { width: view.getUint32(16), height: view.getUint32(20) }
  }

  // JPEG: розміри лежать у сегменті SOF (маркери C0–CF, крім C4, C8 і CC).
  if (data[0] === 0xff && data[1] === 0xd8) {
    let offset = 2
    while (offset + 9 < data.byteLength) {
      if (data[offset] !== 0xff) return null
      const marker = data[offset + 1]
      const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
      if (isFrame) return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) }
      offset += 2 + view.getUint16(offset + 2)
    }
  }
  return null
}

/** Зменшує розміри так, щоб рисунок умістився в задані межі, зберігаючи пропорції. Не збільшує. */
export function fitInto(size: ImageSize, maxWidth: number, maxHeight: number): ImageSize {
  const scale = Math.min(1, maxWidth / size.width, maxHeight / size.height)
  return { width: Math.round(size.width * scale), height: Math.round(size.height * scale) }
}
