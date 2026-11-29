import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { getSiteLocation } from "@/lib/site";
import { CartButton } from "@/components/site/CartButton";
import { LocationSelect } from "@/components/site/LocationSelect";
import { Logo } from "@/components/site/Logo";
import { Marquee } from "@/components/site/Marquee";
import { ContactMap } from "@/components/site/ContactMap";
import { Icon } from "@/components/site/Icon";
import { getBrand } from "@/services/brand";
import { isDarkSite } from "@/lib/brand-config";
import { listCategories } from "@/services/catalog";
import { bookingConfig } from "@/services/reservations";
import { getMixSizes } from "@/services/mix";
import { getCurrentTable } from "@/lib/site-table";
import { leaveTableAction } from "./actions";
import { MandarinLoader } from "@/components/site/mandarin/MandarinLoader";
import { TelegramApp } from "@/components/site/TelegramApp";
import { TelegramWelcome } from "@/components/site/TelegramWelcome";
import { AutoLocate } from "@/components/site/AutoLocate";
import { canLocateVisitor } from "@/lib/site-locate";
import { Garland, Snow } from "@/components/site/NewYear";
import { getNewYear } from "@/services/newyear";

export const dynamic = "force-dynamic";

const navLink = "rounded-full px-3.5 py-1.5 text-[15px] font-bold text-forest/80 transition-colors hover:bg-sand hover:text-forest";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [{ locations, current, chosen }, table, brand, cats, booking, mixSizes, ny, deals] = await Promise.all([getSiteLocation(), getCurrentTable(), getBrand(), listCategories(), bookingConfig(), getMixSizes(), getNewYear(), Promise.all([prisma.promotion.count({ where: { isActive: true, onSite: true } }), prisma.happyHour.count({ where: { isActive: true } })]).then(([a, b]) => a + b > 0)]);
  return (
    <div className={`site flex min-h-screen flex-col${isDarkSite(brand) ? " site-neon" : ""}${brand.homeStyle === "cinema" ? " site-cinema" : ""}${ny.on ? " site-ny" : ""}`}>
      {ny.on && <Snow />}
      <TelegramApp />
      <TelegramWelcome currentId={current?.id ?? null} />
      <header className="sticky top-0 z-30 border-b border-forest/10 bg-cream">
        {brand.ticker.length > 0 && <Marquee items={brand.ticker} className="bg-forest-deep py-2 text-white" />}
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
          <Link href="/" className="group" aria-label={`${brand.name} — на главную`}><Logo brand={brand} /></Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Основная навигация">
            <Link href="/menu" className={navLink}>Меню</Link>
            {mixSizes.length > 0 && <Link href="/mix" className={navLink}>Свой микс</Link>}
            {deals && <Link href="/promo" className={navLink}>Акции</Link>}
            {booking.enabled && <Link href="/book" className={navLink}>Бронь стола</Link>}
            <Link href="/locations" className={navLink}>Точки</Link>
            <Link href="/orders" className={navLink}>Мои заказы</Link>
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <LocationSelect locations={locations.map((l) => ({ id: l.id, name: l.name }))} current={current?.id ?? null} locatable={!table && canLocateVisitor(locations)} />
            <CartButton />
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 pb-2 md:hidden" aria-label="Разделы">
          <Link href="/menu" className={`${navLink} whitespace-nowrap`}>Меню</Link>
          {mixSizes.length > 0 && <Link href="/mix" className={`${navLink} whitespace-nowrap`}>Свой микс</Link>}
          {deals && <Link href="/promo" className={`${navLink} whitespace-nowrap`}>Акции</Link>}
          {booking.enabled && <Link href="/book" className={`${navLink} whitespace-nowrap`}>Бронь стола</Link>}
          <Link href="/locations" className={`${navLink} whitespace-nowrap`}>Точки</Link>
          <Link href="/orders" className={`${navLink} whitespace-nowrap`}>Мои заказы</Link>
        </nav>
        {ny.on && <Garland />}
      </header>
      {!table && <AutoLocate enabled={!chosen && canLocateVisitor(locations)} />}
      {table && (
        <div className="border-b border-forest/10 bg-sand">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 text-sm">
            <p className="font-bold text-forest-deep">Вы за столом №{table.number}. Заказ принесём к столу.</p>
            <div className="flex items-center gap-3">
              <Link href="/table" className="font-bold text-orange-deep underline underline-offset-4">Мой счёт</Link>
              <form action={leaveTableAction}><button className="text-forest/60 underline underline-offset-4 hover:text-forest">Это не мой стол</button></form>
            </div>
          </div>
        </div>
      )}
      <main className="flex-1">{children}</main>
      {!table && <ContactMap location={current} brand={brand} />}
      <footer className="defer overflow-hidden bg-forest-deep text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 pb-6 pt-12 sm:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Logo brand={brand} light />
            {brand.tagline && <p className="script mt-4 text-3xl text-orange">{brand.tagline}</p>}
            {brand.footerText && <p className="mt-2 max-w-xs text-sm text-white/70">{brand.footerText}</p>}
          </div>
          <div className="text-sm">
            <p className="mb-3 font-extrabold text-orange">Меню</p>
            <ul className="space-y-1.5 text-white/75">
              <li><Link href="/menu" className="hover:text-white">Всё меню</Link></li>
              {cats.slice(0, 5).map((c) => <li key={c.id}><Link href={`/menu?category=${c.slug}`} className="hover:text-white">{c.name}</Link></li>)}
              <li><Link href="/orders" className="hover:text-white">Мои заказы</Link></li>
            </ul>
          </div>
          <div className="text-sm">
            <p className="mb-3 font-extrabold text-orange">Точки</p>
            <ul className="space-y-1.5 text-white/75">
              {locations.length === 0 && <li>Скоро откроемся</li>}
              {locations.map((l) => <li key={l.id}>{l.name}{l.address ? `, ${l.address}` : ""}</li>)}
            </ul>
          </div>
        </div>
        <p aria-hidden className="display select-none whitespace-nowrap text-center text-[clamp(2.4rem,15vw,13rem)] font-black leading-[0.85] text-orange/15">{brand.name.toUpperCase()}</p>
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-white/60">
            <span>© {brand.name}{brand.descriptor ? `, ${brand.descriptor}` : ""}{ny.on ? " · С наступающим Новым годом! ❄" : ""}</span>
            {brand.instagram && <a href={`https://www.instagram.com/${brand.instagram}/`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 hover:text-white"><Icon name="instagram" size={16} />@{brand.instagram}</a>}
            <Link href="/login" className="hover:text-white">Вход для сотрудников</Link>
          </div>
        </div>
      </footer>
      {brand.assistant && <MandarinLoader />}
    </div>
  );
}
