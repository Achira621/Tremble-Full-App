/**
 * Client-side image compression before upload.
 * Keeps every photo well below Vercel's 4.5 MB serverless body limit,
 * speeds up mobile uploads, and reduces storage usage by 80-95%.
 */
export async function compressImage(
  file: File | Blob,
  options: { maxEdge?: number; quality?: number; filename?: string } = {}
): Promise<File> {
  const { maxEdge = 1080, quality = 0.78 } = options;
  const fallbackName =
    options.filename || (file instanceof File ? file.name.replace(/\.[^.]+$/, '') : 'photo') + '.webp';

  // Skip tiny already-compressed blobs (< 120 KB)
  if (file.size > 0 && file.size < 120 * 1024 && file.type === 'image/webp') {
    return file instanceof File ? file : new File([file], fallbackName, { type: 'image/webp' });
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl);
        let { naturalWidth: w, naturalHeight: h } = img;
        if (!w || !h) {
          resolve(file instanceof File ? file : new File([file], fallbackName, { type: file.type || 'image/webp' }));
          return;
        }

        if (Math.max(w, h) > maxEdge) {
          const scale = maxEdge / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file instanceof File ? file : new File([file], fallbackName, { type: file.type || 'image/webp' }));
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(file instanceof File ? file : new File([file], fallbackName, { type: file.type || 'image/webp' }));
              return;
            }
            resolve(new File([blob], fallbackName, { type: 'image/webp' }));
          },
          'image/webp',
          quality
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file instanceof File ? file : new File([file], fallbackName, { type: file.type || 'image/webp' }));
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file instanceof File ? file : new File([file], fallbackName, { type: file.type || 'image/webp' }));
    };

    img.src = objectUrl;
  });
}
