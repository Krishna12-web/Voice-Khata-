import type { Customer } from './customerMatcher'

export function whatsappLink(c: Customer, shopName: string): string {
  const p = (c.phone_number || '').replace(/\D/g, '')
  const num = p.length === 10 ? '91' + p : p
  const bal = c.balance.toLocaleString('en-IN')
  const msg =
    `Namaste ${c.customer_name} ji, ${shopName || 'hamari dukaan'} mein aapka ` +
    `${bal} rupaye baaki hai. Kripya jaldi bhugtan karein. Dhanyavad. 🙏`
  return `https://wa.me/${num}?text=${encodeURIComponent(msg)}`
}
