'use client';

import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRightCircle,
  BellRing,
  BookOpen,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  Eye,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { createClient } from '@/core/supabase/client';
import { formatDate, formatDateTime } from '@/core/constants';
import { useDashboardAuth } from '@/core/DashboardContext';
import ShiftRosterPlanner from '@/features/shifts/ShiftRosterPlanner';

type TargetRecipient = {
  profile_id?: string | null;
  full_name?: string;
  department?: string;
  shift_code?: string;
  shift_date?: string;
};

type ReadReceipt = {
  user_id: string;
  read_at: string;
  profiles?: { full_name: string } | null;
};

type ShiftRow = {
  id: string;
  outgoing_user_id: string;
  shift_date: string;
  shift_type: 'morning' | 'evening' | 'night';
  branch_group: 'electrical' | 'mechanical' | 'all';
  summary_notes: string;
  completed_work: string | null;
  pending_work: string | null;
  important_notes: string | null;
  target_recipients: TargetRecipient[] | null;
  shift_handover_reads?: ReadReceipt[] | null;
  incoming_notes: string | null;
  status: 'pending_acceptance' | 'accepted';
  handed_over_at: string;
  accepted_at: string | null;
  open_critical_snapshot: Array<{ ticket_number?: string; priority?: string; description?: string }>;
  energy_alerts_snapshot: Array<{ meter_name?: string; inductive_percent?: number; capacitive_percent?: number }>;
  outgoing?: { full_name: string } | null;
  incoming?: { full_name: string } | null;
  departments?: { name: string } | null;
};

const SHIFT_LABELS: Record<ShiftRow['shift_type'], string> = {
  morning: 'Sabah Vardiyası (07:30 - 15:30)',
  evening: 'Akşam Vardiyası (15:30 - 23:30)',
  night: 'Gece Vardiyası (23:30 - 07:30)',
};

const BRANCH_LABELS: Record<ShiftRow['branch_group'], string> = {
  electrical: 'ELEKTRİK',
  mechanical: 'MEKANİK / İNŞAAT',
  all: 'TÜM TEKNİK EKİP',
};

function toLocalIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getPastDateIso(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return toLocalIsoDate(d);
}

function isWithinOneHourAfterShiftEnd(
  shiftDate: string,
  shiftType: 'morning' | 'evening' | 'night'
): boolean {
  const [y, m, d] = shiftDate.split('-').map(Number);
  if (!y || !m || !d) return false;
  const now = new Date();
  let deadline: Date;
  if (shiftType === 'morning') {
    deadline = new Date(`${shiftDate}T16:30:00+03:00`);
  } else if (shiftType === 'evening') {
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    const nextIso = next.toISOString().slice(0, 10);
    deadline = new Date(`${nextIso}T00:30:00+03:00`);
  } else {
    const todayIso = toLocalIsoDate(now);
    if (todayIso === shiftDate && now.getHours() >= 23) {
      const next = new Date(Date.UTC(y, m - 1, d + 1));
      const nextIso = next.toISOString().slice(0, 10);
      deadline = new Date(`${nextIso}T08:30:00+03:00`);
    } else {
      deadline = new Date(`${shiftDate}T08:30:00+03:00`);
    }
  }
  return now.getTime() <= deadline.getTime();
}

