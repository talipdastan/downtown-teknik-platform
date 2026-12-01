'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightCircle,
  BellRing,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  FileSignature,
  Package,
  Phone,
  ShieldAlert,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import { useDashboardAuth } from '@/core/DashboardContext';
import { formatDate, formatDateTime } from '@/core/constants';
import {
  canAccessDashboardPath,
  getVisibleWebModules,
} from '@/core/moduleRegistry';
import OsmangaziWeatherCard from '@/components/OsmangaziWeatherCard';
import {
  fetchHomeDashboardSummary,
  getActiveShiftMeta,
  resolveActiveShiftSlot,
  type ActiveShiftSlot,
} from '@/features/home/queries';

function getModuleVisual(key: string) {
  switch (key) {
    case 'energy':
      return {
        icon: Zap,
        iconBg: 'bg-turquoise-soft text-turquoise',
        dot: 'bg-emerald-500',
        linkText: 'Detaylı Analiz',
      };
    case 'work_tracking':
      return {
        icon: Wrench,
        iconBg: 'bg-navy-soft text-navy',
        dot: 'bg-rose-500',
        linkText: 'İş Emirlerine Git',
      };
    case 'maintenance':
      return {
        icon: CalendarClock,
        iconBg: 'bg-sky-50 text-sky-700',
        dot: 'bg-sky-500',
        linkText: 'Kontrol Listesi',
      };
    case 'inventory':
      return {
        icon: Package,
        iconBg: 'bg-amber-50 text-amber-700',
        dot: 'bg-amber-500',
        linkText: 'Stok Listesi',
      };
    case 'shifts':
      return {
        icon: BookOpen,
        iconBg: 'bg-indigo-50 text-indigo-700',
        dot: 'bg-emerald-500',
        linkText: 'Vardiya Çizelgesi',
      };
    case 'contracts':
      return {
        icon: FileSignature,
        iconBg: 'bg-violet-50 text-violet-700',
        dot: 'bg-violet-500',
        linkText: 'Sözleşmeleri İncele',
      };
    default:
      return {
        icon: Package,
        iconBg: 'bg-slate-100 text-slate-500',
        dot: 'bg-slate-400',
        linkText: 'Modülü Aç',
      };
  }
}

const BRANCH_LABELS: Record<string, string> = {
  electrical: 'ELEKTRİK',
  mechanical: 'MEKANİK / İNŞAAT',
  all: 'TEKNİK EKİP',
};

const SHIFT_TYPE_LABELS: Record<string, string> = {
  morning: 'Sabah (07:30 - 15:30)',
  evening: 'Akşam (15:30 - 23:30)',
  night: 'Gece (23:30 - 07:30)',
};

