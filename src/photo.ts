// Reduz a foto no navegador antes de enviar: no máximo 1280 px de lado, em JPEG.
// Assim uma foto de telemóvel de 5 MB passa a ter uns 150–300 KB.
const MAX_SIDE = 1280;

export async function shrinkPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('type');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  for (const q of [0.8, 0.65, 0.5]) {
    const url = canvas.toDataURL('image/jpeg', q);
    if (url.length < 1_200_000) return url;
  }
  throw new Error('size');
}
