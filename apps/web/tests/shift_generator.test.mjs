import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeShiftCoverage,
  generateMonthlyShiftPlan,
} from '../src/features/shifts/shiftGenerator.ts';

const SAMPLE_STAFF = [
  { id: '1', full_name: 'ERGÜN ÖZÇELİK', department: 'HAVUZ - MEKANİK', branch_group: 'mechanical', phone: '05320000001', day_off_weekday: 0, initial_shift: 'A', is_night_on_call_eligible: false, night_on_call_order: 0, sort_order: 10, is_active: true },
  { id: '2', full_name: 'EROL ÇAVUŞOĞLU', department: 'MEKANİK', branch_group: 'mechanical', phone: '05320000002', day_off_weekday: 6, initial_shift: 'S', is_night_on_call_eligible: false, night_on_call_order: 0, sort_order: 20, is_active: true },
  { id: '3', full_name: 'HAKAN KAYA', department: 'MEKANİK', branch_group: 'mechanical', phone: '05320000003', day_off_weekday: 5, initial_shift: 'A', is_night_on_call_eligible: false, night_on_call_order: 0, sort_order: 30, is_active: true },
  { id: '4', full_name: 'YAKUP TARHAN', department: 'İNŞAAT', branch_group: 'mechanical', phone: '05320000004', day_off_weekday: 6, initial_shift: 'S', is_night_on_call_eligible: false, night_on_call_order: 0, sort_order: 40, is_active: true },
  { id: '5', full_name: 'AHMET TOSUN', department: 'ELEKTRİK', branch_group: 'electrical', phone: '05320000005', day_off_weekday: 0, initial_shift: 'S', is_night_on_call_eligible: true, night_on_call_order: 3, sort_order: 50, is_active: true },
  { id: '6', full_name: 'UĞUR TURAN', department: 'ELEKTRİK', branch_group: 'electrical', phone: '05320000006', day_off_weekday: 3, initial_shift: 'A', is_night_on_call_eligible: true, night_on_call_order: 4, sort_order: 60, is_active: true },
  { id: '7', full_name: 'GÖKHAN TOSUN', department: 'ELEKTRİK', branch_group: 'electrical', phone: '05320000007', day_off_weekday: 6, initial_shift: 'A', is_night_on_call_eligible: true, night_on_call_order: 1, sort_order: 70, is_active: true },
  { id: '8', full_name: 'ÇAĞLAR BAYER', department: 'ELEKTRİK', branch_group: 'electrical', phone: '05320000008', day_off_weekday: 3, initial_shift: 'S', is_night_on_call_eligible: true, night_on_call_order: 2, sort_order: 80, is_active: true },
];

test('Ocak 2027 plani 8 personel x 31 gun = 248 kayit uretir ve 0 bos vardiya birakir', () => {
  const entries = generateMonthlyShiftPlan({
    year: 2027,
    month: 1,
    staff: SAMPLE_STAFF,
    usePrevMonthContinuation: false,
  });

  assert.equal(entries.length, 8 * 31);

  const warnings = analyzeShiftCoverage({
    year: 2027,
    month: 1,
    staff: SAMPLE_STAFF,
    entries,
  });
  assert.equal(warnings.length, 0);

  // Ergün (Pazar HT): 1-2 Ocak A, 3 Ocak HT, 4-9 Ocak S olmali
  const ergun = entries.filter((e) => e.staff_id === '1');
  assert.equal(ergun[0].shift_code, 'A');
  assert.equal(ergun[1].shift_code, 'A');
  assert.equal(ergun[2].shift_code, 'HT');
  assert.equal(ergun[3].shift_code, 'S');
});

test('Gece nobetcisi her gun tam 1 elektrik teknisyeni olarak atanir', () => {
  const entries = generateMonthlyShiftPlan({
    year: 2027,
    month: 1,
    staff: SAMPLE_STAFF,
    usePrevMonthContinuation: false,
  });

  for (let d = 1; d <= 31; d++) {
    const iso = `2027-01-${String(d).padStart(2, '0')}`;
    const nightCount = entries.filter((e) => e.shift_date === iso && e.is_night_on_call).length;
    assert.equal(nightCount, 1, `${iso} gununde 1 gece nobetcisi olmali`);
  }
});