export default function HomePage() {
  const { profile, serverModules, loadingProfile } = useDashboardAuth();
  const [manualSlot, setManualSlot] = useState<ActiveShiftSlot | null>(null);

  const activeSlot = manualSlot ?? resolveActiveShiftSlot();
  const activeMeta = getActiveShiftMeta(activeSlot);

  const { data: summary } = useQuery({
    queryKey: ['home', 'dashboard-summary'],
    queryFn: fetchHomeDashboardSummary,
    staleTime: 60 * 1000,
    enabled: Boolean(profile?.id),
  });

  const visibleModules = useMemo(
    () => getVisibleWebModules(profile, serverModules),
    [profile, serverModules]
  );

  const serverModuleMap = useMemo(
    () => new Map(serverModules.map((m) => [m.key, m])),
    [serverModules]
  );

  const canSeeUsersCard = useMemo(
    () => canAccessDashboardPath(profile, '/admin/users', serverModules),
    [profile, serverModules]
  );

  const filteredOnShift = useMemo(() => {
    const all = summary?.todayShifts ?? [];
    if (activeSlot === 'morning') return all.filter((s) => s.shift_code === 'S');
    if (activeSlot === 'evening') return all.filter((s) => s.shift_code === 'A');
    return all.filter((s) => s.is_night_on_call);
  }, [summary, activeSlot]);

  const branchBreakdown = useMemo(() => {
    const elec = filteredOnShift.filter((s) => s.branch_group === 'electrical').length;
    const mech = filteredOnShift.filter((s) => s.branch_group !== 'electrical').length;
    return { elec, mech };
  }, [filteredOnShift]);

  const handover = summary?.latestHandover ?? null;
  const handoverRecipients = Array.isArray(handover?.target_recipients)
    ? handover.target_recipients
    : [];

  return (
    <div className="space-y-5">
      {/* 1. Bursa / Osmangazi Canlı Hava Durumu & Saha Alarmı */}
      <OsmangaziWeatherCard />

      {/* 2. 4 Sütunlu Canlı KPI Satırı (Stitch Technical Facilities Architecture) */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Link
          href="/work-tracking/tickets"
          className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-rose-300"
        >
          <div className="flex items-start justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              AÇIK ARIZALAR
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-black text-navy tabular-nums">
              {summary?.openTicketsCount ?? 0}
            </span>
            {(summary?.urgentTicketsCount ?? 0) > 0 && (
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-extrabold text-rose-700">
                {summary?.urgentTicketsCount} Acil Öncelikli
              </span>
            )}
          </div>
          <div className="mt-2 text-[11px] font-semibold text-slate-500 group-hover:text-navy">
            İş Takip &amp; Arıza Masası →
          </div>
        </Link>

        <Link
          href="/shifts"
          className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-sky-300"
        >
          <div className="flex items-start justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              VARDİYADAKİ EKİP
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-navy-soft text-navy">
              <Users className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-black text-navy tabular-nums">
              {filteredOnShift.length}
            </span>
            <span className="text-xs font-bold text-slate-500">Personel</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-[11px]">
            <span className="rounded-md bg-sky-50 px-2 py-0.5 font-bold text-sky-800">
              {activeMeta.label} ({activeMeta.hours})
            </span>
            <span className="font-semibold text-slate-500">
              {branchBreakdown.elec} Elk · {branchBreakdown.mech} Mek
            </span>
          </div>
        </Link>

        <Link
          href="/energy"
          className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-amber-300"
        >
          <div className="flex items-start justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              REAKTİF ENERJİ ALARMLARI
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <Zap className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-black text-navy tabular-nums">
              {summary?.reactiveAlertCount ?? 0}
            </span>
            <span className="text-xs font-bold text-slate-500">Sayaç (Son 24s)</span>
          </div>
          <div className="mt-2 text-[11px] font-semibold text-slate-500 group-hover:text-navy">
            Endüktif ≥ %20 · Kapasitif ≥ %15 →
          </div>
        </Link>

        <Link
          href="/inventory"
          className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-emerald-300"
        >
          <div className="flex items-start justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
              KRİTİK STOK ALTI
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-navy">
              <Package className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-black text-navy tabular-nums">
              {summary?.criticalStockCount ?? 0}
            </span>
            <span className="text-xs font-bold text-slate-500">
              / {summary?.totalStockCount ?? 0} Kalem
            </span>
          </div>
          <div className="mt-2 text-[11px] font-semibold text-slate-500 group-hover:text-navy">
            Teknik Depo &amp; Yedek Parça →
          </div>
        </Link>
      </div>

      {/* 3. Ana 2 Sütunlu Operasyon Alanı (Sol %67 Modüller + Vardiyadaki Ekip | Sağ %33 Son Vardiya Devri) */}
      <div className="grid gap-5 xl:grid-cols-12">
        {/* SOL SÜTUN */}
        <div className="space-y-5 xl:col-span-8">
          {/* Modül & Tesis Operasyonları */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="text-sm font-extrabold text-navy">
                Modül &amp; Tesis Operasyonları
              </div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                TÜM SERVİSLER SENKRON
              </span>
            </div>

            {!loadingProfile && visibleModules.length === 0 && !canSeeUsersCard ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
                <div className="flex items-start gap-3">
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                  <div>
                    <div className="font-extrabold">Henüz Aktif Modül Yetkiniz Bulunmuyor</div>
                    <p className="mt-1 text-xs leading-relaxed">
                      Hesabınız için tanımlı aktif bir operasyon modülü bulunamadı. Yetki tanımlaması
                      için Sistem Yöneticinizle iletişime geçiniz.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-3.5 sm:grid-cols-2">
                {visibleModules.map((mod) => {
                  const vis = getModuleVisual(mod.key);
                  const Icon = vis.icon;
                  const serverMod = serverModuleMap.get(mod.key);
                  const isComingSoon = serverMod
                    ? serverMod.is_coming_soon
                    : Boolean(mod.isComingSoon);
                  const isEnabled = serverMod ? serverMod.is_enabled : !mod.isComingSoon;

                  return (
                    <div
                      key={mod.key}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-navy/30 hover:shadow"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <div
                              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                                isComingSoon ? 'bg-slate-100 text-slate-400' : vis.iconBg
                              }`}
                            >
                              <Icon className="h-5 w-5" />
                            </div>
                            <div>
                              <h2
                                className={`text-sm font-extrabold ${
                                  isComingSoon ? 'text-slate-500' : 'text-navy'
                                }`}
                              >
                                {serverMod?.name || mod.name}
                              </h2>
                              <p className="line-clamp-1 text-[11px] text-slate-500">
                                {serverMod?.description || mod.description}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                              !isEnabled ? 'bg-rose-400' : isComingSoon ? 'bg-slate-300' : vis.dot
                            }`}
                          />
                        </div>
                      </div>
                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                        {isComingSoon ? (
                          <span className="text-[11px] font-semibold text-slate-400">
                            Yakında aktif
                          </span>
                        ) : (
                          <Link
                            href={mod.routePrefix}
                            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-turquoise hover:text-navy"
                          >
                            <span>{vis.linkText}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                })}

                {canSeeUsersCard && (
                  <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-navy/30 hover:shadow">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-soft text-navy">
                          <Users className="h-5 w-5" />
                        </div>
                        <div>
                          <h2 className="text-sm font-extrabold text-navy">
                            Personel &amp; Yetkiler
                          </h2>
                          <p className="line-clamp-1 text-[11px] text-slate-500">
                            Kullanıcı onayları, roller ve modül bazlı izin yönetimi
                          </p>
                        </div>
                      </div>
                      <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-navy" />
                    </div>
                    <div className="mt-4 border-t border-slate-100 pt-3">
                      <Link
                        href="/admin/users"
                        className="inline-flex items-center gap-1.5 text-xs font-extrabold text-turquoise hover:text-navy"
                      >
                        <span>Yönetime Git</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Şu An Vardiyadaki Personel Kartı */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                <h2 className="text-sm font-extrabold text-navy">
                  Şu An Vardiyadaki Personel ({activeMeta.hours})
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['morning', 'evening', 'night'] as ActiveShiftSlot[]).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setManualSlot(slot)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                      activeSlot === slot
                        ? 'bg-navy text-white'
                        : 'border border-slate-200 bg-canvas text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {slot === 'morning' ? 'Sabah' : slot === 'evening' ? 'Akşam' : 'Gece'}
                  </button>
                ))}
                <Link
                  href="/shifts"
                  className="ml-1 rounded-full bg-navy-soft px-2.5 py-1 text-[11px] font-extrabold text-navy hover:bg-navy hover:text-white"
                >
                  Aylık Liste →
                </Link>
              </div>
            </div>

            {filteredOnShift.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-canvas/60 p-5 text-center text-xs text-slate-500">
                Bu vardiya dilimi için bugün kayıtlı personel bulunmuyor.{' '}
                <Link href="/shifts" className="font-bold text-navy underline">
                  Vardiya Listesinden plan oluşturun.
                </Link>
              </div>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {filteredOnShift.map((person) => {
                  const cleanPhone = (person.phone ?? '').replace(/[^0-9+]/g, '');
                  return (
                    <div
                      key={person.staff_id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-canvas/50 p-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy text-sm font-extrabold text-white">
                          {person.full_name.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-extrabold text-navy">
                            {person.full_name}
                          </div>
                          <div className="truncate text-[11px] font-semibold text-slate-500">
                            {person.department}
                          </div>
                        </div>
                      </div>
                      {cleanPhone ? (
                        <a
                          href={`tel:${cleanPhone}`}
                          title={`${person.full_name} (${person.phone})`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-cyan-200 bg-turquoise-soft text-turquoise transition hover:bg-turquoise hover:text-white"
                        >
                          <Phone className="h-4 w-4" />
                        </a>
                      ) : (
                        <span
                          title="Telefon kayıtlı değil"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-300"
                        >
                          <Phone className="h-4 w-4" />
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* SAĞ SÜTUN: Son Vardiya Devir Notları */}
        <div className="space-y-4 xl:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-turquoise">
                RESMİ DİJİTAL TUTANAK
              </span>
              {handover && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                  {BRANCH_LABELS[handover.branch_group] ?? 'TEKNİK'}
                </span>
              )}
            </div>
            <h2 className="mt-1 text-base font-extrabold text-navy">
              Son Vardiya Devir Notları
            </h2>

            {!handover ? (
              <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-canvas/60 p-5 text-center text-xs text-slate-500">
                Henüz vardiya devir kaydı oluşturulmadı. İlk devri Vardiya Modülünden ilettiğinizde burada otomatik görünür.
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="rounded-xl bg-canvas p-3 text-xs text-slate-600">
                  <div className="font-extrabold text-navy">
                    {formatDate(handover.shift_date)} ·{' '}
                    {SHIFT_TYPE_LABELS[handover.shift_type] ?? handover.shift_type}
                  </div>
                  <div className="mt-0.5 text-[11px]">
                    Devreden: <strong>{handover.outgoing?.full_name ?? '-'}</strong> ·{' '}
                    {formatDateTime(handover.handed_over_at)}
                  </div>
                </div>

                {(handover.completed_work ||
                  (!handover.pending_work && !handover.important_notes && handover.summary_notes)) && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-slate-800">
                    <div className="mb-1 flex items-center gap-1.5 font-extrabold text-emerald-800">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Yapılan İşler
                    </div>
                    <p className="whitespace-pre-line leading-relaxed">
                      {handover.completed_work ?? handover.summary_notes}
                    </p>
                  </div>
                )}

                {handover.pending_work && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-slate-900">
                    <div className="mb-1 flex items-center gap-1.5 font-extrabold text-amber-900">
                      <ArrowRightCircle className="h-3.5 w-3.5" />
                      Devam Edilecek / Takip
                    </div>
                    <p className="whitespace-pre-line leading-relaxed">
                      {handover.pending_work}
                    </p>
                  </div>
                )}

                {handover.important_notes && (
                  <div className="rounded-xl border border-slate-200 bg-canvas p-2.5 text-xs text-slate-700">
                    <strong>Not:</strong> {handover.important_notes}
                  </div>
                )}

                {handoverRecipients.length > 0 && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-2.5 text-[11px]">
                    {(() => {
                      const reads = handover.shift_handover_reads ?? [];
                      const readSet = new Set(reads.map((rd) => rd.user_id));
                      const targets = handoverRecipients.filter((r) => Boolean(r.profile_id));
                      const readCount = targets.filter((r) => r.profile_id && readSet.has(r.profile_id)).length;
                      const allRead = targets.length > 0 && readCount >= targets.length;
                      return (
                        <>
                          <div className="mb-1 flex items-center justify-between gap-1 font-extrabold text-sky-900">
                            <span className="inline-flex items-center gap-1">
                              <BellRing className="h-3 w-3" />
                              Sonraki Vardiya:
                            </span>
                            <span className={allRead ? 'text-emerald-700' : 'text-slate-600'}>
                              {allRead
                                ? `✓✓ Okudu (${readCount}/${targets.length})`
                                : `Okundu ${readCount}/${targets.length}`}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {handoverRecipients.map((r, i) => {
                              const isRead = Boolean(r.profile_id && readSet.has(r.profile_id));
                              return (
                                <span
                                  key={i}
                                  className={`rounded-md px-2 py-0.5 font-bold ${
                                    isRead
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-white text-slate-700'
                                  }`}
                                >
                                  {isRead ? '✓ ' : '○ '}
                                  {r.full_name}
                                </span>
                              );
                            })}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}

            <div className="mt-4">
              <Link
                href="/shifts"
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-navy px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-navy-hover"
              >
                <BookOpen className="h-3.5 w-3.5" />
                VARDİYA NOTU EKLE / DÜZENLE
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
