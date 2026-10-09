/**
 * Photos chosen before the photo post's editor exists: the camera button opens the picker first,
 * then goes to a new photo post, whose composer takes them and uploads them. Kept in memory only,
 * for the one client-side navigation in between.
 */
let pending: File[] = [];

export function handOffPhotos(files: File[]) {
  pending = files;
}

export function takePendingPhotos(): File[] {
  const files = pending;
  pending = [];
  return files;
}
