'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { ArrowsPointingOutIcon, ArrowUpTrayIcon, XMarkIcon } from '@heroicons/react/24/outline';

const CropDialog = dynamic(() => import('./crop-dialog'), {
  ssr: false,
  loading: () => <output className="mt-2 block text-xs">Laddar bildverktyg…</output>,
});

function preloadCropDialog() {
  // A speculative preload may fail offline; opening the editor can retry the import.
  void import('./crop-dialog').catch(() => {});
}

export default function ProfileImagePicker({
  name,
  label,
  currentImage,
}: {
  name: 'image_nice' | 'image_chaotic';
  label: string;
  currentImage: string | null;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<{ url: string; name: string } | null>(null);
  const [error, setError] = useState('');
  const [selection, setSelection] = useState<{ url: string; name: string } | null>(null);
  const image = selection?.url || currentImage || '/users/evil-rabbit.png';

  useEffect(() => {
    return () => {
      if (selection) URL.revokeObjectURL(selection.url);
    };
  }, [selection]);

  useEffect(() => {
    return () => {
      if (draft) URL.revokeObjectURL(draft.url);
    };
  }, [draft]);

  return (
    <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-600 dark:bg-gray-800">
      <h3 id={`${id}-title`} className="mb-3 text-sm font-medium">
        {label}
      </h3>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-label={`Visa ${label.toLowerCase()} profilbild i full storlek`}
        className="group relative block aspect-square w-full overflow-hidden rounded-lg bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 dark:bg-gray-900"
      >
        <Image
          src={image}
          alt={`${label} profilbild`}
          width={480}
          height={480}
          sizes="(max-width: 767px) 40vw, 240px"
          unoptimized={Boolean(selection)}
          className="h-full w-full object-cover transition-opacity group-hover:opacity-90"
        />
        <span className="absolute bottom-2 right-2 rounded-md bg-black/60 p-1.5 text-white">
          <ArrowsPointingOutIcon className="h-4 w-4" />
        </span>
      </button>
      <input
        ref={input}
        id={id}
        type="file"
        accept="image/*"
        className="peer sr-only"
        aria-describedby={`${id}-status`}
        onFocus={preloadCropDialog}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          setError('');
          if (!file) return;
          if (file.type && !file.type.startsWith('image/')) {
            setError('Välj en bildfil.');
            return;
          }
          setDraft({ url: URL.createObjectURL(file), name: file.name });
        }}
      />
      {/* Only a confirmed crop has a named input and can be submitted. */}
      <input ref={upload} name={name} type="file" hidden />
      <label
        htmlFor={id}
        onPointerDown={preloadCropDialog}
        className="mt-3 flex min-h-[44px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-gray-300 px-1 py-2 text-sm font-medium transition-colors hover:bg-gray-100 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-500 sm:gap-2 sm:px-2 dark:border-gray-600 dark:hover:bg-gray-700"
      >
        <ArrowUpTrayIcon className="h-4 w-4 shrink-0" />
        Ändra bild
      </label>
      <p
        id={`${id}-status`}
        aria-live="polite"
        className="mt-2 break-words text-xs text-gray-500 dark:text-gray-400"
      >
        {selection ? selection.name : 'Tryck på bilden för att förstora.'}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {draft && (
        <CropDialog
          key={draft.url}
          source={draft.url}
          filename={draft.name}
          label={label}
          onCancel={() => {
            setDraft(null);
            input.current?.focus();
          }}
          onConfirm={(file) => {
            const transfer = new DataTransfer();
            transfer.items.add(file);
            if (!upload.current) throw new Error('Missing upload input');
            upload.current.files = transfer.files;
            setSelection({ url: URL.createObjectURL(file), name: file.name });
            setDraft(null);
            input.current?.focus();
          }}
        />
      )}
      {selection && (
        <button
          type="button"
          className="mt-1 min-h-[44px] text-sm text-blue-600 underline underline-offset-4 dark:text-blue-400"
          onClick={() => {
            if (upload.current) upload.current.value = '';
            input.current?.focus();
            setSelection(null);
          }}
        >
          Ångra bildval
        </button>
      )}
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl rounded-xl bg-white p-3 text-gray-900 shadow-xl backdrop:bg-black/80 dark:bg-gray-800 dark:text-gray-100"
      >
        <div className="mb-3 flex items-center justify-between gap-4">
          <p className="text-sm font-medium">{label} profilbild</p>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Stäng bild"
            className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:bg-gray-700"
          >
            <XMarkIcon className="h-6 w-6" />
          </button>
        </div>
        {/* Keep the full-size image uncropped, including portrait photos. */}
        <Image
          src={image}
          alt={`${label} profilbild i full storlek`}
          width={1200}
          height={1200}
          sizes="(max-width: 767px) 100vw, 768px"
          unoptimized={Boolean(selection)}
          className="max-h-[70dvh] w-full rounded-lg object-contain"
        />
      </dialog>
    </div>
  );
}
