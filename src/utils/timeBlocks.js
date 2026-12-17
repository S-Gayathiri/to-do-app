export const TIME_BLOCKS = [
  { id: 'morning', label: 'Morning', icon: '🌅', defaultTime: '09:00', color: 'bg-amber-50 text-amber-900 border-amber-200' },
  { id: 'afternoon', label: 'Afternoon', icon: '☀️', defaultTime: '14:00', color: 'bg-blue-50 text-blue-900 border-blue-200' },
  { id: 'evening', label: 'Evening', icon: '🌇', defaultTime: '19:00', color: 'bg-orange-50 text-orange-900 border-orange-200' },
  { id: 'night', label: 'Night', icon: '🌙', defaultTime: '21:00', color: 'bg-indigo-50 text-indigo-900 border-indigo-200' },
];

export const HOURLY_TIMES = {
  morning: [
    { label: '6 AM', value: '06:00' },
    { label: '7 AM', value: '07:00' },
    { label: '8 AM', value: '08:00' },
    { label: '9 AM', value: '09:00' },
    { label: '10 AM', value: '10:00' },
    { label: '11 AM', value: '11:00' },
  ],
  afternoon: [
    { label: '12 PM', value: '12:00' },
    { label: '1 PM', value: '13:00' },
    { label: '2 PM', value: '14:00' },
    { label: '3 PM', value: '15:00' },
    { label: '4 PM', value: '16:00' },
  ],
  evening: [
    { label: '5 PM', value: '17:00' },
    { label: '6 PM', value: '18:00' },
    { label: '7 PM', value: '19:00' },
    { label: '8 PM', value: '20:00' },
  ],
  night: [
    { label: '9 PM', value: '21:00' },
    { label: '10 PM', value: '22:00' },
    { label: '11 PM', value: '23:00' },
  ]
};
