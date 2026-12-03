"use server";
import { randomBytes } from "crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { currentSession } from "@/lib/session";
import { can } from "@/lib/rbac";
import { audit } from "@/lib/audit";
import { clientIp } from "@/lib/client-ip";
import type { LicenseStatus } from "@prisma/client";

async function requireOwner() {
  const s = await currentSession();
  if (!s || !can(s.user.role, "license.manage")) throw new Error("FORBIDDEN");
  return s.user;
}

/** Ключ вида VITB-XXXX-XXXX-XXXX (без похожих символов 0/O/1/I). */
function genKey() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const group = () => Array.from(randomBytes(4), (b) => abc[b % abc.length]).join("");
  return `VITB-${group()}-${group()}-${group()}`;
}

const createSchema = z.object({
  client: z.string().trim().min(1, "Укажите клиента"),
  domains: z.string().trim().min(1, "Укажите хотя бы один домен"),
  expiresAt: z.string().min(1, "Укажите срок"),
  note: z.string().trim().optional(),
});

export async function createLicense(formData: FormData) {
  const user = await requireOwner();
  const p = createSchema.parse({
    client: formData.get("client"),
    domains: formData.get("domains"),
    expiresAt: formData.get("expiresAt"),
    note: formData.get("note") || undefined,
  });

  const domains = p.domains
    .split(/[\s,]+/)
    .map((d) => d.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
    .filter(Boolean);
  if (domains.length === 0) throw new Error("Укажите хотя бы один домен");

  const key = genKey();
  const lic = await prisma.license.create({
    data: { key, client: p.client, domains, expiresAt: new Date(p.expiresAt), note: p.note ?? null },
  });
  await audit({ userId: user.id, action: "LICENSE_CREATE", entity: "License", entityId: lic.id, newValue: { key, client: p.client, domains }, ip: await clientIp().catch(() => undefined) });

  revalidatePath("/admin/license");
  redirect(`/admin/license?ok=created&key=${key}`);
}

export async function setLicenseStatus(formData: FormData) {
  const user = await requireOwner();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as LicenseStatus;
  if (!id || !["ACTIVE", "SUSPENDED", "REVOKED"].includes(status)) throw new Error("Некорректные данные");

  const before = await prisma.license.findUnique({ where: { id } });
  await prisma.license.update({ where: { id }, data: { status } });
  await audit({ userId: user.id, action: "LICENSE_STATUS", entity: "License", entityId: id, oldValue: { status: before?.status }, newValue: { status }, ip: await clientIp().catch(() => undefined) });

  revalidatePath("/admin/license");
  redirect("/admin/license?ok=updated");
}
