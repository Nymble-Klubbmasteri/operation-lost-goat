import NKMLogo from '@/app/ui/acme-logo';
import LoginForm from '@/app/ui/login-form';
import { Metadata } from 'next';
import { auth } from '@/auth';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
  title: 'Login',
};

export default async function LoginPage() {
  if (await auth()) redirect('/dashboard');

  return (
    <main className="flex items-center justify-center bg-background-light text-text-light md:h-screen dark:bg-background-dark dark:text-text-dark">
      <div className="relative mx-auto flex w-full max-w-[400px] flex-col space-y-2.5 p-4 md:-mt-32">
        <div className="flex h-20 w-full items-end rounded-lg bg-blue-500 p-3 md:h-36 dark:bg-blue-600">
          <div className="w-32 text-white md:w-36">
            <NKMLogo />
          </div>
        </div>
        <LoginForm />
      </div>
    </main>
  );
}
