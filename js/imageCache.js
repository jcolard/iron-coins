import { EXERCISE_LIST } from './data.js';

const IMG_KEY_PREFIX = 'ironcoins_img_v1_';

const ROUTINE_IMAGE_LIST = [
  { id: 'routine_plank', image: './assets/routine/plank.webp' },
  { id: 'routine_side-plank', image: './assets/routine/side-plank.webp' },
  { id: 'routine_dead-bug', image: './assets/routine/dead-bug.webp' },
  { id: 'routine_hip-flexor-lunge', image: './assets/routine/hip-flexor-lunge.webp' },
  { id: 'routine_hip-mobility', image: './assets/routine/hip-mobility.webp' },
  { id: 'routine_thoracic-opener', image: './assets/routine/thoracic-opener.webp' }
];

const ALL_IMAGE_LIST = [...EXERCISE_LIST, ...ROUTINE_IMAGE_LIST];

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function getCachedImageDataUrl(exerciseId) {
  try {
    return localStorage.getItem(IMG_KEY_PREFIX + exerciseId) || null;
  } catch {
    return null;
  }
}

export function getExerciseImageSrc(exercise) {
  return getCachedImageDataUrl(exercise.id) || exercise.image;
}

export function getImageCacheStatus() {
  let cachedCount = 0;
  let totalBytes = 0;
  for (const ex of ALL_IMAGE_LIST) {
    const val = getCachedImageDataUrl(ex.id);
    if (val && val.startsWith('data:')) {
      cachedCount += 1;
      totalBytes += val.length;
    }
  }
  return {
    cachedCount,
    totalCount: ALL_IMAGE_LIST.length,
    isComplete: cachedCount === ALL_IMAGE_LIST.length,
    approxKB: Math.round(totalBytes / 1024)
  };
}

/**
 * Downloads any exercise images not yet present in localStorage and saves them
 * as Data URLs so all subsequent sessions work 100% offline from localStorage.
 */
export async function syncImagesToLocalStorage(onProgress) {
  const tasks = ALL_IMAGE_LIST.map(async (ex) => {
    const existing = getCachedImageDataUrl(ex.id);
    if (existing && existing.startsWith('data:')) {
      return true;
    }
    try {
      const resp = await fetch(ex.image, { cache: 'force-cache' });
      if (!resp.ok) return false;
      const blob = await resp.blob();
      const dataUrl = await blobToDataUrl(blob);
      try {
        localStorage.setItem(IMG_KEY_PREFIX + ex.id, dataUrl);
      } catch (quotaErr) {
        console.warn('localStorage quota reached while caching image:', ex.id, quotaErr);
        return false;
      }
      if (typeof onProgress === 'function') {
        onProgress(ex.id, dataUrl, getImageCacheStatus());
      }
      return true;
    } catch (err) {
      console.warn('Offline or failed fetching image:', ex.id, err);
      return false;
    }
  });

  await Promise.all(tasks);
  return getImageCacheStatus();
}
