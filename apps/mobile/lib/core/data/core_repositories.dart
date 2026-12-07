import 'package:avm_tech_platform/core/network/api_client.dart';
import 'package:avm_tech_platform/core/permissions/permission_models.dart';

/// Bildirim ekranı veri erişim katmanı.
class NotificationsRepository {
  const NotificationsRepository();

  Future<void> markRead(String notificationId) async {
    await Api.client
        .from('notifications')
        .update({'is_read': true})
        .eq('id', notificationId);
  }

  Future<void> markAllRead() async {
    await Api.client
        .from('notifications')
        .update({'is_read': true})
        .eq('user_id', Api.userId)
        .eq('is_read', false);
  }
}

/// Ekipman QR / Pasaport veri erişim katmanı.
class EquipmentPassportRepository {
  const EquipmentPassportRepository();

  Future<Map<String, dynamic>?> lookupByCode(String code) async {
    final res = await Api.client.rpc(
      'rpc_lookup_qr_target',
      params: {'p_code': code},
    );
    if (res is List && res.isNotEmpty) {
      return Map<String, dynamic>.from(res.first as Map);
    }
    if (res is Map) {
      return Map<String, dynamic>.from(res);
    }
    return null;
  }
}

/// Profil ve hesap yönetimi veri erişim katmanı.
class ProfileAccountRepository {
  const ProfileAccountRepository();

  Future<Map<String, dynamic>?> fetchOwnAccountRaw() async {
    final res = await Api.client.rpc('rpc_get_own_account');
    if (res is List && res.isNotEmpty) {
      return Map<String, dynamic>.from(res.first as Map);
    }
    return null;
  }

  Future<void> updateOwnAccount({
    required String fullName,
    required String? phone,
    required String? email,
    String? currentPassword,
    String? newPassword,
  }) async {
    await Api.client.rpc(
      'rpc_update_own_account',
      params: {
        'p_full_name': fullName,
        'p_phone': phone,
        'p_email': email,
        if (currentPassword != null) 'p_current_password': currentPassword,
        if (newPassword != null) 'p_new_password': newPassword,
      },
    );
  }
}

/// Personel & Yetki Yönetimi ekranı veri erişim katmanı.
class UsersManagementRepository {
  const UsersManagementRepository();

  Future<List<ProfileModel>> fetchAllUsers() async {
    final data = await Api.client
        .from('profiles')
        .select(
            'id, full_name, phone, role, custom_role, approval_status, department_id, permissions, created_at, departments(name)')
        .order('created_at', ascending: false);
    return (data as List)
        .map((e) => ProfileModel.fromJson(Map<String, dynamic>.from(e as Map)))
        .toList();
  }

  Future<List<({String id, String name})>> fetchActiveDepartments() async {
    final data = await Api.client
        .from('departments')
        .select('id, name')
        .eq('is_active', true)
        .order('name');
    return (data as List)
        .map((e) => (
              id: (e as Map)['id'] as String,
              name: e['name'] as String,
            ))
        .toList();
  }

  Future<void> createUser({
    required String fullName,
    required String? phone,
    required String? email,
    required String password,
    required String role,
    required String? departmentId,
    required String? customRole,
  }) async {
    await Api.client.rpc(
      'rpc_admin_create_user',
      params: {
        'p_full_name': fullName,
        'p_phone': phone,
        'p_email': email,
        'p_password': password,
        'p_role': role,
        'p_department_id': departmentId,
        'p_custom_role': customRole,
      },
    );
  }

  Future<void> setApprovalStatus(String userId, String status) async {
    await Api.client.rpc(
      'rpc_set_user_approval_status',
      params: {'p_user_id': userId, 'p_status': status},
    );
  }

  Future<void> approveUser({
    required String userId,
    required String role,
    required String? departmentId,
    required String? customRole,
  }) async {
    await Api.client.rpc(
      'rpc_approve_user',
      params: {
        'p_user_id': userId,
        'p_role': role,
        'p_department_id': departmentId,
        'p_custom_role': customRole,
      },
    );
  }

  Future<void> updateUser({
    required String userId,
    required String fullName,
    required String? phone,
    required String? email,
    required String? newPassword,
    required String role,
    required String? customRole,
    required String? departmentId,
    required String approvalStatus,
  }) async {
    await Api.client.rpc(
      'rpc_admin_update_user',
      params: {
        'p_user_id': userId,
        'p_full_name': fullName,
        'p_phone': phone,
        'p_email': email,
        'p_new_password': newPassword,
        'p_role': role,
        'p_custom_role': customRole,
        'p_department_id': departmentId,
        'p_approval_status': approvalStatus,
      },
    );
  }

  Future<void> updateUserPermissions(
    String userId,
    Map<String, dynamic> permissions,
  ) async {
    await Api.client.rpc(
      'rpc_update_user_permissions',
      params: {
        'p_user_id': userId,
        'p_permissions': permissions,
      },
    );
  }
}

/// CMMS Merkezi (Bakım Checklist, Vardiya Devir, Stok & Malzeme Talepleri) veri katmanı.
class CmmsHubRepository {
  const CmmsHubRepository();

  Future<List<Map<String, dynamic>>> fetchMaintenancePlans() async {
    final data = await Api.client
        .from('maintenance_plans')
        .select(
            'id, title, frequency, checklist, next_due_date, status, equipments(code, name)')
        .order('next_due_date', ascending: true);
    return (data as List)
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
  }

