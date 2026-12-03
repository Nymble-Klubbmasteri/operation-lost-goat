'use client';

import { useState } from 'react';
import { DisplayUser } from '@/app/lib/definitions';
import Image from 'next/image';
import placeholder_image from '@/public/users/tjacknollan_2.jpg';

function MemberCard({ member }: { member: DisplayUser }) {
  const [flipped, setFlipped] = useState(false);
  const [alternate, setAlternate] = useState({ requested: false, ready: false, error: false });
  const showAlternate = flipped && alternate.ready;
  const loading = flipped && !alternate.ready;

  return (
    <div className="overflow-hidden rounded-lg bg-surface-light shadow-md transition-all duration-300 dark:bg-surface-dark">
      <button
        type="button"
        onClick={() => {
          setFlipped((value) => !value);
          setAlternate((value) => ({ ...value, requested: true, error: false }));
        }}
        className="focus:ring-primary/60 relative aspect-square w-full cursor-pointer overflow-hidden focus:outline-none focus:ring-2"
        aria-pressed={flipped}
        aria-busy={loading}
        aria-label={`${flipped ? 'Visa fin bild för' : 'Visa kaotisk bild för'} ${member.name}`}
      >
        <Image
          src={member.image_nice_url || placeholder_image}
          alt={member.name}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${showAlternate ? 'opacity-0' : 'opacity-100'}`}
        />
        {alternate.requested && (
          <Image
            src={member.image_chaotic_url || placeholder_image}
            alt={`${member.name} (alternate)`}
            fill
            loading="eager"
            sizes="(max-width: 640px) 100vw, (max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${showAlternate ? 'opacity-100' : 'opacity-0'}`}
            onLoad={() => setAlternate((value) => ({ ...value, ready: true }))}
            onError={() => {
              setFlipped(false);
              setAlternate({ requested: false, ready: false, error: true });
            }}
          />
        )}
        {(loading || alternate.error) && (
          <output className="absolute inset-x-2 bottom-2 rounded-md bg-black/70 p-2 text-xs text-white">
            {alternate.error
              ? 'Bilden kunde inte laddas. Tryck för att försöka igen.'
              : 'Laddar bild…'}
          </output>
        )}
      </button>
      <div className="p-4 text-center">
        {flipped ? (
          <>
            <h2 className="mb-2 text-lg font-semibold">{member.nickname || member.name}</h2>
            <p className="text-sm text-text-light dark:text-text-dark">
              Gillar: {member.likes || 'Öl & Fernet'}
            </p>
            <p className="text-sm text-text-light dark:text-text-dark">
              Ogillar: {member.dislikes || 'Kommando Bajs'}
            </p>
          </>
        ) : (
          <>
            <h2 className="mb-2 text-lg font-semibold">{member.name}</h2>
            <p className="text-sm text-text-light dark:text-text-dark">
              {member.title || member.role}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export default function MemberGallery({ members }: { members: DisplayUser[] }) {
  if (members.length === 0) {
    return <p className="py-8 text-center">Inga medlemmar att visa.</p>;
  }
  const sortedMembers = ['WraQ', 'Qnekt'].includes(members[0].role)
    ? [...members].sort((a, b) => a.name.localeCompare(b.name))
    : members;

  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
      {sortedMembers.map((member) => (
        <MemberCard key={member.name} member={member} />
      ))}
    </div>
  );
}
