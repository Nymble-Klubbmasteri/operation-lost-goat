import { CurrencyDollarIcon } from '@heroicons/react/24/outline';
import { fetchBalanceByID, getFlipperCode, getNumStreckUser, getSkoldCode, getSwishNumber } from '@/app/lib/data';
import Link from 'next/link';
// wiiii

export default async function Flipper_kod({id, role}: { id: string, role: string}) {
 
    if (role === "Qnekt" || role === "Killing" || role === "Inaktiv" || role === "Utesluten") {
        return (
        <div>
        </div>
        );
    }
    
    let fk = await getFlipperCode();

    return (
        <div className="p-4 border border-gray-300 dark:border-gray-600 rounded-lg shadow-md bg-surface-light dark:bg-surface-dark text-text-light dark:text-text-dark w-full min-w-0 break-words text-center">
        <p className="text-sm font-medium text-gray-600 dark:text-gray-300">Kod till Flipper: </p>
        <p className="mt-2 text-xl font-bold tabular-nums">{fk?.value ? fk.value : "Saknas"}</p>
        </div>
    );
}
