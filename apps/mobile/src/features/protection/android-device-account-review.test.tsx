import { render, screen } from '@testing-library/react-native';
import { UiThemeProvider } from '@/components/ui/theme';
import { uiRecipes } from '@/design/tokens';
import { AndroidDeviceAccountReview } from './android-device-account-review';

jest.mock('@/features/plans/account-weekly-plan', () => ({
  useAccountWeeklyPlan: () => ({
    plan: { read: { phase: 'ready' } },
    claimMessage: 'Device ready',
  }),
}));

it.each(['dark', 'warm'] as const)('uses the %s foreground for the device confirmation', async theme => {
  await render(
    <UiThemeProvider theme={theme}>
      <AndroidDeviceAccountReview />
    </UiThemeProvider>,
  );
  expect(screen.getByText('Device ready')).toHaveStyle({ color: uiRecipes[theme].foreground });
});
