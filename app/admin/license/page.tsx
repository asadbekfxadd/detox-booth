import { pageGuard } from "@/lib/guard";
import { prisma } from "@/lib/prisma";
import { createLicense, setLicenseStatus } from "./actions";

export const dynamic = "force-dynamic";

const STATUS: Record<string, { label: string; cls: string }> = {
  ACTIVE: { label: "Активна", cls: "bg-lime-100 text-green-900" },
  SUSPENDED: { label: "Приостановлена", cls: "bg-amber-100 text-amber-900" },
  REVOKED: { label: "Отозвана", cls: "bg-red-100 text-red-900" },
};

function fmt(d: Date | null) {
  return d ? new Date(d).toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
}

export default async function LicensePage({ searchParams }: { searchParams: Promise<{ ok?: string; key?: string }> }) {
  await pageGuard("license.manage");
  const sp = await searchParams;
  const isAuthority = !!process.env.LICENSE_PRIVATE_KEY;
  const rows = await prisma.license.findMany({ orderBy: { createdAt: "desc" } });
  const now = new Date();
  const defaultExpiry = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate()).toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Лицензии white-label</h1>
        <p className="mt-1 text-sm text-neutral-500">Ключи для копий системы у других заведений. Копия с отозванной или просроченной лицензией сама перестаёт работать.</p>
      </div>

      {!isAuthority && (
        <p className="rounded-lg bg-amber-100 px-4 py-2 text-sm text-amber-900">
          На этом сервере не задан <b>LICENSE_PRIVATE_KEY</b> — он не выдаёт подписанные токены. Выдавать ключи нужно на твоём центральном (authority) сервере.
        </p>
      )}
      {sp.ok === "created" && sp.key && (
        <p className="rounded-lg bg-lime-100 px-4 py-2 text-sm text-green-900">
          Ключ создан. Пропиши его клиенту в <b>LICENSE_KEY</b>: <code className="rounded bg-white px-2 py-0.5 font-mono">{sp.key}</code>
        </p>
      )}
      {sp.ok === "updated" && <p className="rounded-lg bg-lime-100 px-4 py-2 text-sm text-green-900">Статус обновлён</p>}

      <form action={createLicense} className="grid gap-3 rounded-2xl bg-white p-5 shadow-sm sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-neutral-700">Клиент</span>
          <input name="client" required placeholder="Кафе «Пример»" className="w-full rounded-lg border border-neutral-300 px-3 py-2" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium text-neutral-700">Срок до</span>
          <input name="expiresAt" type="date" required defaultValue={defaultExpiry} className="w-full rounded-lg border border-neutral-300 px-3 py-2" />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1 block font-medium text-neutral-700">Домены (через запятую или с новой строки)</span>
          <textarea name="domains" required rows={2} placeholder="graff.vitaminb.uz, booth2.example.uz" className="w-full rounded-lg border border-neutral-300 px-3 py-2" />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1 block font-medium text-neutral-700">Заметка (необязательно)</span>
          <input name="note" placeholder="Договор №, контакт" className="w-full rounded-lg border border-neutral-300 px-3 py-2" />
        </label>
        <div className="sm:col-span-2">
          <button className="rounded-xl bg-green-700 px-5 py-2 text-sm font-semibold text-white hover:bg-green-800">Выдать ключ</button>
        </div>
      </form>

      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-neutral-500"><th className="p-3">Ключ / клиент</th><th>Домены</th><th>Статус</th><th>Срок</th><th>На связи</th><th className="p-3" /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-neutral-500">Лицензий пока нет</td></tr>}
            {rows.map((l) => {
              const expired = l.expiresAt < new Date();
              return (
                <tr key={l.id} className="border-t border-neutral-100 align-top">
                  <td className="p-3"><div className="font-mono text-xs">{l.key}</div><div className="font-medium">{l.client}</div>{l.note && <div className="text-xs text-neutral-400">{l.note}</div>}</td>
                  <td className="text-xs text-neutral-600">{l.domains.join(", ")}</td>
                  <td><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[l.status]?.cls}`}>{STATUS[l.status]?.label}</span></td>
                  <td className={expired ? "text-red-700" : ""}>{fmt(l.expiresAt)}{expired && <div className="text-xs">истекла</div>}</td>
                  <td className="text-xs text-neutral-500">{fmt(l.lastSeenAt)}{l.lastSeenIp && <div className="text-neutral-400">{l.lastSeenIp}</div>}</td>
                  <td className="p-3">
                    <div className="flex flex-wrap justify-end gap-1">
                      {l.status !== "ACTIVE" && <StatusBtn id={l.id} status="ACTIVE" label="Включить" cls="text-green-800" />}
                      {l.status === "ACTIVE" && <StatusBtn id={l.id} status="SUSPENDED" label="Пауза" cls="text-amber-800" />}
                      {l.status !== "REVOKED" && <StatusBtn id={l.id} status="REVOKED" label="Отозвать" cls="text-red-700" />}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatusBtn({ id, status, label, cls }: { id: string; status: string; label: string; cls: string }) {
  return (
    <form action={setLicenseStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button className={`rounded-lg border border-neutral-200 px-2 py-1 text-xs font-medium hover:bg-neutral-50 ${cls}`}>{label}</button>
    </form>
  );
}
