// Synthetic, fixed week for the screenshot suite. Keep the queue and the
// calendar's occupied days in sync, including the exclusive end of each event.
export const visualDay = '2035-05-15'; // Tuesday
const shift = (date, days) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
const id = number => 'a150000' + number + '-ced0-4000-8000-000000000000';
const createdAt = Date.parse('2035-05-01T17:00Z');

function stay(number, dogName, start, end, status = 'approved') {
  const first = shift(visualDay, start);
  const last = shift(visualDay, end);
  return {
    id: id(number), status, first, last, service: 'boarding', dogs: 1,
    email: 'guest@example.invalid', channel: 'website', createdAt, ownerNotifiedAt: createdAt,
    includeDateYear: true, details: {
      dogName, weight: 14, crateTrained: true, dropoff: first + 'T08:30', pickup: last + 'T17:15',
    },
    ...(status !== 'pending' && { confirmationEmail: {
      approvedAt: createdAt, nextAttempt: createdAt, sentAt: createdAt,
    } }),
  };
}

const pair = stay(1, 'Piper', 3, 5, 'pending');
export const pending = {
  ...pair, dogs: 2, channel: 'text', customerPhone: '+14025550143',
  details: { ...pair.details, additionalDogs: [{ dogName: 'Louie', weight: 9, crateTrained: false }] },
};
export const boarding = stay(2, 'Hazel', 0, 4);
export const declined = { ...stay(3, 'Benny', 0, 1, 'declined'), channel: 'nextdoor' };
const visits = Array.from({ length: 8 }, (_, i) => shift(visualDay, i * 7));
const weekly = {
  ...stay(4, 'Maple', 0, 0), service: 'daycare', last: visits.at(-1), visits, ongoing: [2],
};
export const requests = [pending, boarding, declined, weekly, stay(5, 'Otis', -3, 1)];
export const drive = {
  id: id(6), revision: id(7), date: visualDay, title: 'Pick up Maple',
  kind: 'Drive', start: '08:00', end: '08:30',
};

export const events = requests.filter(r => r.status === 'approved').flatMap(r =>
  (r.visits ?? [r.first]).map(date => ({
    id: r.id + '-' + date, status: 'confirmed', start: { date },
    end: { date: shift(r.visits ? date : r.last, 1) },
    extendedProperties: { private: { dogDenBooking: r.id, service: r.service, dogs: String(r.dogs) } },
  })));
