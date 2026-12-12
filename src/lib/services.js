export const SERVICES = [
  { id: "tuns", name: "Tuns", price: 30, duration: 60 },
  { id: "fade", name: "Tuns Fade", price: 40, duration: 60 },
  { id: "fade-spalare", name: "Tuns Fade + Spălare", price: 50, duration: 60 },
];

export function getService(serviceId) {
  return SERVICES.find((service) => service.id === serviceId);
}