export default function ShiftHandoversPage() {
  const { profile } = useDashboardAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'roster' | 'handover'>('roster');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filtreler: Varsayılan Son 7 Gün (1 Hafta) + Tarih Seç + Geçmiş İşlerde Arama
  const [rangeMode, setRangeMode] = useState<'week' | 'today' | 'date'>('week');
  const [filterDate, setFilterDate] = useState<string>(() => toLocalIsoDate(new Date()));
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [shiftDate, setShiftDate] = useState(() => toLocalIsoDate(new Date()));
  const [shiftType, setShiftType] = useState<ShiftRow['shift_type']>('morning');
  const [branchGroup, setBranchGroup] = useState<'' | 'electrical' | 'mechanical' | 'all'>('');
  const [completedWork, setCompletedWork] = useState('');
  const [pendingWork, setPendingWork] = useState('');
  const [importantNotes, setImportantNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Düzenleme durumu (devreden personel veya system_admin)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editType, setEditType] = useState<ShiftRow['shift_type']>('morning');
  const [editCompleted, setEditCompleted] = useState('');
  const [editPending, setEditPending] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const isAdmin = profile?.role === 'system_admin';
  const canOverrideShift = isAdmin || profile?.role === 'technical_manager';
  const trimmedSearch = searchQuery.trim();

  // Giriş yapan personelin bugünkü aktif vardiyasını kontrol et
  const { data: myShiftGuard } = useQuery({
    queryKey: ['cmms', 'my-active-shift', profile?.id],
    enabled: Boolean(profile?.id) && !canOverrideShift,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const supabase = createClient();
      const { data: staff } = await supabase
        .from('shift_staff')
        .select('id, branch_group')
        .eq('profile_id', profile!.id)
        .eq('is_active', true)
        .maybeSingle();

      if (!staff) return { allowed: true, lockedType: null as ShiftRow['shift_type'] | null, reason: '' };

      const todayIso = toLocalIsoDate(new Date());
      const { data: sched } = await supabase
        .from('shift_schedules')
        .select('shift_date, shift_code, is_night_on_call')
        .eq('staff_id', staff.id)
        .eq('shift_date', todayIso)
        .maybeSingle();

      const now = new Date();
      const mins = now.getHours() * 60 + now.getMinutes();

      if (mins >= 1410 && sched?.is_night_on_call) {
        return { allowed: true, lockedType: 'night' as const, reason: '' };
      }
      if (!sched) {
        return {
          allowed: false,
          lockedType: null,
          reason: `Bugün (${formatDate(todayIso)}) vardiya çizelgenizde aktif görev bulunmuyor.`,
        };
      }
      if (sched.shift_code === 'HT' || sched.shift_code === 'YI' || sched.shift_code === 'R') {
        return {
          allowed: false,
          lockedType: null,
          reason: `Bugün izinli/raporlu (${sched.shift_code}) göründüğünüz için vardiya devri yapamazsınız.`,
        };
      }
      if (sched.shift_code === 'S') {
        if (mins < 7 * 60 + 30) {
          return {
            allowed: false,
            lockedType: 'morning' as const,
            reason: 'Bugün Sabah Vardiyasındasınız (07:30 - 15:30). Vardiyanız başlamadan devir yapılamaz.',
          };
        }
        if (mins > 16 * 60) {
          return {
            allowed: false,
            lockedType: 'morning' as const,
            reason: 'Sabah vardiyası (07:30 - 15:30) devir süresi dolmuştur (en geç 16:00).',
          };
        }
        return { allowed: true, lockedType: 'morning' as const, reason: '' };
      }
      if (sched.shift_code === 'A') {
        if (mins < 15 * 60 + 30) {
          return {
            allowed: false,
            lockedType: 'evening' as const,
            reason: 'Bugün Akşam Vardiyasındasınız (15:30 - 23:30). Vardiyanız 15:30 itibarıyla başlamadan devir yapılamaz.',
          };
        }
        return { allowed: true, lockedType: 'evening' as const, reason: '' };
      }
      return { allowed: false, lockedType: null, reason: 'Aktif vardiyada olmadığınız için devir yapılamaz.' };
    },
  });

  const canSubmitHandover = canOverrideShift || (myShiftGuard?.allowed ?? true);

  // Kullanıcının kendi branşı ve son 2 günlük vardiya çizelgesi (aynı vardiya arkadaşı düzenleme & branş okundu kontrolü için)
  const { data: myStaffContext } = useQuery({
    queryKey: ['cmms', 'my-staff-context', profile?.id],
    enabled: Boolean(profile?.id),
    staleTime: 60 * 1000,
    queryFn: async () => {
      const supabase = createClient();
      const { data: staff } = await supabase
        .from('shift_staff')
        .select('id, branch_group')
        .eq('profile_id', profile!.id)
        .eq('is_active', true)
        .maybeSingle();

      if (!staff) {
        return {
          branchGroup: 'all' as string,
          schedules: [] as { shift_date: string; shift_code: string; is_night_on_call: boolean }[],
        };
      }

      const { data: scheds } = await supabase
        .from('shift_schedules')
        .select('shift_date, shift_code, is_night_on_call')
        .eq('staff_id', staff.id)
        .gte('shift_date', getPastDateIso(2));

      return {
        branchGroup: (staff.branch_group as string) || 'all',
        schedules:
          (scheds as { shift_date: string; shift_code: string; is_night_on_call: boolean }[]) ?? [],
      };
    },
  });

  const { data: rows = [], isLoading: loading } = useQuery({
    queryKey: ['cmms', 'shifts', rangeMode, filterDate, trimmedSearch],
    queryFn: async () => {
      const supabase = createClient();
      let query = supabase
        .from('shift_handovers')
        .select(
          'id, outgoing_user_id, shift_date, shift_type, branch_group, summary_notes, completed_work, pending_work, important_notes, target_recipients, incoming_notes, status, handed_over_at, accepted_at, open_critical_snapshot, energy_alerts_snapshot, outgoing:profiles!shift_handovers_outgoing_user_id_fkey(full_name), incoming:profiles!shift_handovers_incoming_user_id_fkey(full_name), departments(name), shift_handover_reads(user_id, read_at, profiles(full_name))'
        );

      if (trimmedSearch.length >= 2) {
        // Arşiv araması: 7 gün sınırını kaldırıp tüm geçmiş işlerde ara
        const esc = trimmedSearch.replace(/[%_,()]/g, ' ').trim();
        query = query.or(
          `completed_work.ilike.%${esc}%,pending_work.ilike.%${esc}%,important_notes.ilike.%${esc}%,summary_notes.ilike.%${esc}%`
        );
      } else if (rangeMode === 'today') {
        query = query.eq('shift_date', toLocalIsoDate(new Date()));
      } else if (rangeMode === 'date' && filterDate) {
        query = query.eq('shift_date', filterDate);
      } else {
        // Varsayılan: Son 1 Hafta (7 Gün)
        query = query.gte('shift_date', getPastDateIso(6));
      }

      const { data, error } = await query
        .order('shift_date', { ascending: false })
        .order('handed_over_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data as unknown as ShiftRow[]) ?? [];
    },
  });

  const loadAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['cmms', 'shifts'] });
  };

  async function handleCreateHandover(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmitHandover) return;
    if (!completedWork.trim() && !pendingWork.trim() && !importantNotes.trim()) {
      setMsg({ type: 'err', text: 'En az bir alan (Yapılan İşler, Devam Edilecek İşler veya Not) doldurulmalıdır.' });
      return;
    }
    setSubmitting(true);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc('rpc_create_shift_handover', {
        p_shift_date: canOverrideShift ? shiftDate : toLocalIsoDate(new Date()),
        p_shift_type: canOverrideShift ? shiftType : (myShiftGuard?.lockedType ?? shiftType),
        p_department_id: profile?.department_id ?? null,
        p_summary_notes: null,
        p_branch_group: branchGroup || null,
        p_completed_work: completedWork.trim() || null,
        p_pending_work: pendingWork.trim() || null,
        p_important_notes: importantNotes.trim() || null,
      });
      if (error) throw error;
      setMsg({
        type: 'ok',
        text: 'Vardiya notları kaydedildi ve bir sonraki vardiyadaki branş ekibine bildirim olarak iletildi.',
      });
      setCompletedWork('');
      setPendingWork('');
      setImportantNotes('');
      await Promise.all([
        loadAll(),
        queryClient.invalidateQueries({ queryKey: ['home', 'dashboard-summary'] }),
      ]);
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Vardiya devri oluşturulamadı.' });
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(r: ShiftRow) {
    setEditingId(r.id);
    setEditDate(r.shift_date);
    setEditType(r.shift_type);
    setEditCompleted(r.completed_work ?? r.summary_notes ?? '');
    setEditPending(r.pending_work ?? '');
    setEditNotes(r.important_notes ?? '');
    setMsg(null);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingId) return;
    if (!editCompleted.trim() && !editPending.trim() && !editNotes.trim()) return;
    setSavingEdit(true);
    setMsg(null);
    try {
      const summary = [
        editCompleted.trim() ? `Yapılan İşler: ${editCompleted.trim()}` : '',
        editPending.trim() ? `Devam Edilecek İşler: ${editPending.trim()}` : '',
        editNotes.trim() ? `Notlar: ${editNotes.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const supabase = createClient();
      const { error } = await supabase
        .from('shift_handovers')
        .update({
          shift_date: editDate,
          shift_type: editType,
          completed_work: editCompleted.trim() || null,
          pending_work: editPending.trim() || null,
          important_notes: editNotes.trim() || null,
          summary_notes: summary,
        })
        .eq('id', editingId);
      if (error) throw error;
      setEditingId(null);
      setMsg({ type: 'ok', text: 'Vardiya devir kaydı güncellendi.' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Kayıt güncellenemedi.' });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleMarkRead(handoverId: string) {
    if (!profile?.id) return;
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('shift_handover_reads')
        .upsert(
          { handover_id: handoverId, user_id: profile.id },
          { onConflict: 'handover_id,user_id' }
        );
      if (error) throw error;
      await Promise.all([
        loadAll(),
        queryClient.invalidateQueries({ queryKey: ['home', 'dashboard-summary'] }),
      ]);
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Okundu işaretlenemedi.' });
    }
  }

  async function handleDeleteHandover(id: string) {
    if (!isAdmin) return;
    if (!window.confirm('Bu vardiya devir kaydı kalıcı olarak silinsin mi?')) return;
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.from('shift_handovers').delete().eq('id', id);
      if (error) throw error;
      setMsg({ type: 'ok', text: 'Vardiya devir kaydı silindi.' });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Kayıt silinemedi.' });
    }
  }

  const activeRangeLabel = useMemo(() => {
    if (trimmedSearch.length >= 2) return `Tüm Arşivde "${trimmedSearch}" Arama Sonuçları`;
    if (rangeMode === 'today') return 'Bugünün Vardiya Raporları';
    if (rangeMode === 'date') return `${formatDate(filterDate)} Tarihli Vardiya Raporu`;
    return 'Son 7 Gün (1 Haftalık) Vardiya Raporları';
  }, [trimmedSearch, rangeMode, filterDate]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            KURUMSAL CMMS · VARDİYA MODÜLÜ
          </div>
          <h1 className="mt-0.5 text-2xl font-extrabold text-navy">
            {activeTab === 'roster' ? 'Vardiya Listesi & Aylık Planlama' : 'Vardiya Devir Defteri'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {activeTab === 'roster'
              ? 'Personel haftalık izin günlerini seçip aylık vardiya listesini otomatik oluşturun; Android ana ekranda anlık yayınlanır.'
              : 'Aktif vardiyadaki personel devir notunu iletir; 15:30 vardiyası bir gün sonraki 07:30 sabah vardiyasına otomatik bildirim düşer.'}
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm print:hidden">
          <button
            type="button"
            onClick={() => setActiveTab('roster')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-extrabold transition ${
              activeTab === 'roster'
                ? 'bg-navy text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Vardiya Listesi
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('handover')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-extrabold transition ${
              activeTab === 'handover'
                ? 'bg-navy text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Devir Teslim Defteri
          </button>
        </div>
      </div>

      {activeTab === 'roster' ? (
        <ShiftRosterPlanner />
      ) : (
        <>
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

          {/* Yeni Yapılandırılmış Vardiya Devri Formu */}
          <form onSubmit={handleCreateHandover} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-navy">
                <BookOpen className="h-4 w-4" />
                Vardiya Devir Notu İlet
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                <BellRing className="h-3 w-3" />
                Sabah → Aynı Gün 15:30 · Akşam → Ertesi Gün 07:30
              </span>
            </div>

            {!canSubmitHandover && myShiftGuard?.reason && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-extrabold text-amber-900">
                <Lock className="h-4 w-4 shrink-0" />
                <span>{myShiftGuard.reason}</span>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="date"
                required
                disabled={!canOverrideShift}
                value={canOverrideShift ? shiftDate : toLocalIsoDate(new Date())}
                onChange={(e) => setShiftDate(e.target.value)}
                className="rounded-xl border border-slate-200 bg-canvas px-3 py-2 text-sm disabled:opacity-70"
              />
              <select
                disabled={!canOverrideShift}
                value={canOverrideShift ? shiftType : (myShiftGuard?.lockedType ?? shiftType)}
                onChange={(e) => setShiftType(e.target.value as ShiftRow['shift_type'])}
                className="rounded-xl border border-slate-200 bg-canvas px-3 py-2 text-sm disabled:opacity-70"
              >
                <option value="morning">Sabah Vardiyası (07:30 - 15:30)</option>
                <option value="evening">Akşam Vardiyası (15:30 - 23:30)</option>
                <option value="night">Gece Vardiyası (23:30 - 07:30)</option>
              </select>
              <select
                disabled={!canSubmitHandover}
                value={branchGroup}
                onChange={(e) => setBranchGroup(e.target.value as '' | 'electrical' | 'mechanical' | 'all')}
                className="rounded-xl border border-slate-200 bg-canvas px-3 py-2 text-sm font-semibold text-navy disabled:opacity-60"
              >
                <option value="">Branş: Otomatik (Kendi Branşım)</option>
                <option value="electrical">Elektrik Ekibine İlet</option>
                <option value="mechanical">Mekanik / İnşaat Ekibine İlet</option>
                <option value="all">Tüm Teknik Ekibe İlet</option>
              </select>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-extrabold text-emerald-800">
                  1. Vardiyada Yapılan İşler
                </label>
                <textarea
                  rows={3}
                  disabled={!canSubmitHandover}
                  placeholder="Bu vardiyada tamamlanan arızalar, bakımlar, kontroller..."
                  value={completedWork}
                  onChange={(e) => setCompletedWork(e.target.value)}
                  className="w-full rounded-xl border border-emerald-200 bg-emerald-50/30 px-3 py-2 text-sm disabled:opacity-60"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-extrabold text-amber-900">
                  2. Bir Sonraki Vardiyanın Devam Edeceği İşler
                </label>
                <textarea
                  rows={3}
                  disabled={!canSubmitHandover}
                  placeholder="Yarım kalan işler, takip edilmesi gereken arızalar, parça bekleyenler..."
                  value={pendingWork}
                  onChange={(e) => setPendingWork(e.target.value)}
                  className="w-full rounded-xl border border-amber-200 bg-amber-50/40 px-3 py-2 text-sm disabled:opacity-60"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-extrabold text-slate-600">
                3. Önemli Uyarı / Ekipman / Genel Notlar (Opsiyonel)
              </label>
              <textarea
                rows={2}
                disabled={!canSubmitHandover}
                placeholder="Özel dikkat gerektiren cihazlar, taşeron girişi, sayaç/alarm notları..."
                value={importantNotes}
                onChange={(e) => setImportantNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-canvas px-3 py-2 text-sm disabled:opacity-60"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting || !canSubmitHandover}
                className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 text-xs font-bold text-white hover:bg-navy-hover disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {submitting ? 'İletiliyor...' : 'Vardiyayı Devret & Bildir'}
              </button>
            </div>
          </form>

          {/* 1 Haftalık Görünüm · Tarih Seçici · Geçmiş İşlerde Arşiv Arama Çubuğu */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setRangeMode('week');
                    setSearchQuery('');
                  }}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    rangeMode === 'week' && !trimmedSearch
                      ? 'bg-navy text-white'
                      : 'border border-slate-200 bg-canvas text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Son 7 Gün (1 Hafta)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRangeMode('today');
                    setSearchQuery('');
                  }}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    rangeMode === 'today' && !trimmedSearch
                      ? 'bg-navy text-white'
                      : 'border border-slate-200 bg-canvas text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Bugün
                </button>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-canvas px-2.5 py-1">
                  <CalendarDays className="h-3.5 w-3.5 text-navy" />
                  <span className="text-[11px] font-bold text-slate-600">Tarih Raporu:</span>
                  <input
                    type="date"
                    value={filterDate}
                    onChange={(e) => {
                      setFilterDate(e.target.value);
                      setRangeMode('date');
                      setSearchQuery('');
                    }}
                    className="bg-transparent text-xs font-bold text-navy focus:outline-none"
                  />
                </div>
              </div>

              <div className="relative w-full sm:w-80">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Geçmiş işlerde ara (örn: pompa, chiller)..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-canvas py-2 pl-8 pr-8 text-xs font-medium text-slate-800 focus:border-navy focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-700"
                    title="Aramayı temizle"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            <div className="mt-2 text-[11px] font-bold text-slate-500">
              {activeRangeLabel} · <strong className="text-navy">{rows.length}</strong> kayıt
            </div>
          </div>

          {/* Kayıt Listesi */}
          <div className="space-y-3">
            {loading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
                Yükleniyor...
              </div>
            ) : rows.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
                {trimmedSearch
                  ? `"${trimmedSearch}" aramasıyla eşleşen geçmiş vardiya kaydı bulunamadı.`
                  : 'Seçilen tarih aralığında vardiya devir kaydı bulunmuyor.'}
              </div>
            ) : (
              rows.map((r) => {
                const recipients = Array.isArray(r.target_recipients) ? r.target_recipients : [];
                const reads = Array.isArray(r.shift_handover_reads) ? r.shift_handover_reads : [];
                const readMap = new Map(reads.map((rd) => [rd.user_id, rd]));
                const targetWithId = recipients.filter((rec) => Boolean(rec.profile_id));
                const readTargetCount = targetWithId.filter((rec) =>
                  rec.profile_id ? readMap.has(rec.profile_id) : false
                ).length;
                const totalTargetCount = targetWithId.length;
                const allTargetRead = totalTargetCount > 0 && readTargetCount >= totalTargetCount;
                const anyRead = reads.length > 0;
                const alreadyReadByMe = Boolean(profile?.id && readMap.has(profile.id));
                const myBranch = myStaffContext?.branchGroup ?? 'all';
                const handoverBranch = r.branch_group ?? 'all';
                const isExplicitTarget = Boolean(
                  profile?.id && targetWithId.some((rec) => rec.profile_id === profile.id)
                );
                const isSameBranchForRead =
                  handoverBranch === 'all' ||
                  (myBranch !== 'all' && myBranch === handoverBranch);
                const canMarkRead = Boolean(
                  profile?.id &&
                    profile.id !== r.outgoing_user_id &&
                    !alreadyReadByMe &&
                    (isExplicitTarget || isSameBranchForRead)
                );

                const withinEditWindow = isWithinOneHourAfterShiftEnd(r.shift_date, r.shift_type);
                const isSameShiftColleague = Boolean(
                  myStaffContext &&
                    (handoverBranch === 'all' || myBranch === handoverBranch) &&
                    myStaffContext.schedules.some((sc) => {
                      if (r.shift_type === 'morning') {
                        return sc.shift_date === r.shift_date && sc.shift_code === 'S';
                      }
                      if (r.shift_type === 'evening') {
                        return sc.shift_date === r.shift_date && sc.shift_code === 'A';
                      }
                      return (
                        sc.is_night_on_call &&
                        (sc.shift_date === r.shift_date || sc.shift_date === getPastDateIso(1))
                      );
                    })
                );
                const canEditRow = Boolean(
                  canOverrideShift ||
                    (withinEditWindow &&
                      (profile?.id === r.outgoing_user_id || isSameShiftColleague))
                );

                return (
                  <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-navy">
                            {formatDate(r.shift_date)} · {SHIFT_LABELS[r.shift_type]}
                          </span>
                          <span className="rounded-full bg-navy/10 px-2.5 py-0.5 text-[11px] font-extrabold text-navy">
                            {BRANCH_LABELS[r.branch_group ?? 'all'] ?? 'TEKNİK'}
                          </span>
                          {allTargetRead ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-extrabold text-emerald-800">
                              <CheckCheck className="h-3.5 w-3.5" />
                              Sonraki Vardiya Okudu ({readTargetCount}/{totalTargetCount})
                            </span>
                          ) : anyRead ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-900">
                              <Eye className="h-3.5 w-3.5" />
                              Okundu ({totalTargetCount > 0 ? `${readTargetCount}/${totalTargetCount}` : reads.length})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              İletildi · Okunmadı {totalTargetCount > 0 ? `(0/${totalTargetCount})` : ''}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          Devreden: <strong>{r.outgoing?.full_name ?? '-'}</strong> ({formatDateTime(r.handed_over_at)})
                        </div>
                        {recipients.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="inline-flex items-center gap-1 font-bold text-sky-800">
                              <BellRing className="h-3 w-3" />
                              Sonraki Vardiya:
                            </span>
                            {recipients.map((rec, idx) => {
                              const rd = rec.profile_id ? readMap.get(rec.profile_id) : undefined;
                              return (
                                <span
                                  key={idx}
                                  title={rd ? `Okundu: ${formatDateTime(rd.read_at)}` : 'Henüz okumadı'}
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-bold ${
                                    rd
                                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                      : 'border-slate-200 bg-canvas text-slate-600'
                                  }`}
                                >
                                  <span>{rd ? '✓' : '○'}</span>
                                  <span>{rec.full_name}</span>
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {canMarkRead && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(r.id)}
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                          >
                            <CheckCheck className="h-3.5 w-3.5" />
                            Okudum
                          </button>
                        )}
                        {canEditRow && (
                          <button
                            type="button"
                            onClick={() => startEdit(r)}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-navy hover:bg-slate-50"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Düzenle
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteHandover(r.id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Sil
                          </button>
                        )}
                      </div>
                    </div>

                    {editingId === r.id ? (
                      <form onSubmit={handleSaveEdit} className="mt-3 space-y-2.5 rounded-xl border border-navy/20 bg-canvas p-3">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <input
                            type="date"
                            required
                            value={editDate}
                            onChange={(e) => setEditDate(e.target.value)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          />
                          <select
                            value={editType}
                            onChange={(e) => setEditType(e.target.value as ShiftRow['shift_type'])}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="morning">Sabah Vardiyası (07:30 - 15:30)</option>
                            <option value="evening">Akşam Vardiyası (15:30 - 23:30)</option>
                            <option value="night">Gece Vardiyası (23:30 - 07:30)</option>
                          </select>
                        </div>
                        <textarea
                          rows={2}
                          placeholder="Vardiyada yapılan işler..."
                          value={editCompleted}
                          onChange={(e) => setEditCompleted(e.target.value)}
                          className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <textarea
                          rows={2}
                          placeholder="Bir sonraki vardiyanın devam edeceği işler..."
                          value={editPending}
                          onChange={(e) => setEditPending(e.target.value)}
                          className="w-full rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <textarea
                          rows={2}
                          placeholder="Önemli uyarı / genel notlar..."
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600"
                          >
                            İptal
                          </button>
                          <button
                            type="submit"
                            disabled={savingEdit}
                            className="rounded-lg bg-navy px-3 py-1.5 text-xs font-bold text-white hover:bg-navy-hover disabled:opacity-50"
                          >
                            {savingEdit ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {(r.completed_work || (!r.pending_work && !r.important_notes && r.summary_notes)) && (
                          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-sm text-slate-800">
                            <div className="mb-1 flex items-center gap-1.5 text-xs font-extrabold text-emerald-800">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Vardiyada Yapılan İşler
                            </div>
                            <p className="whitespace-pre-line">{r.completed_work ?? r.summary_notes}</p>
                          </div>
                        )}
                        {r.pending_work && (
                          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-sm text-slate-900">
                            <div className="mb-1 flex items-center gap-1.5 text-xs font-extrabold text-amber-900">
                              <ArrowRightCircle className="h-3.5 w-3.5" />
                              Sonraki Vardiyanın Devam Edeceği İşler
                            </div>
                            <p className="whitespace-pre-line">{r.pending_work}</p>
                          </div>
                        )}
                        {r.important_notes && (
                          <div className="rounded-xl bg-canvas p-3 text-xs text-slate-700">
                            <strong>Önemli Notlar:</strong> {r.important_notes}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      {Array.isArray(r.open_critical_snapshot) && r.open_critical_snapshot.length > 0 && (
                        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 text-xs">
                          <div className="mb-1 flex items-center gap-1 font-extrabold text-rose-800">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Devir Anındaki Açık Kritik İşler ({r.open_critical_snapshot.length})
                          </div>
                          <ul className="space-y-1 text-slate-700">
                            {r.open_critical_snapshot.slice(0, 5).map((t, i) => (
                              <li key={i}>
                                <strong>{t.ticket_number ?? 'Kayıt'}</strong>: {t.description}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {Array.isArray(r.energy_alerts_snapshot) && r.energy_alerts_snapshot.length > 0 && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs">
                          <div className="mb-1 flex items-center gap-1 font-extrabold text-amber-900">
                            <Zap className="h-3.5 w-3.5" />
                            Son 24 Saat Reaktif Enerji Alarmları ({r.energy_alerts_snapshot.length})
                          </div>
                          <ul className="space-y-1 text-slate-700">
                            {r.energy_alerts_snapshot.map((a, i) => (
                              <li key={i}>
                                <strong>{a.meter_name}</strong> – End: %{a.inductive_percent ?? 0} / Kap: %{a.capacitive_percent ?? 0}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}
