export const SERVICES = [
  { id: "srv-tuns", name: "Tuns", price: 30, duration: 60 },
  { id: "srv-fade", name: "Tuns Fade", price: 40, duration: 60 },
  {
    id: "srv-fade-wash",
    name: "Tuns Fade + Spălare",
    price: 50,
    duration: 60,
  },
];

const legacyServiceIds = new Map([
  ["tuns", "srv-tuns"],
  ["fade", "srv-fade"],
  ["fade-spalare", "srv-fade-wash"],
]);

export function getService(serviceId) {
  const canonicalId = legacyServiceIds.get(serviceId) ?? serviceId;
  return SERVICES.find((service) => service.id === canonicalId);
}
