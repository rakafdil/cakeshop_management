import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CalendarDays, ChevronRight, Clock, LogOut, Megaphone, Plus, RotateCcw, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AppShell, Badge, Button, Card, Chip, Field, SectionTitle, Sheet, inputCls, meta } from "@/components/app-shell";
import { useCreateLaborRate, useLaborRates } from "@/hooks/use-labor-rates";
import { contentStatusLabel, dateFmt, rupiah } from "@/lib/db/labels";
import { nowIso, today, uid } from "@/lib/db/logic";
import { logout, mutate, resetDb, useDb } from "@/lib/db/store";
import type { ContentStatus, UserRole } from "@/lib/db/types";

export const Route = createFileRoute("/more")({
  head: () => meta("Lainnya — Cakeshop Manager", "Pelanggan, konten marketing, alat, tarif, dan pengguna."),
  component: More,
});

type SheetKind = null | "customer" | "content" | "labor" | "user";

function More() {
  const db = useDb();
  const nav = useNavigate();
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const open = (k: SheetKind, init: Record<string, string> = {}) => { setForm(init); setSheet(k); };
  const close = () => setSheet(null);
  const req = (...keys: string[]) => keys.every((k) => (form[k] ?? "").trim());

  const laborRatesQuery = useLaborRates({ page: 1, pageSize: 20 });
  const createLaborRate = useCreateLaborRate();
  const currentRatePerHour = useMemo(() => {
    const rates = laborRatesQuery.data?.data ?? [];
    const sorted = [...rates].sort((a, b) => {
      const byDate = String(b.effectiveDate ?? "").localeCompare(String(a.effectiveDate ?? ""));
      if (byDate !== 0) return byDate;
      return String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? ""));
    });
    const n = Number(sorted[0]?.ratePerHour);
    return Number.isFinite(n) ? n : 0;
  }, [laborRatesQuery.data]);

  return (
    <AppShell title="Lainnya">
      {(user) => {
        const isAdmin = user.role === "admin";
        return (
          <div className="pb-4">
            <Card className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-accent font-display text-lg font-semibold text-accent-foreground">{user.name.charAt(0)}</div>
              <div className="flex-1"><p className="font-semibold">{user.name}</p><p className="text-xs text-muted-foreground">{user.email} · {isAdmin ? "Pemilik" : "Pegawai"}</p></div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await logout();
                  } catch {
                    // tetap bersihkan sesi lokal meski API logout gagal
                  } finally {
                    nav({ to: "/login", replace: true });
                  }
                }}
                className="inline-flex cursor-pointer items-center justify-center rounded-full border p-2.5 hover:bg-muted"
                aria-label="Keluar"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </Card>

            <Link to="/calendar" className="mt-4 flex items-center gap-3 rounded-lg border p-4"><CalendarDays className="h-5 w-5 text-accent" /><span className="flex-1 font-semibold">Kalender bisnis</span><ChevronRight className="h-4 w-4" /></Link>

            <SectionTitle action={<button onClick={() => open("customer")} className="flex items-center gap-1 text-sm font-medium text-accent"><Plus className="h-4 w-4" />Tambah</button>}>
              <span className="flex items-center gap-2"><Users className="h-4 w-4" />Pelanggan</span>
            </SectionTitle>
            <Card className="divide-y p-0">
              {db.customer.map((c) => {
                const orders = db.customerOrder.filter((o) => o.customerId === c.id);
                return (
                  <Link key={c.id} to="/customers/$id" params={{ id: c.id }} className="flex items-center gap-3 p-3.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary font-display font-semibold">{c.name.charAt(0)}</div>
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{c.name}</p><p className="text-xs text-muted-foreground">{c.phone ?? c.email ?? "-"}</p></div>
                    <span className="text-xs text-muted-foreground">{orders.length} pesanan</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </Link>
                );
              })}
            </Card>

            {isAdmin && (
              <>
                <SectionTitle action={<button onClick={() => open("content", { platform: "Instagram", date: today() })} className="flex items-center gap-1 text-sm font-medium text-accent"><Plus className="h-4 w-4" />Tambah</button>}>
                  <span className="flex items-center gap-2"><Megaphone className="h-4 w-4" />Rencana konten</span>
                </SectionTitle>
                <div className="space-y-2.5">
                  {[...db.content].sort((a, b) => (a.scheduledDate ?? "").localeCompare(b.scheduledDate ?? "")).map((c) => (
                    <Card key={c.id} className="flex gap-3">
                      <div className="w-12 shrink-0 text-center"><p className="font-display text-xl font-semibold">{dateFmt(c.scheduledDate, { day: "numeric" })}</p><p className="text-[11px] text-muted-foreground">{dateFmt(c.scheduledDate, { month: "short" })}</p></div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{c.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{c.platform}</p>
                        <div className="mt-2 flex gap-1.5">
                          {(["planned", "posted", "skipped"] as ContentStatus[]).map((s) => (
                            <button key={s} onClick={() => mutate((d) => { d.content.find((x) => x.id === c.id)!.status = s; })}
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${c.status === s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{contentStatusLabel[s]}</button>
                          ))}
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>

                <SectionTitle>Pengaturan produksi</SectionTitle>
                <Card className="p-0">
                  <button
                    onClick={() => open("labor", { rate: currentRatePerHour ? String(currentRatePerHour) : "", date: today() })}
                    className="flex w-full items-center gap-3 p-4 text-left"
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold">Tarif tenaga kerja</p>
                      <p className="text-xs text-muted-foreground">Dipakai untuk kalkulasi HPP resep</p>
                    </div>
                    <span className="text-sm font-semibold text-accent">
                      {laborRatesQuery.isLoading ? "..." : `${rupiah(currentRatePerHour)}/jam`}
                    </span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </button>
                </Card>

                <SectionTitle action={<button onClick={() => open("user", { role: "staff" })} className="flex items-center gap-1 text-sm font-medium text-accent"><Plus className="h-4 w-4" />Tambah</button>}>Pengguna</SectionTitle>
                <Card className="divide-y p-0">
                  {db.user.map((u) => (
                    <div key={u.id} className="flex items-center gap-3 p-3.5 text-sm">
                      <div className="flex-1"><p className="font-medium">{u.name}</p><p className="text-xs text-muted-foreground">{u.email}</p></div>
                      <Badge tone={u.role === "admin" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}>{u.role === "admin" ? "Pemilik" : "Pegawai"}</Badge>
                      {u.id !== user.id && (
                        <button onClick={() => mutate((d) => { const x = d.user.find((y) => y.id === u.id)!; x.isActive = !x.isActive; })} className={`text-xs font-medium ${u.isActive ? "text-destructive" : "text-success"}`}>{u.isActive ? "Nonaktifkan" : "Aktifkan"}</button>
                      )}
                    </div>
                  ))}
                </Card>

                <button onClick={() => { if (confirm("Kembalikan semua data ke data contoh awal?")) { resetDb(); toast.success("Data direset"); } }} className="mt-8 flex w-full items-center justify-center gap-2 text-sm text-muted-foreground">
                  <RotateCcw className="h-4 w-4" />Reset data contoh
                </button>
              </>
            )}

            <Sheet open={sheet === "customer"} onClose={close} title="Pelanggan baru">
              <div className="space-y-3">
                <input className={inputCls} placeholder="Nama *" value={form["name"] ?? ""} onChange={(e) => set("name", e.target.value)} />
                <input className={inputCls} placeholder="No. HP" value={form["phone"] ?? ""} onChange={(e) => set("phone", e.target.value)} />
                <input className={inputCls} placeholder="Email" value={form["email"] ?? ""} onChange={(e) => set("email", e.target.value)} />
                <textarea className={inputCls} placeholder="Alamat" rows={2} value={form["address"] ?? ""} onChange={(e) => set("address", e.target.value)} />
                <Button className="w-full" onClick={() => {
                  if (!req("name")) { toast.error("Nama wajib diisi"); return; }
                  mutate((d) => { d.customer.push({ id: uid("c"), name: form["name"]!.trim(), phone: form["phone"] || null, email: form["email"] || null, address: form["address"] || null, createdAt: nowIso() }); });
                  toast.success("Pelanggan ditambahkan"); close();
                }}>Simpan</Button>
              </div>
            </Sheet>

            <Sheet open={sheet === "content"} onClose={close} title="Konten baru">
              <div className="space-y-3">
                <input className={inputCls} placeholder="Judul *" value={form["title"] ?? ""} onChange={(e) => set("title", e.target.value)} />
                <textarea className={inputCls} placeholder="Isi / brief konten *" rows={3} value={form["content"] ?? ""} onChange={(e) => set("content", e.target.value)} />
                <div className="flex flex-wrap gap-2">{["Instagram", "TikTok", "WhatsApp", "Facebook"].map((p) => <Chip key={p} active={form["platform"] === p} onClick={() => set("platform", p)}>{p}</Chip>)}</div>
                <Field label="Jadwal"><input type="date" className={inputCls} value={form["date"] ?? ""} onChange={(e) => set("date", e.target.value)} /></Field>
                <Button className="w-full" onClick={() => {
                  if (!req("title", "content", "platform")) { toast.error("Lengkapi judul, isi, dan platform"); return; }
                  mutate((d) => { d.content.push({ id: uid("ct"), title: form["title"]!, content: form["content"]!, platform: form["platform"]!, status: "planned", scheduledDate: form["date"] || null, createdAt: nowIso() }); });
                  toast.success("Konten dijadwalkan"); close();
                }}>Simpan</Button>
              </div>
            </Sheet>

            <Sheet open={sheet === "labor"} onClose={close} title="Tarif tenaga kerja">
              <div className="space-y-3">
                <Field label="Tarif per jam">
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">Rp</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      className={`${inputCls} pl-10 pr-14 tabular-nums`}
                      value={form["rate"] ? Number(form["rate"]).toLocaleString("id-ID") : ""}
                      onChange={(e) => set("rate", e.target.value.replace(/\D/g, ""))}
                      placeholder="0"
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">/jam</span>
                  </div>
                </Field>
                <Field label="Berlaku mulai">
                  <input type="date" className={inputCls} value={form["date"] ?? ""} onChange={(e) => set("date", e.target.value)} />
                </Field>
                <Button className="w-full" disabled={createLaborRate.isPending} onClick={async () => {
                  const rate = Number(form["rate"]);
                  if (!(rate >= 0) || !form["date"]) { toast.error("Lengkapi tarif"); return; }
                  try {
                    await createLaborRate.mutateAsync({ ratePerHour: String(rate), effectiveDate: form["date"]! });
                    toast.success("Tarif disimpan");
                    close();
                  } catch (e) {
                    toast.error((e as Error).message);
                  }
                }}>{createLaborRate.isPending ? "Menyimpan..." : "Simpan"}</Button>
              </div>
            </Sheet>

            <Sheet open={sheet === "user"} onClose={close} title="Pengguna baru">
              <div className="space-y-3">
                <input className={inputCls} placeholder="Nama *" value={form["name"] ?? ""} onChange={(e) => set("name", e.target.value)} />
                <input className={inputCls} type="email" placeholder="Email *" value={form["email"] ?? ""} onChange={(e) => set("email", e.target.value)} />
                <input className={inputCls} placeholder="Kata sandi *" value={form["password"] ?? ""} onChange={(e) => set("password", e.target.value)} />
                <div className="flex gap-2">{(["staff", "admin"] as UserRole[]).map((r) => <Chip key={r} active={form["role"] === r} onClick={() => set("role", r)}>{r === "admin" ? "Pemilik" : "Pegawai"}</Chip>)}</div>
                <Button className="w-full" onClick={() => {
                  if (!req("name", "email", "password")) { toast.error("Lengkapi data"); return; }
                  try {
                    mutate((d) => {
                      if (d.user.some((u) => u.email.toLowerCase() === form["email"]!.toLowerCase())) throw new Error("Email sudah dipakai");
                      d.user.push({ id: uid("u"), name: form["name"]!, email: form["email"]!, password: form["password"]!, role: (form["role"] as UserRole) ?? "staff", isActive: true, createdAt: nowIso() });
                    });
                    toast.success("Pengguna ditambahkan"); close();
                  } catch (e) { toast.error((e as Error).message); }
                }}>Simpan</Button>
              </div>
            </Sheet>
          </div>
        );
      }}
    </AppShell>
  );
}
