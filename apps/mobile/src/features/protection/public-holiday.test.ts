import { expect, test } from 'vitest';
import { publicHoliday } from './public-holiday';
test('only known public holidays may enter a request', () => {
  expect(publicHoliday('Christmas Day')).toBe('Christmas Day');
  expect(publicHoliday('Christmas Day with Jane')).toBeNull();
  expect(publicHoliday('Private appointment')).toBeNull();
  expect(publicHoliday(null)).toBeNull();
});
