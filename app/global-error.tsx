'use client';

import NextError from 'next/error';
import { useReportError } from '@/app/lib/use-report-error';

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useReportError(error);
  return (
    <html lang="sv">
      <body>
        <NextError statusCode={0} />
      </body>
    </html>
  );
}
