'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Download,
  Moon,
  Phone,
  Plus,
  Printer,
  Save,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { useDashboardAuth } from '@/core/DashboardContext';
import {
  analyzeShiftCoverage,
  generateMonthlyShiftPlan,
  getMonthDaysMeta,
  SHIFT_CODE_CYCLE,
  SHIFT_CODE_LABELS,
  WEEKDAY_OPTIONS,
  type BranchGroup,
  type ShiftCode,
  type ShiftScheduleEntry,
  type ShiftStaffMember,
} from './shiftGenerator';
import {
  deactivateShiftStaffMember,
  fetchMonthShiftSchedules,
  fetchShiftStaff,
  saveMonthShiftSchedules,
  upsertShiftStaffMember,
} from './queries';

const CELL_STYLES: Record<ShiftCode, string> = {
  S: 'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100',
  A: 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100',
  HT: 'bg-emerald-100 text-emerald-900 border-emerald-300 font-extrabold hover:bg-emerald-200',
  YI: 'bg-violet-100 text-violet-900 border-violet-300 font-bold hover:bg-violet-200',
  R: 'bg-rose-100 text-rose-900 border-rose-300 font-bold hover:bg-rose-200',
};

function getInitialMonthValue(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getPreviousMonth(year: number, month: number): { year: number; month: number } {
  if (month === 1) return { year: year - 1, month: 12 };
  return { year, month: month - 1 };
}

export default function ShiftRosterPlanner() {
  const { profile } = useDashboardAuth();
  const queryClient = useQueryClient();

  const isAdmin = profile?.role === 'system_admin';
  const canManage =
    isAdmin ||
    profile?.role === 'technical_manager' ||
    profile?.role === 'team_lead';

  const [monthValue, setMonthValue] = useState<string>(getInitialMonthValue);
  const [year, month] = useMemo(() => {
    const [y, m] = monthValue.split('-').map(Number);
    return [y || new Date().getFullYear(), m || new Date().getMonth() + 1];
  }, [monthValue]);

  const prev = useMemo(() => getPreviousMonth(year, month), [year, month]);
  const daysMeta = useMemo(() => getMonthDaysMeta(year, month), [year, month]);

  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [draftEntries, setDraftEntries] = useState<ShiftScheduleEntry[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Personel ekleme formu
  const [newName, setNewName] = useState('');
  const [newDept, setNewDept] = useState('MEKANİK');
  const [newBranch, setNewBranch] = useState<BranchGroup>('mechanical');
  const [newPhone, setNewPhone] = useState('');
  const [newDayOff, setNewDayOff] = useState<number>(0);
  const [newInitialShift, setNewInitialShift] = useState<'S' | 'A'>('S');
  const [newNightEligible, setNewNightEligible] = useState(false);
  const [savingStaffId, setSavingStaffId] = useState<string | null>(null);
  const [addingStaff, setAddingStaff] = useState(false);

  // Yerel düzenlenebilir personel kopyası (izin günü/telefon/isim değişiklikleri için)
  const [editableStaff, setEditableStaff] = useState<ShiftStaffMember[]>([]);

  const { data: staffList = [], isLoading: loadingStaff } = useQuery({
    queryKey: ['cmms', 'shift_staff'],
    queryFn: fetchShiftStaff,
  });

  const { data: savedSchedules = [], isLoading: loadingSchedules } = useQuery({
    queryKey: ['cmms', 'shift_schedules', year, month],
    queryFn: () => fetchMonthShiftSchedules(year, month),
  });

  const { data: prevSchedules = [] } = useQuery({
    queryKey: ['cmms', 'shift_schedules', prev.year, prev.month],
    queryFn: () => fetchMonthShiftSchedules(prev.year, prev.month),
  });

  useEffect(() => {
    setEditableStaff(staffList);
  }, [staffList]);

  useEffect(() => {
    setDraftEntries(savedSchedules);
    setHasUnsavedChanges(false);
  }, [savedSchedules, year, month]);

  const entryMap = useMemo(() => {
    const map = new Map<string, ShiftScheduleEntry>();
    for (const e of draftEntries) {
      map.set(`${e.staff_id}__${e.shift_date}`, e);
    }
    return map;
  }, [draftEntries]);

  const coverageWarnings = useMemo(() => {
    if (draftEntries.length === 0) return [];
    return analyzeShiftCoverage({
      year,
      month,
      staff: editableStaff,
      entries: draftEntries,
    });
  }, [year, month, editableStaff, draftEntries]);

  function updateLocalStaffField<K extends keyof ShiftStaffMember>(
    id: string,
    key: K,
    value: ShiftStaffMember[K]
  ) {
    setEditableStaff((prevList) =>
      prevList.map((item) => (item.id === id ? { ...item, [key]: value } : item))
    );
  }

  async function handleSaveStaffRow(member: ShiftStaffMember) {
    if (!canManage) return;
    setSavingStaffId(member.id);
    setMsg(null);
    try {
      await upsertShiftStaffMember(member);
      await queryClient.invalidateQueries({ queryKey: ['cmms', 'shift_staff'] });
      setMsg({ type: 'ok', text: `${member.full_name} vardiya ayarları kaydedildi.` });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Personel kaydedilemedi.',
      });
    } finally {
      setSavingStaffId(null);
    }
  }

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage || !newName.trim()) return;
    setAddingStaff(true);
    setMsg(null);
    try {
      const nextSort =
        editableStaff.reduce((acc, s) => Math.max(acc, s.sort_order), 0) + 10;
      const nextNightOrder = newNightEligible
        ? editableStaff.filter((s) => s.is_night_on_call_eligible).length + 1
        : 0;
      await upsertShiftStaffMember({
        full_name: newName.trim().toUpperCase(),
        department: newDept.trim().toUpperCase() || 'MEKANİK',
        branch_group: newBranch,
        phone: newPhone.trim() || null,
        day_off_weekday: newDayOff,
        initial_shift: newInitialShift,
        is_night_on_call_eligible: newNightEligible,
        night_on_call_order: nextNightOrder,
        sort_order: nextSort,
        is_active: true,
      });
      setNewName('');
      setNewPhone('');
      await queryClient.invalidateQueries({ queryKey: ['cmms', 'shift_staff'] });
      setMsg({ type: 'ok', text: 'Yeni personel vardiya kadrosuna eklendi.' });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Personel eklenemedi.',
      });
    } finally {
      setAddingStaff(false);
    }
  }

  async function handleDeactivateStaff(member: ShiftStaffMember) {
    if (!canManage) return;
    if (!window.confirm(`${member.full_name} vardiya listesinden çıkarılsın mı?`)) return;
    setMsg(null);
    try {
      await deactivateShiftStaffMember(member.id);
      await queryClient.invalidateQueries({ queryKey: ['cmms', 'shift_staff'] });
      setMsg({ type: 'ok', text: `${member.full_name} vardiya listesinden çıkarıldı.` });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'İşlem başarısız.',
      });
    }
  }

  function handleAutoGenerate(usePrevMonthContinuation: boolean) {
    if (editableStaff.length === 0) {
      setMsg({ type: 'err', text: 'Önce en az bir personel tanımlamalısınız.' });
      return;
    }
    const generated = generateMonthlyShiftPlan({
      year,
      month,
      staff: editableStaff,
      prevMonthEntries: prevSchedules,
      usePrevMonthContinuation,
    });
    setDraftEntries(generated);
    setHasUnsavedChanges(true);
    setMsg({
      type: 'ok',
      text: `${monthValue} ayı için otomatik vardiya planı oluşturuldu. Onaylamak için "Vardiya Listesini Kaydet" butonuna basın.`,
    });
  }

  function handleCycleCell(staffId: string, shiftDate: string) {
    if (!canManage) return;
    const key = `${staffId}__${shiftDate}`;
    const existing = entryMap.get(key);
    const currentCode: ShiftCode = existing?.shift_code ?? 'S';
    const nextCode =
      SHIFT_CODE_CYCLE[(SHIFT_CODE_CYCLE.indexOf(currentCode) + 1) % SHIFT_CODE_CYCLE.length];

    setDraftEntries((prevEntries) => {
      const idx = prevEntries.findIndex(
        (e) => e.staff_id === staffId && e.shift_date === shiftDate
      );
      const updated: ShiftScheduleEntry = {
        staff_id: staffId,
        shift_date: shiftDate,
        shift_code: nextCode,
        is_night_on_call: existing?.is_night_on_call ?? false,
        notes: existing?.notes ?? null,
      };
      if (idx >= 0) {
        const copy = [...prevEntries];
        copy[idx] = updated;
        return copy;
      }
      return [...prevEntries, updated];
    });
    setHasUnsavedChanges(true);
  }

  async function handleSaveSchedule() {
    if (!canManage || draftEntries.length === 0) return;
    setSavingSchedule(true);
    setMsg(null);
    try {
      // Önce personel izin günü ayarlarında değişiklik varsa onları da kaydet
      for (const member of editableStaff) {
        const original = staffList.find((s) => s.id === member.id);
        if (
          original &&
          (original.full_name !== member.full_name ||
            original.department !== member.department ||
            original.branch_group !== member.branch_group ||
            (original.phone ?? '') !== (member.phone ?? '') ||
            original.day_off_weekday !== member.day_off_weekday ||
            original.initial_shift !== member.initial_shift ||
            original.is_night_on_call_eligible !== member.is_night_on_call_eligible)
        ) {
          await upsertShiftStaffMember(member);
        }
      }
      await saveMonthShiftSchedules(draftEntries, profile?.id ?? null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['cmms', 'shift_staff'] }),
        queryClient.invalidateQueries({ queryKey: ['cmms', 'shift_schedules', year, month] }),
      ]);
      setHasUnsavedChanges(false);
      setMsg({
        type: 'ok',
        text: `${monthValue} aylık vardiya listesi kaydedildi. Android ana ekrandaki vardiyadaki personel listesi otomatik güncellendi.`,
      });
    } catch (err) {
      setMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Vardiya listesi kaydedilemedi.',
      });
    } finally {
      setSavingSchedule(false);
    }
  }

  function handleExportCsv() {
    const header = [
      'Personel',
      'Bölüm',
      'Telefon',
      ...daysMeta.map((d) => `${d.day} ${d.weekdayShort}`),
      'Sabah(S)',
      'Akşam(A)',
      'HT',
    ];
    const lines = [header.join(';')];
    for (const m of editableStaff) {
      let sCount = 0;
      let aCount = 0;
      let htCount = 0;
      const cells = daysMeta.map((d) => {
        const code = entryMap.get(`${m.id}__${d.date}`)?.shift_code ?? '';
        if (code === 'S') sCount += 1;
        else if (code === 'A') aCount += 1;
        else if (code === 'HT') htCount += 1;
        return code;
      });
      lines.push(
        [m.full_name, m.department, m.phone ?? '', ...cells, sCount, aCount, htCount].join(';')
      );
    }
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vardiya-listesi-${monthValue}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {msg && (
        <div
          className={`rounded-xl border p-3 text-sm font-medium ${
            msg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* BÖLÜM 1: PERSONEL KADROSU VE HAFTALIK İZİN GÜNÜ AYARLARI */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-navy">
              <Users className="h-4 w-4" />
              1. Personel Listesi & Haftalık İzin Günü (HT) Seçimi
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Her personelin haftalık izin gününü, başlangıç vardiyasını ve mobil arama için telefon numarasını buradan belirleyin.
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          {loadingStaff ? (
            <div className="py-6 text-center text-sm text-slate-400">Personel listesi yükleniyor...</div>
          ) : (
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase text-slate-500">
                  <th className="py-2 pr-2">Personel Adı</th>
                  <th className="py-2 px-2">Bölüm / Branş</th>
                  <th className="py-2 px-2">Grup</th>
                  <th className="py-2 px-2">Telefon</th>
                  <th className="py-2 px-2">Haftalık İzin (HT)</th>
                  <th className="py-2 px-2">Başlangıç</th>
                  <th className="py-2 px-2 text-center">Gece Nöbeti</th>
                  {canManage && <th className="py-2 pl-2 text-right">İşlem</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {editableStaff.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="py-2 pr-2">
                      <input
                        type="text"
                        disabled={!canManage}
                        value={m.full_name}
                        onChange={(e) => updateLocalStaffField(m.id, 'full_name', e.target.value)}
                        className="w-full min-w-[150px] rounded-lg border border-slate-200 bg-canvas px-2.5 py-1.5 text-xs font-bold text-navy disabled:bg-transparent disabled:border-transparent"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="text"
                        disabled={!canManage}
                        value={m.department}
                        onChange={(e) => updateLocalStaffField(m.id, 'department', e.target.value)}
                        className="w-full min-w-[125px] rounded-lg border border-slate-200 bg-canvas px-2.5 py-1.5 text-xs disabled:bg-transparent disabled:border-transparent"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <select
                        disabled={!canManage}
                        value={m.branch_group}
                        onChange={(e) =>
                          updateLocalStaffField(m.id, 'branch_group', e.target.value as BranchGroup)
                        }
                        className="rounded-lg border border-slate-200 bg-canvas px-2 py-1.5 text-xs disabled:bg-transparent disabled:border-transparent"
                      >
                        <option value="mechanical">Mekanik / İnşaat</option>
                        <option value="electrical">Elektrik</option>
                        <option value="other">Diğer</option>
                      </select>
                    </td>
                    <td className="py-2 px-2">
                      <div className="flex items-center gap-1">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <input
                          type="tel"
                          disabled={!canManage}
                          placeholder="05xx xxx xx xx"
                          value={m.phone ?? ''}
                          onChange={(e) => updateLocalStaffField(m.id, 'phone', e.target.value)}
                          className="w-full min-w-[120px] rounded-lg border border-slate-200 bg-canvas px-2 py-1.5 text-xs disabled:bg-transparent disabled:border-transparent"
                        />
                      </div>
                    </td>
                    <td className="py-2 px-2">
                      <select
                        disabled={!canManage}
                        value={m.day_off_weekday}
                        onChange={(e) =>
                          updateLocalStaffField(m.id, 'day_off_weekday', Number(e.target.value))
                        }
                        className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-bold text-emerald-900 disabled:opacity-75"
                      >
                        {WEEKDAY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-2">
                      <select
                        disabled={!canManage}
                        value={m.initial_shift}
                        onChange={(e) =>
                          updateLocalStaffField(m.id, 'initial_shift', e.target.value as 'S' | 'A')
                        }
                        className="rounded-lg border border-slate-200 bg-canvas px-2 py-1.5 text-xs font-semibold"
                      >
                        <option value="S">Sabah (S)</option>
                        <option value="A">Akşam (A)</option>
                      </select>
                    </td>
                    <td className="py-2 px-2 text-center">
                      <input
                        type="checkbox"
                        disabled={!canManage}
                        checked={m.is_night_on_call_eligible}
                        onChange={(e) =>
                          updateLocalStaffField(m.id, 'is_night_on_call_eligible', e.target.checked)
                        }
                        className="h-4 w-4 accent-navy"
                        title="Haftalık gece nöbetine dahil"
                      />
                    </td>
                    {canManage && (
                      <td className="py-2 pl-2 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={savingStaffId === m.id}
                            onClick={() => handleSaveStaffRow(m)}
                            className="rounded-lg bg-navy/10 px-2.5 py-1.5 text-[11px] font-bold text-navy hover:bg-navy hover:text-white disabled:opacity-50"
                            title="Personel ayarını kaydet"
                          >
                            {savingStaffId === m.id ? '...' : 'Kaydet'}
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeactivateStaff(m)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Listeden çıkar (Yalnızca Admin)"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Yeni Personel Ekleme Satırı */}
        {canManage && (
          <form
            onSubmit={handleAddStaff}
            className="mt-4 grid gap-2 rounded-xl border border-dashed border-slate-300 bg-canvas/60 p-3 sm:grid-cols-6"
          >
            <input
              type="text"
              required
              placeholder="Yeni Personel Adı Soyadı"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs sm:col-span-2"
            />
            <input
              type="text"
              placeholder="Bölüm (örn: ELEKTRİK)"
              value={newDept}
              onChange={(e) => setNewDept(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <input
              type="tel"
              placeholder="Telefon (05xx...)"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
            />
            <select
              value={newDayOff}
              onChange={(e) => setNewDayOff(Number(e.target.value))}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
            >
              {WEEKDAY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  İzin: {opt.label}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <select
                value={newBranch}
                onChange={(e) => {
                  const val = e.target.value as BranchGroup;
                  setNewBranch(val);
                  if (val === 'electrical') setNewNightEligible(true);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
              >
                <option value="mechanical">Mek/İnş</option>
                <option value="electrical">Elektrik</option>
                <option value="other">Diğer</option>
              </select>
              <button
                type="submit"
                disabled={addingStaff}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-navy px-3 py-1.5 text-xs font-bold text-white hover:bg-navy-hover disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Ekle
              </button>
            </div>
          </form>
        )}
      </div>

      {/* BÖLÜM 2: AYLIK VARDİYA LİSTESİ & OTOMATİK PLANLAYICI */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-navy">
              <CalendarDays className="h-4 w-4" />
              2. Aylık Vardiya Listesi
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Ay seçip otomatik plan oluşturun; hücrelere tıklayarak yıllık izin (`YI`), rapor (`R`) veya vardiya (`S`/`A`/`HT`) düzenleyin.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <input
              type="month"
              value={monthValue}
              onChange={(e) => setMonthValue(e.target.value)}
              className="rounded-xl border border-slate-200 bg-canvas px-3 py-2 text-xs font-bold text-navy"
            />
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => handleAutoGenerate(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-700"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Otomatik Aylık Plan Oluştur
                </button>
                <button
                  type="button"
                  disabled={savingSchedule || draftEntries.length === 0}
                  onClick={handleSaveSchedule}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-3.5 py-2 text-xs font-bold text-white hover:bg-navy-hover disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingSchedule
                    ? 'Kaydediliyor...'
                    : hasUnsavedChanges
                    ? 'Vardiya Listesini Kaydet *'
                    : 'Vardiya Listesini Kaydet'}
                </button>
              </>
            )}
            <button
              type="button"
              disabled={draftEntries.length === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Yazdır
            </button>
          </div>
        </div>

        {/* Kapsam Kontrol Özeti */}
        {draftEntries.length > 0 && (
          <div className="mt-3">
            {coverageWarnings.length === 0 ? (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                Tüm günlerde hem Sabah (S) hem Akşam (A) vardiyasında Mekanik ve Elektrik kapsamı tam.
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <div className="flex items-center gap-1.5 font-extrabold">
                  <AlertTriangle className="h-4 w-4" />
                  Boş Vardiya Uyarısı ({coverageWarnings.length} vardiya slotu):
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {coverageWarnings.slice(0, 12).map((w, i) => (
                    <span
                      key={i}
                      className="rounded-md bg-white px-2 py-0.5 font-semibold text-amber-900"
                    >
                      {w.day} {w.weekdayShort} ({w.branch === 'mechanical' ? 'Mek' : 'Elk'} {w.shift})
                    </span>
                  ))}
                  {coverageWarnings.length > 12 && (
                    <span className="font-semibold">+{coverageWarnings.length - 12} daha</span>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Aylık Matris Tablosu */}
        <div className="mt-4 overflow-x-auto">
          {loadingSchedules ? (
            <div className="py-8 text-center text-sm text-slate-400">Vardiya listesi yükleniyor...</div>
          ) : draftEntries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-canvas/50 p-8 text-center text-sm text-slate-500">
              Bu ay için kayıtlı vardiya listesi yok. Yukarıdan{' '}
              <strong>&ldquo;Otomatik Aylık Plan Oluştur&rdquo;</strong> butonuna basarak seçtiğiniz izin günlerine göre anında oluşturabilirsiniz.
            </div>
          ) : (
            <table className="w-full border-collapse text-center text-[11px]">
              <thead>
                <tr className="bg-slate-50 text-slate-600">
                  <th className="sticky left-0 z-10 border border-slate-200 bg-slate-50 px-2.5 py-2 text-left font-extrabold text-navy">
                    Personel / Bölüm
                  </th>
                  {daysMeta.map((d) => (
                    <th
                      key={d.date}
                      className={`min-w-[34px] border border-slate-200 px-1 py-1.5 font-bold ${
                        d.isWeekend ? 'bg-amber-50/70 text-amber-900' : ''
                      }`}
                    >
                      <div>{d.day}</div>
                      <div className="text-[9px] font-semibold opacity-75">{d.weekdayShort}</div>
                    </th>
                  ))}
                  <th className="border border-slate-200 bg-sky-50 px-2 py-1.5 font-extrabold text-sky-900">S</th>
                  <th className="border border-slate-200 bg-amber-50 px-2 py-1.5 font-extrabold text-amber-900">A</th>
                  <th className="border border-slate-200 bg-emerald-50 px-2 py-1.5 font-extrabold text-emerald-900">HT</th>
                </tr>
              </thead>
              <tbody>
                {editableStaff.map((m) => {
                  let sCount = 0;
                  let aCount = 0;
                  let htCount = 0;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/60">
                      <td className="sticky left-0 z-10 border border-slate-200 bg-white px-2.5 py-1.5 text-left">
                        <div className="whitespace-nowrap text-xs font-extrabold text-navy">
                          {m.full_name}
                        </div>
                        <div className="whitespace-nowrap text-[10px] text-slate-500">
                          {m.department}
                        </div>
                      </td>
                      {daysMeta.map((d) => {
                        const entry = entryMap.get(`${m.id}__${d.date}`);
                        const code = entry?.shift_code;
                        if (code === 'S') sCount += 1;
                        else if (code === 'A') aCount += 1;
                        else if (code === 'HT') htCount += 1;

                        return (
                          <td key={d.date} className="border border-slate-200 p-0.5">
                            <button
                              type="button"
                              disabled={!canManage}
                              onClick={() => handleCycleCell(m.id, d.date)}
                              title={
                                code
                                  ? `${m.full_name} · ${d.day} ${d.weekdayShort}: ${SHIFT_CODE_LABELS[code].label}${entry?.is_night_on_call ? ' + Gece Nöbetçi' : ''}`
                                  : 'Vardiya eklemek için tıklayın'
                              }
                              className={`relative flex h-7 w-full items-center justify-center rounded border text-[11px] font-bold transition ${
                                code
                                  ? CELL_STYLES[code]
                                  : 'border-transparent bg-transparent text-slate-300 hover:border-slate-200'
                              }`}
                            >
                              {code ?? '-'}
                              {entry?.is_night_on_call && (
                                <Moon className="absolute right-0.5 top-0.5 h-2.5 w-2.5 text-indigo-700" />
                              )}
                            </button>
                          </td>
                        );
                      })}
                      <td className="border border-slate-200 bg-sky-50/50 font-extrabold text-sky-900">
                        {sCount}
                      </td>
                      <td className="border border-slate-200 bg-amber-50/50 font-extrabold text-amber-900">
                        {aCount}
                      </td>
                      <td className="border border-slate-200 bg-emerald-50/50 font-extrabold text-emerald-900">
                        {htCount}
                      </td>
                    </tr>
                  );
                })}
                {/* Gece Nöbetçisi Alt Bandı */}
                <tr className="bg-indigo-50/60">
                  <td className="sticky left-0 z-10 border border-slate-200 bg-indigo-50 px-2.5 py-2 text-left text-[11px] font-extrabold text-indigo-900">
                    <span className="inline-flex items-center gap-1">
                      <Moon className="h-3.5 w-3.5" />
                      Gece Nöbetçi
                    </span>
                  </td>
                  {daysMeta.map((d) => {
                    const nightEntry = draftEntries.find(
                      (e) => e.shift_date === d.date && e.is_night_on_call
                    );
                    const person = nightEntry
                      ? editableStaff.find((s) => s.id === nightEntry.staff_id)
                      : null;
                    const firstName = person ? person.full_name.split(' ')[0] : '-';
                    return (
                      <td
                        key={d.date}
                        title={person ? `Gece Nöbetçi: ${person.full_name}` : ''}
                        className="border border-slate-200 px-0.5 py-1.5 text-[9px] font-bold text-indigo-900"
                      >
                        {firstName.slice(0, 5)}
                      </td>
                    );
                  })}
                  <td colSpan={3} className="border border-slate-200 bg-indigo-50 text-[10px] font-bold text-indigo-800">
                    Pzt Devirli
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </div>

        {/* Renk Açıklama Bandı */}
        <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
          {(['S', 'A', 'HT', 'YI', 'R'] as ShiftCode[]).map((code) => (
            <span key={code} className="inline-flex items-center gap-1.5">
              <span className={`inline-block rounded border px-1.5 py-0.5 font-bold ${CELL_STYLES[code]}`}>
                {code}
              </span>
              <span>{SHIFT_CODE_LABELS[code].label}</span>
            </span>
          ))}
          <span className="inline-flex items-center gap-1 text-indigo-800">
            <Moon className="h-3.5 w-3.5" /> Gece Nöbetçi
          </span>
        </div>
      </div>
    </div>
  );
}