  Future<Map<String, dynamic>?> completeMaintenanceExecution({
    required String planId,
    required List<Map<String, dynamic>> checklistResults,
    required String? notes,
    required bool createTicketOnIssue,
  }) async {
    final res = await Api.client.rpc(
      'rpc_complete_maintenance_execution',
      params: {
        'p_plan_id': planId,
        'p_checklist_results': checklistResults,
        'p_notes': notes,
        'p_create_ticket_on_issue': createTicketOnIssue,
      },
    );
    return res is Map ? Map<String, dynamic>.from(res) : null;
  }

  Future<void> deleteMaintenancePlan(String planId) async {
    await Api.client.from('maintenance_plans').delete().eq('id', planId);
  }

  Future<List<Map<String, dynamic>>> fetchShiftHandovers({
    required String? searchQuery,
    required String? exactDateIso,
    required String weekAgoIso,
  }) async {
    var query = Api.client.from('shift_handovers').select(
        'id, outgoing_user_id, shift_date, shift_type, branch_group, summary_notes, completed_work, pending_work, important_notes, target_recipients, status, outgoing:profiles!shift_handovers_outgoing_user_id_fkey(full_name), shift_handover_reads(user_id, read_at)');

    final q = searchQuery?.trim() ?? '';
    if (q.length >= 2) {
      final esc = q.replaceAll(RegExp(r'[%_,()]'), ' ').trim();
      query = query.or(
        'completed_work.ilike.%$esc%,pending_work.ilike.%$esc%,important_notes.ilike.%$esc%,summary_notes.ilike.%$esc%',
      );
    } else if (exactDateIso != null) {
      query = query.eq('shift_date', exactDateIso);
    } else {
      query = query.gte('shift_date', weekAgoIso);
    }

    final data = await query
        .order('shift_date', ascending: false)
        .order('handed_over_at', ascending: false)
        .limit(60);
    return (data as List)
        .map((e) => Map<String, dynamic>.from(e as Map))
        .toList();
  }

  Future<({String branchGroup, List<Map<String, dynamic>> schedules})>
      fetchStaffShiftContext(
    String profileId,
    String? departmentName,
    String twoDaysAgoIso,
  ) async {
    final staff = await Api.client
        .from('shift_staff')
        .select('id, branch_group')
        .eq('profile_id', profileId)
        .eq('is_active', true)
        .maybeSingle();

    if (staff != null) {
      final branch = staff['branch_group']?.toString() ?? 'all';
      final scData = await Api.client
          .from('shift_schedules')
          .select('shift_date, shift_code, is_night_on_call')
          .eq('staff_id', staff['id'])
          .gte('shift_date', twoDaysAgoIso);
      final scheds = (scData as List)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList();
      return (branchGroup: branch, schedules: scheds);
    }

    final dept = (departmentName ?? '').toLowerCase();
    var branch = 'all';
    if (dept.contains('elektrik')) {
      branch = 'electrical';
    } else if (dept.contains('mekanik') ||
        dept.contains('havuz') ||
        dept.contains('inşaat') ||
        dept.contains('insaat')) {
      branch = 'mechanical';
    }
    return (branchGroup: branch, schedules: const <Map<String, dynamic>>[]);
  }

  Future<void> createShiftHandover({
    required String shiftDate,
    required String shiftType,
    required String? branchGroup,
    required String? completedWork,
    required String? pendingWork,
    required String? importantNotes,
  }) async {
    await Api.client.rpc(
      'rpc_create_shift_handover',
      params: {
        'p_shift_date': shiftDate,
        'p_shift_type': shiftType,
        'p_branch_group': branchGroup,
        'p_completed_work': completedWork,
        'p_pending_work': pendingWork,
        'p_important_notes': importantNotes,
      },
    );
  }

  Future<void> updateShiftHandover(
    String id,
    Map<String, dynamic> payload,
  ) async {
    await Api.client.from('shift_handovers').update(payload).eq('id', id);
  }

  Future<void> markHandoverRead(String handoverId, String userId) async {
    await Api.client.from('shift_handover_reads').upsert(
      {'handover_id': handoverId, 'user_id': userId},
      onConflict: 'handover_id,user_id',
    );
  }

  Future<void> deleteShiftHandover(String id) async {
    await Api.client.from('shift_handovers').delete().eq('id', id);
  }

  Future<
      ({
        List<Map<String, dynamic>> items,
        List<Map<String, dynamic>> requests,
      })> fetchInventoryAndRequests() async {
    final results = await Future.wait([
      Api.client
          .from('inventory_items')
          .select(
              'id, code, name, unit, current_stock, min_stock, shelf_location')
          .eq('is_active', true)
          .order('name'),
      Api.client
          .from('material_requests')
          .select(
              'id, request_number, item_name, category, quantity, unit, urgency, reason, status, created_at, requester:profiles!material_requests_requested_by_fkey(full_name)')
          .order('created_at', ascending: false)
          .limit(80),
    ]);
    return (
      items: (results[0] as List)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList(),
      requests: (results[1] as List)
          .map((e) => Map<String, dynamic>.from(e as Map))
          .toList(),
    );
  }

  Future<void> insertMaterialRequests(List<Map<String, dynamic>> rows) async {
    await Api.client.from('material_requests').insert(rows);
  }

  Future<void> updateMaterialRequestStatus(
    String id,
    String nextStatus,
    String? reviewerId,
  ) async {
    await Api.client
        .from('material_requests')
        .update({'status': nextStatus, 'reviewed_by': reviewerId}).eq('id', id);
  }
}
