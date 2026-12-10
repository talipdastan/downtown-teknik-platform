import 'package:flutter_test/flutter_test.dart';

import 'package:avm_tech_platform/features/work_tracking/data/models/extra_models.dart';

void main() {
  Map<String, dynamic> baseWorkOrder(Map<String, dynamic>? ticket) => {
        'id': 'wo-1',
        'ticket_id': 't-1',
        'department_id': 'd-1',
        'status': 'assigned',
        'created_by': 'u-1',
        'created_at': '2026-12-10T06:00:00Z',
        'departments': {'name': 'Elektrik'},
        'tickets': ticket,
      };

  group('WorkOrderView.fromJson', () {
    test('uses floor and location when predefined location is present', () {
      final view = WorkOrderView.fromJson(baseWorkOrder({
        'ticket_number': 'ARZ-2026-0001',
        'description': 'Aydınlatma arızası',
        'priority': 'normal',
        'status': 'assigned',
        'custom_location': 'Görmezden gelinmeli',
        'locations': {
          'name': 'Ana Koridor',
          'floors': {'name': 'Zemin Kat'},
        },
        'categories': {'name': 'Aydınlatma'},
      }));

      expect(view.locationLabel, 'Zemin Kat - Ana Koridor');
      expect(view.categoryName, 'Aydınlatma');
    });

    test('falls back to custom_location when locations is null', () {
      final view = WorkOrderView.fromJson(baseWorkOrder({
        'ticket_number': 'ARZ-2026-0002',
        'description': 'Kapı kolu arızalı',
        'priority': 'high',
        'status': 'in_progress',
        'custom_location': '1. Kat - Mağaza Önü',
        'custom_category': 'Kapı / Kilit',
        'locations': null,
        'categories': null,
      }));

      expect(view.locationLabel, '1. Kat - Mağaza Önü');
      expect(view.categoryName, 'Kapı / Kilit');
    });

    test('returns null when both predefined and custom location are blank', () {
      final view = WorkOrderView.fromJson(baseWorkOrder({
        'ticket_number': 'ARZ-2026-0003',
        'description': 'Genel kontrol',
        'priority': 'low',
        'status': 'assigned',
        'custom_location': '   ',
        'custom_category': '',
        'locations': null,
        'categories': null,
      }));

      expect(view.locationLabel, isNull);
      expect(view.categoryName, isNull);
    });
  });
}
