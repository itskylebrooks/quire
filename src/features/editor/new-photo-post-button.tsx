'use client';

import { Camera } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { pickImageFiles } from '@shared/lib/upload-image';

import { handOffPhotos } from './pending-photos';

/**
 * "New photo post": the photos come first. The picker opens right away; once photos are chosen,
 * a new photo post opens with them uploading. Canceling the picker changes nothing.
 */
export function NewPhotoPostButton({
  label,
  className,
  iconSize = 19,
}: {
  label: string;
  className: string;
  iconSize?: number;
}) {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={className}
      onClick={async () => {
        const files = await pickImageFiles({ multiple: true });
        if (files.length === 0) return;
        handOffPhotos(files);
        router.push('/write/photos');
      }}
    >
      <Camera size={iconSize} aria-hidden />
    </button>
  );
}
