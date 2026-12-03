'use client';
import { strecka } from '@/app/lib/streck-actions';
import can from '@/app/icons/favicon-96x96.png';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

type Receipt = { id: string; test?: { amount: number; balance: number; purchaseMs: number } };

export function Strecka({
  role,
  testPurchaseAction,
}: {
  role: string;
  testPurchaseAction?: (amount: number, id: string) => Promise<Receipt>;
}) {
  const router = useRouter();
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [amount, setAmount] = useState<number | ''>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [retry, setRetry] = useState(false);
  const submitting = useRef(false);
  const pending = useRef<{ id: string; amount: number } | null>(null);

  const handleStrecka = async (formData: FormData) => {
    // Lock synchronously, before React renders the disabled controls.
    if (submitting.current) return;
    const requestedAmount = pending.current?.amount ?? Number(formData.get('amount'));
    if (!Number.isInteger(requestedAmount) || requestedAmount < 1 || requestedAmount > 1000) {
      setError('Ange ett heltal mellan 1 och 1000.');
      return;
    }
    submitting.current = true;
    setIsSubmitting(true);
    setError(null);

    try {
      const purchase = pending.current ?? { id: crypto.randomUUID(), amount: requestedAmount };
      pending.current = purchase;
      const receipt: Receipt = testPurchaseAction
        ? await testPurchaseAction(purchase.amount, purchase.id)
        : await strecka(purchase.amount, purchase.id);
      if (receipt.id !== purchase.id) throw new Error('Unexpected purchase receipt');
      pending.current = null;
      setRetry(false);
      setShowConfirmation(false);
      setAmount(1);
      setConfirmation(
        receipt.test
          ? `Test klart. ${receipt.test.amount} kr drogs från testkontot på ${receipt.test.purchaseMs} ms. Testsaldo efter köp: ${receipt.test.balance} kr.`
          : 'Streckningen sparades.',
      );
    } catch {
      setRetry(Boolean(pending.current));
      setError(
        testPurchaseAction
          ? 'Testet kunde inte bekräftas. Försök igen.'
          : 'Kunde inte bekräfta köpet. Försök igen med samma köp.',
      );
      return;
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
    if (!testPurchaseAction) router.refresh();
  };

  if (role === 'Killing' || role === 'Inaktiv' || role === 'Utesluten') {
    return <div>Din roll har inte behörighet att strecka.</div>;
  }

  const handleButtonClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (submitting.current) return;
    setConfirmation(null);
    if (!pending.current) setError(null);
    setShowConfirmation(true);
  };

  const closeConfirmation = () => {
    if (!pending.current) setAmount(1);
    setShowConfirmation(false);
  };

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setAmount(value === '' ? '' : Number(value));
  };

  return (
    <>
      <button
        onClick={handleButtonClick}
        disabled={isSubmitting}
        className="flex h-16 w-full items-center justify-center gap-3 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Image
          src={can}
          className="h-10 w-10 sm:h-[60px] sm:w-[60px]"
          width={60}
          height={60}
          alt=""
        />
        <span className="text-center text-lg">
          {testPurchaseAction ? 'Teststrecka' : 'Strecka'}
        </span>
        <Image
          src={can}
          className="h-10 w-10 sm:h-[60px] sm:w-[60px]"
          width={60}
          height={60}
          alt=""
        />
      </button>

      {confirmation && <output className="block text-center text-sm">{confirmation}</output>}

      {/* Confirmation Modal with Form */}
      {showConfirmation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <fieldset
            disabled={isSubmitting}
            className="max-h-[calc(100dvh-2rem)] w-full min-w-0 max-w-sm overflow-y-auto rounded-lg bg-surface-light p-6 shadow-lg dark:bg-surface-dark"
          >
            <h3 className="mb-4 text-lg font-bold">
              {testPurchaseAction ? 'Bekräfta test' : 'Bekräfta streckning'}
            </h3>

            {error && (
              <p role="alert" className="mb-4 text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <form action={handleStrecka} aria-busy={isSubmitting}>
              <div className="mb-4">
                <label
                  htmlFor="amount"
                  className="mb-1 block text-sm font-medium text-text-light dark:text-text-dark"
                >
                  Antal streck:
                </label>
                <div className="flex items-center">
                  <button
                    type="button"
                    aria-label="Minska antal streck"
                    disabled={retry}
                    onClick={() =>
                      setAmount((prev) => Math.max(1, Math.min(1000, Math.trunc(prev || 1) - 1)))
                    }
                    className="min-h-[44px] min-w-[44px] rounded-l-md bg-gray-200 px-3 py-2 text-gray-900 hover:bg-gray-300 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-600"
                  >
                    -
                  </button>
                  <input
                    id="amount"
                    name="amount"
                    type="number"
                    min="1"
                    max="1000"
                    step="1"
                    required
                    readOnly={retry}
                    inputMode="numeric"
                    placeholder="1"
                    value={amount}
                    onChange={handleAmountChange}
                    className="h-11 w-20 border-b border-t border-gray-300 py-1 text-center text-base text-black dark:border-gray-600"
                  />
                  <button
                    type="button"
                    aria-label="Öka antal streck"
                    disabled={retry}
                    onClick={() =>
                      setAmount((prev) => Math.max(1, Math.min(1000, Math.trunc(prev || 0) + 1)))
                    }
                    className="min-h-[44px] min-w-[44px] rounded-r-md bg-gray-200 px-3 py-2 text-gray-900 hover:bg-gray-300 dark:bg-gray-800 dark:text-gray-100 dark:hover:bg-gray-600"
                  >
                    +
                  </button>
                </div>
              </div>

              <p className="mb-6">
                {amount === ''
                  ? 'Ange antal streck för att fortsätta.'
                  : testPurchaseAction
                    ? `Testa ${amount === 777 ? 7 : amount} streck på testkontot?`
                    : `Är du säker på att du vill strecka ${amount === 777 ? 7 : amount} gång(er)?`}
              </p>

              <div className="flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={closeConfirmation}
                  className="min-h-[44px] rounded-md border border-gray-300 px-4 py-2 text-text-light hover:bg-gray-100 dark:border-gray-600 dark:text-text-dark dark:hover:bg-gray-600"
                >
                  {retry ? 'Stäng' : 'Avbryt'}
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] rounded-md bg-blue-600 px-4 py-2 text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting ? 'Sparar...' : retry ? 'Försök igen' : 'Bekräfta'}
                </button>
              </div>
            </form>
          </fieldset>
        </div>
      )}
    </>
  );
}
