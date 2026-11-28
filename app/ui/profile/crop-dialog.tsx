'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Cropper, { type Area } from 'react-easy-crop';
import { cropImage } from './crop-image';

export default function CropDialog({
  source,
  filename,
  label,
  onConfirm,
  onCancel,
}: {
  source: string;
  filename: string;
  label: string;
  onConfirm: (file: File) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    dialog.current?.showModal();
    // Measure the cropper only after the native dialog has its final dimensions.
    setReady(true);
  }, []);

  async function confirm() {
    if (!loaded || !area || saving) return;
    setSaving(true);
    setError('');
    try {
      const file = await cropImage(source, area, filename);
      dialog.current?.close();
      onConfirm(file);
    } catch {
      if (!dialog.current?.open) dialog.current?.showModal();
      setError('Bilden kunde inte beskäras. Försök igen eller välj en annan bild.');
    } finally {
      setSaving(false);
    }
  }

  function cancel() {
    if (saving) return;
    dialog.current?.close();
    onCancel();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-help`}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-xl bg-white p-4 text-gray-900 shadow-xl backdrop:bg-black/80 dark:bg-gray-800 dark:text-gray-100 sm:p-6"
    >
      <h2 id={`${id}-title`} className="text-lg font-medium">
        Beskär {label.toLowerCase()} profilbild
      </h2>
      <p id={`${id}-help`} className="mb-4 mt-1 text-sm text-gray-500 dark:text-gray-400">
        Dra bilden för att flytta den. Nyp eller använd reglaget för att zooma.
      </p>
      <div className="relative h-[min(45dvh,360px)] overflow-hidden rounded-lg bg-gray-950">
        {ready && (
          <Cropper
            image={source}
            crop={crop}
            zoom={zoom}
            aspect={1}
            objectFit="cover"
            maxZoom={3}
            onMediaLoaded={(media) => setLoaded(media.naturalWidth > 0 && media.naturalHeight > 0)}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={(_, pixels) => setArea(pixels)}
            cropperProps={{ 'aria-label': 'Flytta bildutsnitt med piltangenterna' }}
            mediaProps={{
              alt: 'Bild som beskärs',
              onError: () => {
                setLoaded(false);
                setArea(null);
                setError(
                  'Bilden kunde inte öppnas. Välj en bild i ett annat format, till exempel JPG eller PNG.',
                );
              },
            }}
          />
        )}
      </div>
      <label htmlFor={`${id}-zoom`} className="mt-4 block text-sm font-medium">
        Zoom
      </label>
      <input
        id={`${id}-zoom`}
        type="range"
        min="1"
        max="3"
        step="0.01"
        value={zoom}
        disabled={saving}
        onChange={(event) => setZoom(Number(event.target.value))}
        className="h-11 w-full accent-blue-500"
      />
      {error && (
        <p role="alert" className="mb-3 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <div className="mt-2 grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={cancel}
          className="min-h-[44px] rounded-lg border border-gray-300 px-3 text-sm font-medium hover:bg-gray-100 disabled:opacity-50 dark:border-gray-600 dark:hover:bg-gray-700"
        >
          Avbryt
        </button>
        <button
          type="button"
          disabled={!loaded || !area || saving}
          onClick={confirm}
          className="min-h-[44px] rounded-lg bg-blue-500 px-3 text-sm font-medium text-white hover:bg-blue-400 disabled:opacity-50"
        >
          {saving ? 'Beskär…' : 'Använd bilden'}
        </button>
      </div>
    </dialog>
  );
}
