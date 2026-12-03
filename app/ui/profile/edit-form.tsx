'use client';

import { UserForm } from '@/app/lib/definitions';
import {
  UserCircleIcon,
  EnvelopeIcon,
  LockClosedIcon,
  HandThumbUpIcon,
  HandThumbDownIcon,
  LifebuoyIcon,
} from '@heroicons/react/24/outline';
import { Button } from '@/app/ui/button';
import { updateProfile } from '@/app/lib/actions';
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import ProfileImagePicker, { type PhotoSelection } from './image-picker';

type PhotoField = 'image_nice' | 'image_chaotic';

export default function EditProfileForm({ user }: { user: UserForm }) {
  const initialState = { message: '', errors: {} };
  const updateUserWithId = updateProfile.bind(null, user.id);
  const [state, dispatch, pending] = useActionState<
    Awaited<ReturnType<typeof updateProfile>>,
    FormData
  >(updateUserWithId, initialState);
  const [photos, setPhotos] = useState<Partial<Record<PhotoField, PhotoSelection>>>({});
  const passwordInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.saved) {
      setPhotos({});
      if (passwordInput.current) passwordInput.current.value = '';
    }
  }, [state]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    for (const [field, selection] of Object.entries(photos)) {
      if (selection) formData.set(field, selection.file);
    }
    startTransition(() => dispatch(formData));
  }

  return (
    <>
      <form action={dispatch} onSubmit={submit} aria-busy={pending}>
        <fieldset
          disabled={pending}
          className="min-w-0 rounded-md bg-surface-light p-4 md:p-6 dark:bg-surface-dark"
        >
          {/* User Name */}
          <div className="mb-4">
            <label htmlFor="name" className="mb-2 block text-sm font-medium">
              Namn
            </label>
            <div className="relative mt-2 rounded-md">
              <div className="relative">
                <input
                  id="name"
                  name="name"
                  type="text"
                  defaultValue={user.name}
                  placeholder="Ange namn..."
                  className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                />
                <UserCircleIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-text-light dark:text-text-dark dark:peer-focus:text-text-dark" />
              </div>
            </div>
          </div>

          {/* User Nickname */}
          <div className="mb-4">
            <label htmlFor="nickname" className="mb-2 block text-sm font-medium">
              Smeknamn
            </label>
            <div className="relative mt-2 rounded-md">
              <div className="relative">
                <input
                  id="nickname"
                  name="nickname"
                  type="text"
                  defaultValue={user.nickname}
                  placeholder="Ange smeknamn..."
                  className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                />
                <UserCircleIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-text-light dark:text-text-dark dark:peer-focus:text-text-dark" />
              </div>
            </div>
          </div>

          {/* User Email */}
          <div className="mb-4">
            <label htmlFor="email" className="mb-2 block text-sm font-medium">
              Email
            </label>
            <div className="relative mt-2 rounded-md">
              <div className="relative">
                <input
                  id="email"
                  name="email"
                  type="text"
                  defaultValue={user.email}
                  placeholder="Ange email..."
                  className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                />
                <EnvelopeIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-text-light dark:text-text-dark dark:peer-focus:text-text-dark" />
              </div>
            </div>
          </div>

          {/* User Password */}
          <div className="mb-4">
            <label htmlFor="password" className="mb-2 block text-sm font-medium">
              Lösenord
            </label>
            <div className="relative mt-2 rounded-md">
              <div className="relative">
                <input
                  ref={passwordInput}
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Ange nytt lösenord..."
                  className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                  aria-describedby="password-error"
                  minLength={6}
                />
                <LockClosedIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 dark:text-text-dark" />
              </div>
            </div>
          </div>

          {/* User Likes */}
          <div className="mb-4">
            <label htmlFor="likes" className="mb-2 block text-sm font-medium">
              Gillar:
            </label>
            <div className="relative mt-2 rounded-md">
              <div className="relative">
                <input
                  id="likes"
                  name="likes"
                  type="text"
                  defaultValue={user.likes}
                  placeholder="Vad gillar du?"
                  className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                />
                <HandThumbUpIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-text-light dark:text-text-dark dark:peer-focus:text-text-dark" />
              </div>
            </div>
          </div>

          {/* User DisLikes */}
          <div className="mb-4">
            <label htmlFor="dislikes" className="mb-2 block text-sm font-medium">
              Ogillar:
            </label>
            <div className="relative mt-2 rounded-md">
              <div className="relative">
                <input
                  id="dislikes"
                  name="dislikes"
                  type="text"
                  defaultValue={user.dislikes}
                  placeholder="Vad ogillar du?"
                  className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                />
                <HandThumbDownIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-text-light dark:text-text-dark dark:peer-focus:text-text-dark" />
              </div>
            </div>
          </div>

          {/* User Food Pref */}
          <div className="mb-4">
            <label htmlFor="food_pref" className="mb-2 block text-sm font-medium">
              Speckost
            </label>
            <div className="relative mt-2 rounded-md">
              <div className="relative">
                <input
                  id="food_pref"
                  name="food_pref"
                  type="text"
                  defaultValue={user.food_pref}
                  placeholder="Ange matpreferenser... e.g. vegan"
                  className="peer block w-full rounded-md border border-gray-200 bg-white py-2 pl-10 text-sm text-gray-900 outline-2 placeholder:text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 dark:placeholder:text-gray-400"
                />
                <LifebuoyIcon className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-gray-500 peer-focus:text-gray-900 dark:text-gray-400 dark:peer-focus:text-gray-100" />
              </div>
            </div>
          </div>

          <fieldset className="mt-6 min-w-0">
            <legend className="mb-3 text-sm font-medium">Dina profilbilder</legend>
            <div className="grid max-w-lg grid-cols-2 gap-3 sm:gap-4">
              <ProfileImagePicker
                label="Fin"
                currentImage={user.image_nice_url}
                selection={photos.image_nice}
                onSelectionChange={(selection) =>
                  setPhotos((current) => ({ ...current, image_nice: selection }))
                }
              />
              <ProfileImagePicker
                label="Kaotisk"
                currentImage={user.image_chaotic_url}
                selection={photos.image_chaotic}
                onSelectionChange={(selection) =>
                  setPhotos((current) => ({ ...current, image_chaotic: selection }))
                }
              />
            </div>
            <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
              Nya bilder sparas när du trycker på Spara ändringar.
            </p>
          </fieldset>
        </fieldset>
        <div className="mt-6 flex justify-end gap-4">
          <Button
            type="submit"
            disabled={pending}
            className="min-h-[44px] justify-center disabled:opacity-50 max-sm:w-full"
          >
            {pending ? 'Sparar…' : 'Spara ändringar'}
          </Button>
        </div>
      </form>
      {!pending && state.message && (
        <p
          role={state.saved ? 'status' : 'alert'}
          className={`mt-4 rounded-md border p-3 text-sm ${
            state.saved
              ? 'border-green-300 bg-green-100 text-green-800'
              : 'border-red-300 bg-red-100 text-red-800'
          }`}
        >
          {state.message}
        </p>
      )}
    </>
  );
}
