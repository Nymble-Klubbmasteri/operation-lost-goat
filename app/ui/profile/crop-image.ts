import type { Area } from 'react-easy-crop';

// Two cropped photos stay comfortably below Next's 1 MiB server-action limit.
const MAX_FILE_BYTES = 256 * 1024;

export async function cropImage(source: string, area: Area, originalName: string): Promise<File> {
  const image = new Image();
  image.src = source;
  await image.decode();

  if (
    !Object.values(area).every(Number.isFinite) ||
    area.x < 0 ||
    area.y < 0 ||
    area.width < 1 ||
    area.height < 1 ||
    area.x + area.width > image.naturalWidth ||
    area.y + area.height > image.naturalHeight
  ) {
    throw new Error('Ogiltigt bildutsnitt. Försök igen.');
  }

  const canvas = document.createElement('canvas');
  const size = Math.min(512, Math.round(Math.min(area.width, area.height)));
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Bilden kunde inte beskäras i din webbläsare.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, size, size);
  context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, size, size);

  for (const quality of [0.9, 0.75, 0.6]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    );
    if (blob && blob.size <= MAX_FILE_BYTES) {
      return new File([blob], `${originalName.replace(/\.[^.]+$/, '') || 'profilbild'}.jpg`, {
        type: 'image/jpeg',
      });
    }
  }
  throw new Error('Bilden kunde inte sparas. Försök med en annan bild.');
}
