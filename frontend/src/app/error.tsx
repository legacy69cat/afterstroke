"use client";

import { Button, ErrorState } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="state-page">
      <ErrorState title="Что-то пошло не так" description="Данные не потеряны. Попробуйте повторить запрос." />
      <Button onClick={reset}>Повторить</Button>
    </main>
  );
}
