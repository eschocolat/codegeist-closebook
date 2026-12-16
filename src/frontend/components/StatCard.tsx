import { Box, Stack, Text } from '@forge/react';

export interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  emphasis?: 'neutral' | 'good' | 'warning' | 'critical';
}

const EMPHASIS_COLOR: Record<NonNullable<StatCardProps['emphasis']>, string> = {
  neutral: 'color.text',
  good: 'color.text.success',
  warning: 'color.text.warning',
  critical: 'color.text.danger',
};

/**
 * One KPI tile. Every number is paired with the sentence that explains it, so a
 * reader who does not know the billing rules still knows what the figure means.
 */
export function StatCard({ label, value, hint, emphasis = 'neutral' }: StatCardProps) {
  return (
    <Box
      padding="space.200"
      xcss={{
        borderWidth: 'border.width',
        borderStyle: 'solid',
        borderColor: 'color.border',
        borderRadius: 'border.radius.200',
        backgroundColor: 'elevation.surface',
        minWidth: '150px',
      }}
    >
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle">
          {label}
        </Text>
        <Text size="large" weight="semibold" color={EMPHASIS_COLOR[emphasis] as never}>
          {value}
        </Text>
        {hint ? (
          <Text size="small" color="color.text.subtle">
            {hint}
          </Text>
        ) : null}
      </Stack>
    </Box>
  );
}
