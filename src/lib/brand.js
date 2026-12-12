export const BRAND = "The HairDoctor";

export const CONTACT_PHONE =
  import.meta.env.VITE_BARBER_PHONE?.trim() || "+40700000000";
export const CONTACT_PHONE_LABEL =
  import.meta.env.VITE_BARBER_PHONE_LABEL?.trim() ||
  (CONTACT_PHONE === "+40700000000" ? "0700 000 000" : CONTACT_PHONE);

function internationalNumber(phone) {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.length === 10 && digits.startsWith("0"))
    return `40${digits.slice(1)}`;
  return digits;
}

export function phoneLink(phone) {
  return `tel:+${internationalNumber(phone)}`;
}

export function whatsappLink(phone, message) {
  const base = `https://wa.me/${internationalNumber(phone)}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
