import type { Metadata } from "next";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Сервис приостановлен", robots: { index: false, follow: false } };

export default function LicenseInvalidPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f3ea] p-6">
      <div className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-2xl">⛔</div>
        <h1 className="text-xl font-bold text-neutral-900">Сервис приостановлен</h1>
        <p className="mt-3 text-sm leading-relaxed text-neutral-600">
          Лицензия на эту копию недействительна, приостановлена или истекла. Работа системы остановлена.
        </p>
        <p className="mt-4 text-sm text-neutral-600">
          Для возобновления свяжитесь с поставщиком:
          <br />
          <a href="https://instagram.com/vitaminb.uz" className="font-semibold text-green-800 underline">@vitaminb.uz</a>
        </p>
      </div>
    </main>
  );
}
