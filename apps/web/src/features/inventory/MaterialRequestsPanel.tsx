'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ClipboardList,
  Download,
  PackageCheck,
  Pencil,
  Plus,
  ShoppingCart,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { createClient } from '@/core/supabase/client';
import { formatDate } from '@/core/constants';
import { useDashboardAuth } from '@/core/DashboardContext';

export type InventoryLiteItem = {
  id: string;
  code: string;
  name: string;
  category: 'elektrik' | 'mekanik' | 'hvac' | 'aydinlatma' | 'sarf' | 'diger';
  unit: string;
  current_stock: number;
  min_stock: number;
  unit_cost: number;
};

type RequestStatus = 'pending' | 'approved' | 'ordered' | 'received' | 'rejected';

type MaterialRequestRow = {
  id: string;
  request_number: string;
  inventory_item_id: string | null;
  item_code: string | null;
  item_name: string;
  category: InventoryLiteItem['category'];
  quantity: number;
  unit: string;
  estimated_unit_cost: number;
  urgency: 'normal' | 'urgent';
  reason: string | null;
  status: RequestStatus;
  requested_by: string;
  review_note: string | null;
  created_at: string;
  requester?: { full_name: string } | null;
};

type DraftRequestLine = {
  key: string;
  inventory_item_id: string | null;
  item_code: string;
  item_name: string;
  category: InventoryLiteItem['category'];
  quantity: string;
  unit: string;
  estimated_unit_cost: number;
  reason: string;
  urgency: 'normal' | 'urgent';
};

const UNIT_OPTIONS = ['Adet', 'Kg', 'Metre', 'Kutu', 'Litre', 'Paket', 'Takım', 'Rulo', 'Çift'];

const CAT_LABELS: Record<InventoryLiteItem['category'], string> = {
  elektrik: 'Elektrik',
  mekanik: 'Mekanik',
  hvac: 'HVAC / İklimlendirme',
  aydinlatma: 'Aydınlatma',
  sarf: 'Sarf Malzeme',
  diger: 'Diğer',
};

const STATUS_META: Record<RequestStatus, { label: string; cls: string }> = {
  pending: { label: 'Bekliyor', cls: 'bg-amber-100 text-amber-900' },
  approved: { label: 'Onaylandı', cls: 'bg-sky-100 text-sky-900' },
  ordered: { label: 'Sipariş Verildi', cls: 'bg-indigo-100 text-indigo-900' },
  received: { label: 'Teslim Alındı', cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Reddedildi', cls: 'bg-rose-100 text-rose-800' },
};

function createEmptyLine(): DraftRequestLine {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    inventory_item_id: null,
    item_code: '',
    item_name: '',
    category: 'diger',
    quantity: '1',
    unit: 'Adet',
    estimated_unit_cost: 0,
    reason: '',
    urgency: 'normal',
  };
}

