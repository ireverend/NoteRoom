import {
  isAllowedUploadMimeType,
  isImageMimeType,
  MAX_FILE_SIZE_BYTES,
  MAX_IMAGE_DIMENSION_PX,
  type AllowedUploadMimeType,
} from '@/lib/types';

export type FilePrepError = 'invalidType' | 'tooLarge' | 'resizeFailed';

export type FilePrepResult =
  | { ok: true; file: File; mimeType: AllowedUploadMimeType }
  | { ok: false; error: FilePrepError };

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export async function prepareFileForUpload(file: File): Promise<FilePrepResult> {
  const mimeType = file.type;

  if (!isAllowedUploadMimeType(mimeType)) {
    return { ok: false, error: 'invalidType' };
  }

  // PDFs are never resized — enforce 10 MB limit directly
  if (!isImageMimeType(mimeType)) {
    if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
      return { ok: false, error: 'tooLarge' };
    }
    return { ok: true, file, mimeType };
  }

  // For images (JPG, PNG, WebP), resize in browser if wider/taller than 1600px
  try {
    const img = await loadImageElement(file);
    const { naturalWidth: width, naturalHeight: height } = img;

    if (width <= MAX_IMAGE_DIMENSION_PX && height <= MAX_IMAGE_DIMENSION_PX) {
      if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
        return { ok: false, error: 'tooLarge' };
      }
      return { ok: true, file, mimeType };
    }

    const scale = MAX_IMAGE_DIMENSION_PX / Math.max(width, height);
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { ok: false, error: 'resizeFailed' };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const quality = mimeType === 'image/png' ? undefined : 0.88;
    const blob = await canvasToBlob(canvas, mimeType, quality);

    if (!blob) {
      return { ok: false, error: 'resizeFailed' };
    }

    if (blob.size <= 0 || blob.size > MAX_FILE_SIZE_BYTES) {
      return { ok: false, error: 'tooLarge' };
    }

    const resizedFile = new File([blob], file.name, {
      type: mimeType,
      lastModified: Date.now(),
    });

    return { ok: true, file: resizedFile, mimeType };
  } catch {
    return { ok: false, error: 'resizeFailed' };
  }
}
