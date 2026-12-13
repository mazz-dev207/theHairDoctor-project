export const SERVICES = [
  { id: "srv-tuns-45", name: "Tuns", price: 40, duration: 45 },
  { id: "srv-tuns-model", name: "Tuns + model", price: 40, duration: 60 },
  { id: "srv-tuns-barba", name: "Tuns + barbă", price: 50, duration: 60 },
  {
    id: "srv-tuns-barba-model",
    name: "Tuns + barbă + model",
    price: 50,
    duration: 60,
  },
];

export function getService(serviceId) {
  return SERVICES.find((service) => service.id === serviceId);
}
