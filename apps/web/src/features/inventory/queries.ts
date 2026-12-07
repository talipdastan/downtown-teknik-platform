import { createClient } from '@/core/supabase/client';

export async function fetchInventoryData<TItem, TMovement>(): Promise<{
  items: TItem[];
  movements: TMovement[];
}> {
  const supabase = createClient();
  const [iRes, mRes] = await Promise.all([
    supabase
      .from('inventory_items')
      .select(
        'id, code, name, category, unit, current_stock, min_stock, unit_cost, shelf_location'
      )
      .eq('is_active', true)
      .order('name'),
    supabase
      .from('stock_movements')
      .select(
        'id, movement_type, quantity, note, created_at, inventory_items(code, name, unit), profiles(full_name)'
      )
      .order('created_at', { ascending: false })
      .limit(40),
  ]);
  if (iRes.error) throw iRes.error;
  if (mRes.error) throw mRes.error;
  return {
    items: (iRes.data as TItem[]) ?? [],
    movements: (mRes.data as unknown as TMovement[]) ?? [],
  };
}

export async function updateInventoryItem(
  id: string,
  payload: {
    name: string;
    min_stock: number;
    shelf_location: string | null;
  }
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('inventory_items')
    .update(payload)
    .eq('id', id);
  if (error) throw error;
}

export async function deleteInventoryItem(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('inventory_items').delete().eq('id', id);
  if (error) throw error;
}

export async function createInventoryItem(payload: {
  code: string;
  name: string;
  category: string;
  unit: string;
  current_stock: number;
  min_stock: number;
  unit_cost: number;
  shelf_location: string | null;
  created_by: string | null;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('inventory_items').insert(payload);
  if (error) throw error;
}

export async function recordStockMovement(params: {
  itemId: string;
  movementType: 'in' | 'out' | 'adjustment';
  quantity: number;
  note: string | null;
}): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.rpc('rpc_record_stock_movement', {
    p_item_id: params.itemId,
    p_movement_type: params.movementType,
    p_quantity: params.quantity,
    p_note: params.note,
  });
  if (error) throw error;
}