function escapeXml(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildOrderExcelXml(rows: MaterialRequestRow[], consolidateSameItems: boolean): string {
  const todayStr = new Date().toLocaleDateString('tr-TR');

  type ExportRow = {
    requestNumbers: string;
    code: string;
    name: string;
    category: string;
    quantity: number;
    unit: string;
    urgency: string;
    unitCost: number;
    totalCost: number;
    reason: string;
    requester: string;
    status: string;
  };

  let exportRows: ExportRow[];

  if (consolidateSameItems) {
    const grouped = new Map<string, ExportRow>();
    for (const r of rows) {
      const key = `${(r.item_code ?? '').trim().toUpperCase()}__${r.item_name.trim().toUpperCase()}__${r.unit.trim().toUpperCase()}`;
      const existing = grouped.get(key);
      const qty = Math.max(1, Math.round(Number(r.quantity || 1)));
      const unitCost = Number(r.estimated_unit_cost || 0);
      if (existing) {
        existing.quantity += qty;
        existing.totalCost = existing.quantity * existing.unitCost;
        if (!existing.requestNumbers.includes(r.request_number)) {
          existing.requestNumbers += `, ${r.request_number}`;
        }
        if (r.urgency === 'urgent') existing.urgency = 'ACİL';
        if (r.reason && !existing.reason.includes(r.reason)) {
          existing.reason = existing.reason ? `${existing.reason} | ${r.reason}` : r.reason;
        }
        const reqName = r.requester?.full_name ?? '';
        if (reqName && !existing.requester.includes(reqName)) {
          existing.requester = existing.requester ? `${existing.requester}, ${reqName}` : reqName;
        }
      } else {
        grouped.set(key, {
          requestNumbers: r.request_number,
          code: r.item_code ?? '-',
          name: r.item_name,
          category: CAT_LABELS[r.category] ?? r.category,
          quantity: qty,
          unit: r.unit,
          urgency: r.urgency === 'urgent' ? 'ACİL' : 'Normal',
          unitCost,
          totalCost: qty * unitCost,
          reason: r.reason ?? '',
          requester: r.requester?.full_name ?? '-',
          status: STATUS_META[r.status]?.label ?? r.status,
        });
      }
    }
    exportRows = Array.from(grouped.values());
  } else {
    exportRows = rows.map((r) => {
      const qty = Math.max(1, Math.round(Number(r.quantity || 1)));
      const unitCost = Number(r.estimated_unit_cost || 0);
      return {
        requestNumbers: r.request_number,
        code: r.item_code ?? '-',
        name: r.item_name,
        category: CAT_LABELS[r.category] ?? r.category,
        quantity: qty,
        unit: r.unit,
        urgency: r.urgency === 'urgent' ? 'ACİL' : 'Normal',
        unitCost,
        totalCost: qty * unitCost,
        reason: r.reason ?? '',
        requester: r.requester?.full_name ?? '-',
        status: STATUS_META[r.status]?.label ?? r.status,
      };
    });
  }

  const grandTotal = exportRows.reduce((s, r) => s + r.totalCost, 0);

  const cell = (val: string | number, type: 'String' | 'Number' = 'String', styleId?: string) =>
    `<Cell${styleId ? ` ss:StyleID="${styleId}"` : ''}><Data ss:Type="${type}">${
      type === 'Number' ? val : escapeXml(String(val))
    }</Data></Cell>`;

  const headers = [
    'Sıra',
    'Talep No',
    'Stok Kodu',
    'Malzeme Adı',
    'Kategori',
    'Sipariş Miktarı',
    'Birim',
    'Öncelik',
    'Tahmini Birim Fiyat (TL)',
    'Tahmini Tutar (TL)',
    'Kullanım Yeri / Not',
    'Talep Eden',
    'Durum',
  ];

  const dataRowsXml = exportRows
    .map(
      (r, i) => `
      <Row>
        ${cell(i + 1, 'Number')}
        ${cell(r.requestNumbers)}
        ${cell(r.code)}
        ${cell(r.name)}
        ${cell(r.category)}
        ${cell(r.quantity, 'Number', 'int')}
        ${cell(r.unit)}
        ${cell(r.urgency, 'String', r.urgency === 'ACİL' ? 'urgent' : undefined)}
        ${cell(r.unitCost, 'Number', 'money')}
        ${cell(r.totalCost, 'Number', 'money')}
        ${cell(r.reason)}
        ${cell(r.requester)}
        ${cell(r.status)}
      </Row>`
    )
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="title"><Font ss:Bold="1" ss:Size="13" ss:Color="#17365D"/></Style>
    <Style ss:ID="hdr">
      <Font ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#17365D" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="urgent">
      <Font ss:Bold="1" ss:Color="#9F1239"/>
      <Interior ss:Color="#FFE4E6" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="int"><NumberFormat ss:Format="0"/></Style>
    <Style ss:ID="money"><NumberFormat ss:Format="#,##0.00"/></Style>
    <Style ss:ID="total">
      <Font ss:Bold="1" ss:Color="#17365D"/>
      <Interior ss:Color="#E6EEF8" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="#,##0.00"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="Toplu Siparis Listesi">
    <Table>
      <Column ss:Width="38"/>
      <Column ss:Width="115"/>
      <Column ss:Width="90"/>
      <Column ss:Width="220"/>
      <Column ss:Width="105"/>
      <Column ss:Width="85"/>
      <Column ss:Width="65"/>
      <Column ss:Width="70"/>
      <Column ss:Width="115"/>
      <Column ss:Width="115"/>
      <Column ss:Width="220"/>
      <Column ss:Width="135"/>
      <Column ss:Width="95"/>
      <Row>
        ${cell(`DOWNTOWN TEKNİK — TOPLU MALZEME SİPARİŞ LİSTESİ (${todayStr})`, 'String', 'title')}
      </Row>
      <Row/>
      <Row>
        ${headers.map((h) => cell(h, 'String', 'hdr')).join('')}
      </Row>
      ${dataRowsXml}
      <Row>
        ${cell('')}
        ${cell('')}
        ${cell('')}
        ${cell(`TOPLAM ${exportRows.length} KALEM`, 'String', 'total')}
        ${cell('')}
        ${cell('')}
        ${cell('')}
        ${cell('')}
        ${cell('GENEL TOPLAM:', 'String', 'total')}
        ${cell(grandTotal, 'Number', 'total')}
        ${cell('')}
        ${cell('')}
        ${cell('')}
      </Row>
    </Table>
  </Worksheet>
</Workbook>`;
}

export default function MaterialRequestsPanel({
  inventoryItems,
  preselectedItem,
  onClearPreselected,
  onStockUpdated,
}: {
  inventoryItems: InventoryLiteItem[];
  preselectedItem: InventoryLiteItem | null;
  onClearPreselected: () => void;
  onStockUpdated: () => Promise<void>;
}) {
  const { profile } = useDashboardAuth();
  const queryClient = useQueryClient();

  const isAdmin = profile?.role === 'system_admin';
  const canReview =
    isAdmin || profile?.role === 'technical_manager' || profile?.role === 'team_lead';

  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | RequestStatus>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [consolidateExport, setConsolidateExport] = useState(true);

  // Çoklu satırlı tek-satır-kompakt talep formu (ön tanımlı 1 hazır satır)
  const [lines, setLines] = useState<DraftRequestLine[]>(() => [createEmptyLine()]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (preselectedItem) {
      const suggested = Math.max(
        1,
        Math.round(Number(preselectedItem.min_stock || 5) * 2 - Number(preselectedItem.current_stock || 0))
      );
      const newLine: DraftRequestLine = {
        key: `${Date.now()}-${preselectedItem.id}`,
        inventory_item_id: preselectedItem.id,
        item_code: preselectedItem.code,
        item_name: preselectedItem.name,
        category: preselectedItem.category,
        quantity: String(suggested),
        unit: UNIT_OPTIONS.includes(preselectedItem.unit) ? preselectedItem.unit : 'Adet',
        estimated_unit_cost: Number(preselectedItem.unit_cost ?? 0),
        reason: '',
        urgency: Number(preselectedItem.current_stock) <= Number(preselectedItem.min_stock) ? 'urgent' : 'normal',
      };
      setLines((prev) => {
        if (prev.length === 1 && !prev[0].item_name.trim()) return [newLine];
        return [...prev, newLine];
      });
      onClearPreselected();
    }
  }, [preselectedItem, onClearPreselected]);

  const { data: requests = [], isLoading: loading } = useQuery({
    queryKey: ['cmms', 'material_requests'],
    queryFn: async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('material_requests')
        .select(
          'id, request_number, inventory_item_id, item_code, item_name, category, quantity, unit, estimated_unit_cost, urgency, reason, status, requested_by, review_note, created_at, requester:profiles!material_requests_requested_by_fkey(full_name)'
        )
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data as unknown as MaterialRequestRow[]) ?? [];
    },
  });

  const reload = async () => {
    await queryClient.invalidateQueries({ queryKey: ['cmms', 'material_requests'] });
  };

  const filtered = useMemo(
    () => (statusFilter === 'all' ? requests : requests.filter((r) => r.status === statusFilter)),
    [requests, statusFilter]
  );

  const selectedRows = useMemo(
    () => requests.filter((r) => selectedIds.includes(r.id)),
    [requests, selectedIds]
  );

  function updateLine(key: string, patch: Partial<DraftRequestLine>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function handleNameChange(key: string, value: string) {
    // Mevcut stok listesinden eşleşme varsa otomatik bağla
    const matched = inventoryItems.find(
      (i) => i.name.toLowerCase() === value.trim().toLowerCase() || `${i.code} - ${i.name}` === value.trim()
    );
    if (matched) {
      updateLine(key, {
        inventory_item_id: matched.id,
        item_code: matched.code,
        item_name: matched.name,
        category: matched.category,
        unit: UNIT_OPTIONS.includes(matched.unit) ? matched.unit : 'Adet',
        estimated_unit_cost: Number(matched.unit_cost ?? 0),
      });
    } else {
      updateLine(key, {
        inventory_item_id: null,
        item_code: '',
        item_name: value,
      });
    }
  }

  function handleAddLine() {
    setLines((prev) => [...prev, createEmptyLine()]);
  }

  function handleRemoveLine(key: string) {
    setLines((prev) => (prev.length <= 1 ? [createEmptyLine()] : prev.filter((l) => l.key !== key)));
  }

  async function handleCreateBatchRequests(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.id) return;

    const validLines = lines.filter((l) => l.item_name.trim().length > 0);
    if (validLines.length === 0) {
      setMsg({ type: 'err', text: 'En az bir satırda malzeme adı girmelisiniz.' });
      return;
    }

    const rowsToInsert = validLines.map((l) => {
      const intQty = Math.max(1, parseInt(l.quantity.replace(/[^0-9]/g, ''), 10) || 1);
      return {
        inventory_item_id: l.inventory_item_id,
        item_code: l.item_code.trim().toUpperCase() || null,
        item_name: l.item_name.trim(),
        category: l.category,
        quantity: intQty,
        unit: l.unit || 'Adet',
        estimated_unit_cost: Number(l.estimated_unit_cost) || 0,
        urgency: l.urgency,
        reason: l.reason.trim() || null,
        requested_by: profile.id,
      };
    });

    setSubmitting(true);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.from('material_requests').insert(rowsToInsert);
      if (error) throw error;
      setLines([createEmptyLine()]);
      setMsg({
        type: 'ok',
        text: `${rowsToInsert.length} kalem malzeme talebi tek seferde oluşturuldu ve yöneticilere bildirildi.`,
      });
      await reload();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Talep oluşturulamadı.' });
    } finally {
      setSubmitting(false);
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleSelectAllFiltered() {
    const allIds = filtered.map((r) => r.id);
    const allSelected = allIds.length > 0 && allIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !allIds.includes(id)));
    } else {
      setSelectedIds(Array.from(new Set([...selectedIds, ...allIds])));
    }
  }

  function selectOrderable() {
    const ids = requests
      .filter((r) => r.status === 'pending' || r.status === 'approved')
      .map((r) => r.id);
    setSelectedIds(ids);
  }

  function handleExportOrderExcel() {
    if (selectedRows.length === 0) {
      setMsg({ type: 'err', text: 'Excel sipariş listesi için en az 1 talep seçin.' });
      return;
    }
    const xml = buildOrderExcelXml(selectedRows, consolidateExport);
    const blob = new Blob(['\uFEFF' + xml], {
      type: 'application/vnd.ms-excel;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `downtown-teknik-siparis-listesi-${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg({
      type: 'ok',
      text: `${selectedRows.length} talep siparişe hazır Excel dosyası olarak indirildi.`,
    });
  }

  async function handleBulkStatus(nextStatus: RequestStatus) {
    if (!canReview || selectedIds.length === 0) return;
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('material_requests')
        .update({ status: nextStatus, reviewed_by: profile?.id ?? null })
        .in('id', selectedIds);
      if (error) throw error;
      setMsg({
        type: 'ok',
        text: `${selectedIds.length} talep "${STATUS_META[nextStatus].label}" olarak güncellendi.`,
      });
      setSelectedIds([]);
      await reload();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Toplu güncelleme başarısız.' });
    }
  }

  async function handleSingleStatus(row: MaterialRequestRow, nextStatus: RequestStatus, addToStock = false) {
    if (!canReview) return;
    let note: string | null = row.review_note;
    if (nextStatus === 'rejected') {
      const entered = window.prompt('Red sebebi (opsiyonel):') ?? '';
      note = entered.trim() || null;
    }
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('material_requests')
        .update({ status: nextStatus, reviewed_by: profile?.id ?? null, review_note: note })
        .eq('id', row.id);
      if (error) throw error;

      if (addToStock && nextStatus === 'received' && row.inventory_item_id) {
        const { error: moveErr } = await supabase.rpc('rpc_record_stock_movement', {
          p_item_id: row.inventory_item_id,
          p_movement_type: 'in',
          p_quantity: Math.round(Number(row.quantity)),
          p_note: `Malzeme Talebi Teslim (${row.request_number})`,
        });
        if (moveErr) throw moveErr;
        await onStockUpdated();
      }

      setMsg({
        type: 'ok',
        text:
          addToStock && row.inventory_item_id
            ? `${row.request_number} teslim alındı ve ${Math.round(Number(row.quantity))} ${row.unit} stoğa eklendi.`
            : `${row.request_number} → ${STATUS_META[nextStatus].label}.`,
      });
      await reload();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Durum güncellenemedi.' });
    }
  }

  async function handleEditRequest(row: MaterialRequestRow) {
    const nextName = window.prompt('Malzeme adı:', row.item_name);
    if (nextName === null || !nextName.trim()) return;
    const nextQty = window.prompt('Miktar (tam sayı):', String(Math.round(Number(row.quantity))));
    if (nextQty === null) return;
    const parsedInt = Math.max(1, parseInt(nextQty.replace(/[^0-9]/g, ''), 10) || Math.round(Number(row.quantity)));
    const nextReason = window.prompt('Kullanım yeri / açıklama:', row.reason ?? '');
    if (nextReason === null) return;
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from('material_requests')
        .update({
          item_name: nextName.trim(),
          quantity: parsedInt,
          reason: nextReason.trim() || null,
        })
        .eq('id', row.id);
      if (error) throw error;
      setMsg({ type: 'ok', text: `${row.request_number} güncellendi.` });
      await reload();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Güncellenemedi.' });
    }
  }

  async function handleDeleteRequest(row: MaterialRequestRow) {
    if (!isAdmin) return;
    if (!window.confirm(`${row.request_number} (${row.item_name}) kalıcı olarak silinsin mi?`)) return;
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.from('material_requests').delete().eq('id', row.id);
      if (error) throw error;
      setSelectedIds((prev) => prev.filter((id) => id !== row.id));
      setMsg({ type: 'ok', text: `${row.request_number} silindi.` });
      await reload();
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Silinemedi.' });
    }
  }

  const filledCount = lines.filter((l) => l.item_name.trim().length > 0).length;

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

      {/* 1. Tek Satırda Hızlı & Çoklu Satır Eklemeli Malzeme Talebi Formu */}
      <form
        onSubmit={handleCreateBatchRequests}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-navy">
            <ClipboardList className="h-4 w-4" />
            Yeni Malzeme / Satın Alma Talebi (Çoklu Satır)
          </div>
          <span className="text-[11px] font-semibold text-slate-400">
            Miktar yalnızca tam sayıdır · Birden fazla kalemi aynı anda ekleyebilirsiniz
          </span>
        </div>

        {/* Stok kalemleri otomatik tamamlama listesi */}
        <datalist id="inventory-suggestions">
          {inventoryItems.map((i) => (
            <option key={i.id} value={i.name}>
              {i.code} (Mevcut: {i.current_stock} {i.unit})
            </option>
          ))}
        </datalist>

        {/* Sütun Başlıkları (masaüstü) */}
        <div className="hidden grid-cols-12 gap-2 px-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 lg:grid">
          <div className="col-span-4">Malzeme Adı *</div>
          <div className="col-span-1">Miktar *</div>
          <div className="col-span-2">Birim</div>
          <div className="col-span-3">Kullanım Yeri / Ekipman</div>
          <div className="col-span-1">Öncelik</div>
          <div className="col-span-1 text-right">Satır</div>
        </div>

        <div className="space-y-2">
          {lines.map((line, idx) => (
            <div
              key={line.key}
              className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200/80 bg-canvas/50 p-2 lg:grid-cols-12 lg:items-center lg:border-0 lg:bg-transparent lg:p-0"
            >
              <input
                type="text"
                list="inventory-suggestions"
                required={idx === 0}
                placeholder={`Malzeme adı (stoktan seçin veya yazın)...`}
                value={line.item_name}
                onChange={(e) => handleNameChange(line.key, e.target.value)}
                className="rounded-xl border border-slate-200 bg-canvas px-3 py-2 text-xs font-bold text-navy lg:col-span-4"
              />
              <input
                type="number"
                inputMode="numeric"
                step={1}
                min={1}
                required={Boolean(line.item_name.trim())}
                placeholder="Miktar"
                value={line.quantity}
                onKeyDown={(e) => {
                  if (e.key === '.' || e.key === ',' || e.key === 'e' || e.key === 'E' || e.key === '-') {
                    e.preventDefault();
                  }
                }}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/[^0-9]/g, '');
                  updateLine(line.key, { quantity: digitsOnly });
                }}
                onBlur={() => {
                  const n = parseInt(line.quantity, 10);
                  updateLine(line.key, { quantity: String(!n || n < 1 ? 1 : n) });
                }}
                className="rounded-xl border border-slate-200 bg-canvas px-3 py-2 text-xs font-extrabold text-navy tabular-nums lg:col-span-1"
              />
              <select
                value={line.unit}
                onChange={(e) => updateLine(line.key, { unit: e.target.value })}
                className="rounded-xl border border-slate-200 bg-canvas px-2.5 py-2 text-xs font-semibold text-slate-700 lg:col-span-2"
              >
                {UNIT_OPTIONS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Kullanım yeri (örn: Chiller-3, B2 Otopark)"
                value={line.reason}
                onChange={(e) => updateLine(line.key, { reason: e.target.value })}
                className="rounded-xl border border-slate-200 bg-canvas px-3 py-2 text-xs text-slate-700 lg:col-span-3"
              />
              <select
                value={line.urgency}
                onChange={(e) =>
                  updateLine(line.key, { urgency: e.target.value as 'normal' | 'urgent' })
                }
                className={`rounded-xl border px-2 py-2 text-xs font-bold lg:col-span-1 ${
                  line.urgency === 'urgent'
                    ? 'border-rose-300 bg-rose-50 text-rose-700'
                    : 'border-slate-200 bg-canvas text-slate-700'
                }`}
              >
                <option value="normal">Normal</option>
                <option value="urgent">ACİL</option>
              </select>
              <div className="flex justify-end lg:col-span-1">
                <button
                  type="button"
                  onClick={() => handleRemoveLine(line.key)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                  title="Satırı sil"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={handleAddLine}
            className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-navy/40 bg-navy-soft/40 px-3.5 py-2 text-xs font-extrabold text-navy hover:bg-navy-soft"
          >
            <Plus className="h-3.5 w-3.5" />
            Satır Ekle
          </button>

          <button
            type="submit"
            disabled={submitting || filledCount === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 text-xs font-bold text-white hover:bg-navy-hover disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {submitting
              ? 'Gönderiliyor...'
              : filledCount > 1
                ? `${filledCount} Kalem Talep Oluştur`
                : 'Malzeme Talebi Oluştur'}
          </button>
        </div>
      </form>

      {/* 2. Toplu Sipariş & Excel Aktarım Çubuğu */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'pending', 'approved', 'ordered', 'received', 'rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                  statusFilter === st
                    ? 'bg-navy text-white'
                    : 'border border-slate-200 bg-canvas text-slate-600 hover:bg-slate-100'
                }`}
              >
                {st === 'all' ? `Tümü (${requests.length})` : STATUS_META[st].label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={selectOrderable}
              className="rounded-xl border border-slate-200 bg-canvas px-3 py-1.5 text-xs font-bold text-navy hover:bg-slate-100"
            >
              Siparişe Hazırları Seç
            </button>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <input
                type="checkbox"
                checked={consolidateExport}
                onChange={(e) => setConsolidateExport(e.target.checked)}
                className="h-3.5 w-3.5 accent-navy"
              />
              Aynı malzemeleri topla
            </label>
            <button
              type="button"
              disabled={selectedRows.length === 0}
              onClick={handleExportOrderExcel}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Excel Sipariş Listesi ({selectedRows.length})
            </button>
            {canReview && selectedRows.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => handleBulkStatus('approved')}
                  className="inline-flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-900 hover:bg-sky-100"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Seçilileri Onayla
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkStatus('ordered')}
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700"
                >
                  <ShoppingCart className="h-3.5 w-3.5" />
                  Sipariş Verildi İşaretle
                </button>
              </>
            )}
          </div>
        </div>

        {/* Talep Tablosu */}
        <div className="mt-4 overflow-x-auto">
          {loading ? (
            <div className="py-8 text-center text-sm text-slate-400">Yükleniyor...</div>
          ) : filtered.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-400">
              Bu filtrede malzeme talebi bulunmuyor.
            </div>
          ) : (
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="bg-canvas text-[11px] font-extrabold uppercase text-slate-500">
                <tr>
                  <th className="w-9 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={
                        filtered.length > 0 && filtered.every((r) => selectedIds.includes(r.id))
                      }
                      onChange={toggleSelectAllFiltered}
                      className="h-4 w-4 accent-navy"
                    />
                  </th>
                  <th className="px-3 py-2.5">Talep / Malzeme</th>
                  <th className="px-3 py-2.5">Miktar</th>
                  <th className="px-3 py-2.5">Talep Eden &amp; Kullanım Yeri</th>
                  <th className="px-3 py-2.5">Durum</th>
                  <th className="px-3 py-2.5 text-right">İşlemler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((r) => {
                  const st = STATUS_META[r.status] ?? STATUS_META.pending;
                  const canEdit = isAdmin || (profile?.id === r.requested_by && r.status === 'pending');
                  return (
                    <tr key={r.id} className="hover:bg-canvas/50">
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(r.id)}
                          onChange={() => toggleSelect(r.id)}
                          className="h-4 w-4 accent-navy"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-extrabold text-navy">{r.item_name}</span>
                          {r.urgency === 'urgent' && (
                            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-700">
                              ACİL
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {r.request_number}
                          {r.item_code ? ` · ${r.item_code}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-extrabold text-slate-800 tabular-nums">
                        {Math.round(Number(r.quantity))} {r.unit}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-700">
                          {r.requester?.full_name ?? '-'} · {formatDate(r.created_at)}
                        </div>
                        {r.reason && <div className="text-[11px] text-slate-500">{r.reason}</div>}
                        {r.review_note && (
                          <div className="text-[11px] font-semibold text-rose-700">
                            Not: {r.review_note}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${st.cls}`}>
                          {st.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1">
                          {canReview && r.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleSingleStatus(r, 'approved')}
                              className="rounded-lg bg-sky-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-sky-700"
                            >
                              Onayla
                            </button>
                          )}
                          {canReview && (r.status === 'pending' || r.status === 'approved') && (
                            <button
                              type="button"
                              onClick={() => handleSingleStatus(r, 'ordered')}
                              className="rounded-lg bg-indigo-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-indigo-700"
                            >
                              Sipariş
                            </button>
                          )}
                          {canReview && r.status === 'ordered' && (
                            <button
                              type="button"
                              onClick={() => handleSingleStatus(r, 'received', Boolean(r.inventory_item_id))}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                            >
                              <PackageCheck className="h-3 w-3" />
                              {r.inventory_item_id ? 'Teslim + Stoğa Ekle' : 'Teslim Alındı'}
                            </button>
                          )}
                          {canReview && r.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleSingleStatus(r, 'rejected')}
                              className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                              title="Reddet"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleEditRequest(r)}
                              className="rounded-lg border border-slate-200 bg-white p-1 text-navy hover:bg-slate-50"
                              title="Düzenle"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteRequest(r)}
                              className="rounded-lg border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100"
                              title="Sil (Yalnızca Admin)"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
