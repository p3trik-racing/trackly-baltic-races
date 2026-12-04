import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const ACCOUNTING_COLUMNS = [
  "type", "id", "created_at", "paid_at", "status", "payment_status", "item_title", "item_date",
  "seller_legal_name", "seller_reg_or_tax_no", "seller_vat_no", "seller_country", "seller_type",
  "customer_name", "customer_email", "quantity", "total_amount", "platform_fee", "organiser_amount",
  "currency", "refunded", "stripe_payment_intent_id", "stripe_refund_id", "stripe_transfer_id",
  "transferred_at", "stripe_dispute_id",
] as const;

// UTC instant of 00:00 Europe/Riga on the given day (same offset method as rigaTime()).
function rigaMidnight(y: number, m: number): string {
  const guess = Date.UTC(y, m - 1, 1, 0, 0, 0);
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Riga", hour: "2-digit", hour12: false });
  const rigaHour = Number(fmt.format(new Date(guess))) % 24;
  const offset = ((rigaHour - new Date(guess).getUTCHours() + 24) % 24) * 36e5;
  return new Date(guess - offset).toISOString();
}

const n2 = (v: unknown) => (v == null || v === "" ? "" : Number(v).toFixed(2));
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : "");

export async function buildAccountingRows(month: string) {
  const [y, m] = month.split("-").map(Number);
  const from = rigaMidnight(y, m);
  const to = m === 12 ? rigaMidnight(y + 1, 1) : rigaMidnight(y, m + 1);
  const db = supabaseAdmin as any;
  const [b, s, r] = await Promise.all([
    db.from("bookings").select("*, events(title,date,organiser_id)").gte("created_at", from).lt("created_at", to).order("created_at"),
    db.from("slot_bookings").select("*, venue_slots(date, venues(name,owner_id))").gte("created_at", from).lt("created_at", to).order("created_at"),
    db.from("race_tickets").select("*, race_ticket_types(round_date, competitions(name))").gte("created_at", from).lt("created_at", to).order("created_at"),
  ]);
  if (b.error || s.error || r.error) throw new Error((b.error || s.error || r.error).message);
  const ids = new Set<string>();
  (b.data ?? []).forEach((x: any) => x.events?.organiser_id && ids.add(x.events.organiser_id));
  (s.data ?? []).forEach((x: any) => x.venue_slots?.venues?.owner_id && ids.add(x.venue_slots.venues.owner_id));
  const tax = new Map<string, any>();
  if (ids.size) {
    const { data } = await db.from("organiser_tax_details")
      .select("user_id,legal_name,tax_id_or_reg_no,vat_no,country,seller_type").in("user_id", [...ids]);
    (data ?? []).forEach((t: any) => tax.set(t.user_id, t));
  }
  const seller = (id?: string | null) => {
    const t = id ? tax.get(id) : null;
    return {
      seller_legal_name: t?.legal_name ?? "", seller_reg_or_tax_no: t?.tax_id_or_reg_no ?? "",
      seller_vat_no: t?.vat_no ?? "", seller_country: t?.country ?? "", seller_type: t?.seller_type ?? "",
    };
  };
  const rows: Record<string, string>[] = [];
  for (const x of b.data ?? []) rows.push({
    type: "event_booking", id: x.id, created_at: iso(x.created_at),
    paid_at: x.stripe_payment_intent_id ? iso(x.created_at) : "", status: x.status ?? "", payment_status: "",
    item_title: x.events?.title ?? "", item_date: x.events?.date ?? "", ...seller(x.events?.organiser_id),
    customer_name: x.attendee_name ?? "", customer_email: x.attendee_email ?? "", quantity: String(x.ticket_count ?? ""),
    total_amount: n2(x.total_price), platform_fee: n2(x.platform_fee), organiser_amount: n2(x.organiser_payout),
    currency: "EUR", refunded: x.stripe_refund_id ? "yes" : "no", stripe_payment_intent_id: x.stripe_payment_intent_id ?? "",
    stripe_refund_id: x.stripe_refund_id ?? "", stripe_transfer_id: x.stripe_transfer_id ?? "",
    transferred_at: iso(x.transferred_at), stripe_dispute_id: x.stripe_dispute_id ?? "",
  });
  for (const x of s.data ?? []) rows.push({
    type: "slot_booking", id: x.id, created_at: iso(x.created_at), paid_at: iso(x.paid_at),
    status: x.status ?? "", payment_status: x.payment_status ?? "",
    item_title: x.venue_slots?.venues?.name ?? "", item_date: x.venue_slots?.date ?? "", ...seller(x.venue_slots?.venues?.owner_id),
    customer_name: x.attendee_name ?? "", customer_email: x.attendee_email ?? "", quantity: String(x.spots ?? ""),
    total_amount: n2(x.amount), platform_fee: n2(x.platform_fee), organiser_amount: n2(Number(x.amount ?? 0) - Number(x.platform_fee ?? 0)),
    currency: "EUR", refunded: x.stripe_refund_id ? "yes" : "no", stripe_payment_intent_id: x.stripe_payment_intent_id ?? "",
    stripe_refund_id: x.stripe_refund_id ?? "", stripe_transfer_id: x.stripe_transfer_id ?? "",
    transferred_at: iso(x.transferred_at), stripe_dispute_id: x.stripe_dispute_id ?? "",
  });
  for (const x of r.data ?? []) rows.push({
    type: "race_ticket", id: x.id, created_at: iso(x.created_at), paid_at: iso(x.paid_at),
    status: x.status ?? "", payment_status: x.payment_status ?? "",
    item_title: x.race_ticket_types?.competitions?.name ?? "", item_date: x.race_ticket_types?.round_date ?? "", ...seller(null),
    customer_name: x.holder_name ?? "", customer_email: x.email ?? "", quantity: String(x.quantity ?? ""),
    total_amount: n2(x.amount), platform_fee: n2(x.platform_fee), organiser_amount: n2(Number(x.amount ?? 0) - Number(x.platform_fee ?? 0)),
    currency: "EUR", refunded: x.stripe_refund_id ? "yes" : "no", stripe_payment_intent_id: x.stripe_payment_intent_id ?? "",
    stripe_refund_id: x.stripe_refund_id ?? "", stripe_transfer_id: "", transferred_at: "", stripe_dispute_id: x.stripe_dispute_id ?? "",
  });
  return rows.map((row) => Object.fromEntries(ACCOUNTING_COLUMNS.map((c) => [c, row[c] ?? ""])));
}
