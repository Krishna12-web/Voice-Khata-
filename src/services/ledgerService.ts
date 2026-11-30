import { supabase } from './supabase'
import type { Customer } from './customerMatcher'

export type Kind = 'credit' | 'payment'

export interface Entry {
  id: string
  customer_id: string
  transaction_type: Kind
  amount: number
  created_at: string
  voided_at: string | null
  customers?: { customer_name: string } | null
}

// Module-level shop cache (cleared on logout)
let shop: { id: string; shop_name: string } | null = null

export const clearShop = (): void => { shop = null }

export async function getShop(): Promise<{ id: string; shop_name: string }> {
  if (shop) return shop
  const { data, error } = await supabase.from('shops').select('id,shop_name').single()
  if (error) throw error
  shop = data as { id: string; shop_name: string }
  return shop
}

/** Balances come from the DB view (credit − payment, voided excluded). */
export async function loadCustomers(): Promise<Customer[]> {
  const { data, error } = await supabase.from('customer_balances').select('*')
  if (error) throw error
  return (data ?? []) as Customer[]
}

export async function addCustomer(name: string): Promise<Customer> {
  const s = await getShop()
  const { data, error } = await supabase
    .from('customers')
    .insert({ shop_id: s.id, customer_name: name })
    .select()
    .single()
  if (error) throw error
  return { ...(data as Omit<Customer, 'balance' | 'last_entry_at'>), balance: 0, last_entry_at: null }
}

/** UUID is generated before confirmation → idempotent on retry (conflict = no-op). */
export async function addEntry(e: {
  id: string
  customer_id: string
  type: Kind
  amount: number
}): Promise<void> {
  const s = await getShop()
  const { error } = await supabase.from('ledger_entries').insert({
    id: e.id,
    shop_id: s.id,
    customer_id: e.customer_id,
    transaction_type: e.type,
    amount: e.amount,
  })
  // 23505 = unique_violation → already saved on a prior retry, treat as success
  if (error && error.code !== '23505') throw error
}

export async function entriesFor(cid: string, limit = 50): Promise<Entry[]> {
  const { data, error } = await supabase
    .from('ledger_entries')
    .select('id,customer_id,transaction_type,amount,created_at,voided_at')
    .eq('customer_id', cid)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return (data ?? []) as Entry[]
}

export async function lastEntry(): Promise<Entry | null> {
  const { data, error } = await supabase
    .from('ledger_entries')
    .select('id,customer_id,transaction_type,amount,created_at,voided_at,customers(customer_name)')
    .is('voided_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data as unknown as Entry | null
}

export async function voidEntry(id: string): Promise<void> {
  const { error } = await supabase
    .from('ledger_entries')
    .update({ voided_at: new Date().toISOString() })
    .eq('id', id)
    .is('voided_at', null)
  if (error) throw error
}

export async function setPhone(cid: string, phone: string): Promise<void> {
  const { error } = await supabase
    .from('customers')
    .update({ phone_number: phone })
    .eq('id', cid)
  if (error) throw error
}
