import Link from "next/link";
import { newYearLine } from "@/lib/newyear";

/** Снег: чистый CSS, 26 хлопьев со своими размером, скоростью и сносом. Не мешает кликам, при «меньше движения» не рисуется. */
const FLAKES = Array.from({ length: 26 }, (_, i) => {
  const r = (n: number) => { const x = Math.sin((i + 1) * 9301 + n * 49297) * 233280; return x - Math.floor(x); };
  return { x: `${Math.round(r(1) * 100)}%`, s: `${4 + Math.round(r(2) * 5)}px`, d: `${9 + Math.round(r(3) * 9)}s`, w: `${-Math.round(r(4) * 18)}s`, dx: `${Math.round((r(5) - 0.5) * 120)}px` };
});

export function Snow() {
  return (
    <div aria-hidden className="ny-snow">
      {FLAKES.map((f, i) => <i key={i} style={{ "--x": f.x, "--s": f.s, "--d": f.d, "--w": f.w, "--dx": f.dx } as React.CSSProperties} />)}
    </div>
  );
}

/** Гирлянда под шапкой: лампочки четырёх цветов, мерцают по очереди */
export function Garland() {
  return (
    <ul aria-hidden className="ny-garland">
      {Array.from({ length: 64 }, (_, i) => <li key={i} />)}
    </ul>
  );
}

/** Полоса на главной: отсчёт до праздника и переход в меню */
export function NewYearBanner({ daysLeft }: { daysLeft: number | null }) {
  return (
    <section aria-label="Новый год" className="ny-banner">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4">
        <p className="script text-3xl leading-none text-white sm:text-4xl">
          <span aria-hidden>🎄 </span>{newYearLine(daysLeft)}
        </p>
        <p className="text-sm font-semibold text-white/85">Свежие соки, горячие чаи и сеты к праздничному столу</p>
        <Link href="/menu" className="btn btn-primary !px-5 !py-2.5 text-sm">Выбрать к празднику</Link>
      </div>
    </section>
  );
}
