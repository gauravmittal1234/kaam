import { ButtonLink, Icon, type ButtonVariant } from '@/components/ui';

/** The way in from a pitch: the same words for LinkedIn, WhatsApp, a letter or a form. */
export function DoorsLink({
  pitchId,
  variant = 'quiet',
}: {
  pitchId: number;
  variant?: ButtonVariant;
}) {
  return (
    <ButtonLink href={`/pitches/${pitchId}/anywhere`} variant={variant} data-testid="doors-link">
      <Icon name="external" size="sm" />
      Send it another way
    </ButtonLink>
  );
}
