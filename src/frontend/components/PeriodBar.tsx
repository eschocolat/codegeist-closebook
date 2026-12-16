import { Button, Inline, Label, Stack, Textfield } from '@forge/react';

export type PeriodPreset = 'this-month' | 'last-month' | 'custom';

export interface PeriodBarProps {
  preset: PeriodPreset;
  from: string;
  to: string;
  disabled?: boolean;
  onPreset: (preset: PeriodPreset) => void;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
}

/**
 * The period is the single most important input in Closebook: every figure on the
 * page is "for this range". Presets cover the month-end case, and the two fields
 * stay available for a custom range.
 */
export function PeriodBar({ preset, from, to, disabled, onPreset, onFromChange, onToChange }: PeriodBarProps) {
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Button appearance={preset === 'this-month' ? 'primary' : 'subtle'} isDisabled={disabled} onClick={() => onPreset('this-month')}>
          This month
        </Button>
        <Button appearance={preset === 'last-month' ? 'primary' : 'subtle'} isDisabled={disabled} onClick={() => onPreset('last-month')}>
          Last month
        </Button>
        <Textfield
          id="closebook-from"
          aria-label="From date"
          placeholder="From (YYYY-MM-DD)"
          value={from}
          isCompact
          onChange={(event) => onFromChange(String(event.target.value ?? ''))}
        />
        <Textfield
          id="closebook-to"
          aria-label="To date"
          placeholder="To (YYYY-MM-DD)"
          value={to}
          isCompact
          onChange={(event) => onToChange(String(event.target.value ?? ''))}
        />
      </Inline>
      <Label labelFor="closebook-from">Dates are inclusive and cut in the project timezone.</Label>
    </Stack>
  );
}
