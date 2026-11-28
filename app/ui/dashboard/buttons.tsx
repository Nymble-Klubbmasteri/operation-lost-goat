'use client';
import { strecka } from '@/app/lib/actions';
import can from '@/app/icons/favicon-96x96.png'
import Image from 'next/image';
import { useRef, useState } from 'react';
import { useSession } from 'next-auth/react';

export function Strecka({ id, role }: { id: string, role: string }) {
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [amount, setAmount] = useState(1); // Default amount 
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  const { data: session } = useSession();
  const userId = id ?? session?.user?.id;
  const userRole = role ?? session?.user?.role;


  if (!userId || !userRole) {
    return <div>Session expired. Ladda om sidan för att fortsätta.</div>;
  }

  const handleStrecka = async (formData: FormData) => {
    // Lock synchronously, before React renders the disabled controls.
    if (submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    setError(null);

    try {
      await strecka(userId, Number(formData.get('amount')));
      setShowConfirmation(false);
      setAmount(1);
    } catch {
      setError('Kunde inte spara streckningen. Ladda om sidan och kontrollera ditt saldo innan du försöker igen.');
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  if (role === "Killing" || role === "Inaktiv" || role === "Utesluten") {
    return (
      <div>
        Du får tyvärr inte strecka. Skill Issue
      </div>
    )
  }

  const handleButtonClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (submitting.current) return;
    setError(null);
    setShowConfirmation(true);
  };

  const handleCancel = () => {
    setAmount(1);
    setShowConfirmation(false);
  };

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseInt(e.target.value);
    // Ensure amount is between 0 and 1000
    setAmount(Math.max(0, Math.min(1000, value)));
  };

  return (
    <>
      <button
        onClick={handleButtonClick}
        disabled={isSubmitting}
        className='flex h-16 items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 w-full justify-center disabled:opacity-50 disabled:cursor-not-allowed'
      >
        <Image
          src={can}
          className="mr-2 h-10 w-10 sm:h-[60px] sm:w-[60px]"
          width={60}
          height={60}
          alt=''
        />
        <span className="mr-4 text-lg text-center">Strecka</span>
        <Image
          src={can}
          className="mr-2 h-10 w-10 sm:h-[60px] sm:w-[60px]"
          width={60}
          height={60}
          alt=''
        />
      </button>

      {/* Confirmation Modal with Form */}
      {showConfirmation && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <fieldset disabled={isSubmitting} className="bg-surface-light dark:bg-surface-dark p-6 rounded-lg shadow-lg max-h-[calc(100dvh-2rem)] w-full min-w-0 max-w-sm overflow-y-auto">
            <h3 className="text-lg font-bold mb-4">Bekräfta streckning</h3>

            {error && <p role="alert" className="mb-4 text-red-600 dark:text-red-400">{error}</p>}

            <form action={handleStrecka} aria-busy={isSubmitting}>
              <div className="mb-4">
                <label htmlFor="amount" className="block text-sm font-medium text-text-light dark:text-text-dark mb-1">
                  Antal streck:
                </label>
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => setAmount(prev => Math.max(0, prev - 1))}
                    className="px-3 py-1 bg-gray-200 dark:bg-gray-700 rounded-l-md"
                  >
                    -
                  </button>
                  <input
                    id="amount"
                    name="amount"
                    aria-describedby="seven-pack-hint"
                    type="number"
                    max="1000"
                    placeholder='0'
                    value={amount}
                    onChange={handleAmountChange}
                    className="w-16 text-black text-center border-t border-b border-gray-300 dark:border-gray-600 py-1"
                  />
                  <button
                    type="button"
                    onClick={() => setAmount(prev => Math.min(1000, prev + 1))}
                    className="px-3 py-1 bg-gray-200 dark:bg-gray-700 rounded-r-md"
                  >
                    +
                  </button>
                </div>
                <p id="seven-pack-hint" className="mt-2 text-sm">Ange 777 för ett 7-pack: 7 streck för 100 kr.</p>
              </div>

              <p className="mb-6">
                {amount === 777
                  ? 'Är du säker på att du vill köpa ett 7-pack: 7 streck för 100 kr?'
                  : `Är du säker på att du vill strecka ${amount} gång(er)?`}
              </p>

              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-text-light dark:text-text-dark hover:bg-gray-100 dark:hover:bg-gray-600"
                >
                  Avbryt
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? 'Sparar...' : 'Bekräfta'}
                </button>
              </div>
            </form>
          </fieldset>
        </div>
      )}
    </>
  );
}
