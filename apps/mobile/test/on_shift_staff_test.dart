import 'package:flutter_test/flutter_test.dart';
import 'package:avm_tech_platform/core/shifts/on_shift_staff_provider.dart';

void main() {
  group('resolveActiveShiftSlot', () {
    test('07:30-15:29 arasi Sabah vardiyasi doner', () {
      expect(
        resolveActiveShiftSlot(DateTime(2027, 1, 10, 7, 30)),
        ActiveShiftSlot.morning,
      );
      expect(
        resolveActiveShiftSlot(DateTime(2027, 1, 10, 15, 29)),
        ActiveShiftSlot.morning,
      );
    });

    test('15:30-23:29 arasi Aksam vardiyasi doner', () {
      expect(
        resolveActiveShiftSlot(DateTime(2027, 1, 10, 15, 30)),
        ActiveShiftSlot.evening,
      );
      expect(
        resolveActiveShiftSlot(DateTime(2027, 1, 10, 23, 29)),
        ActiveShiftSlot.evening,
      );
    });

    test('23:30-07:29 arasi Gece nobetcisi doner', () {
      expect(
        resolveActiveShiftSlot(DateTime(2027, 1, 10, 23, 30)),
        ActiveShiftSlot.night,
      );
      expect(
        resolveActiveShiftSlot(DateTime(2027, 1, 10, 7, 29)),
        ActiveShiftSlot.night,
      );
    });
  });

  group('sanitizePhoneForDialer', () {
    test('bosluk ve parantezleri temizleyip + isaretini korur', () {
      expect(sanitizePhoneForDialer('+90 (532) 123 45 67'), '+905321234567');
      expect(sanitizePhoneForDialer('0532-123-45-67'), '05321234567');
      expect(sanitizePhoneForDialer('   '), '');
      expect(sanitizePhoneForDialer(null), '');
    });
  });

  group('filterOnShiftStaff', () {
    const items = [
      OnShiftStaffItem(
        staffId: '1',
        fullName: 'ERGÜN ÖZÇELİK',
        department: 'HAVUZ - MEKANİK',
        phone: '0532 111 22 33',
        shiftCode: 'S',
        isNightOnCall: false,
        sortOrder: 10,
      ),
      OnShiftStaffItem(
        staffId: '2',
        fullName: 'AHMET TOSUN',
        department: 'ELEKTRİK',
        phone: '0533 222 33 44',
        shiftCode: 'A',
        isNightOnCall: true,
        sortOrder: 50,
      ),
      OnShiftStaffItem(
        staffId: '3',
        fullName: 'HAKAN KAYA',
        department: 'MEKANİK',
        phone: null,
        shiftCode: 'HT',
        isNightOnCall: false,
        sortOrder: 30,
      ),
    ];

    test('Sabah, Aksam ve Gece filtreleri dogru calisir', () {
      final morning = filterOnShiftStaff(items, ActiveShiftSlot.morning);
      expect(morning.length, 1);
      expect(morning.first.fullName, 'ERGÜN ÖZÇELİK');

      final evening = filterOnShiftStaff(items, ActiveShiftSlot.evening);
      expect(evening.length, 1);
      expect(evening.first.fullName, 'AHMET TOSUN');

      final night = filterOnShiftStaff(items, ActiveShiftSlot.night);
      expect(night.length, 1);
      expect(night.first.fullName, 'AHMET TOSUN');
    });
  });
}
