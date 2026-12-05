import { render, act } from '@testing-library/react-native';
import { AccessibilityInfo, Animated } from 'react-native';
import { PlanLoadingRing, PLAN_LOADING_FILL_MS, PLAN_LOADING_HOLD_MS } from './plan-loading-ring';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it.each([false, true])('advances at two seconds even without an animation callback (Reduce Motion %s)', async reducedMotion => {
  jest.useFakeTimers();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reducedMotion);
  const timing = jest.spyOn(Animated, 'timing').mockReturnValue({
    start: jest.fn(), stop: jest.fn(), reset: jest.fn(),
  });
  const done = jest.fn();
  await render(<PlanLoadingRing onComplete={done} />);
  expect(PLAN_LOADING_FILL_MS + PLAN_LOADING_HOLD_MS).toBe(2000);
  expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
    duration: PLAN_LOADING_FILL_MS, useNativeDriver: true,
  }));
  await act(async () => jest.advanceTimersByTime(1999));
  expect(done).not.toHaveBeenCalled();
  await act(async () => jest.advanceTimersByTime(1));
  expect(done).toHaveBeenCalledTimes(1);
});

it('cancels advancement on unmount', async () => {
  jest.useFakeTimers();
  const done = jest.fn();
  const view = await render(<PlanLoadingRing onComplete={done} />);
  await view.unmount();
  await act(async () => jest.advanceTimersByTime(2000));
  expect(done).not.toHaveBeenCalled();
});
