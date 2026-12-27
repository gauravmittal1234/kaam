import { SelectField } from '@/components/ui';
import { HOLD_REASONS } from '@/modules/companies';
import { holdCompanyAction, liftHoldAction } from './actions';
import { DecisionForm } from './DecisionForm';
import type { ReactNode } from 'react';

export const HOLD_REASON_LABEL: Record<string, string> = {
  identity: 'It may not be who it says it is',
  misuse: 'Misuse of candidates’ details',
  reports: 'Reports from candidates',
  other: 'Something else',
  review_withdrawn: 'Its approval was taken back before holds existed',
};

/** Put a company on hold: one known already, or one whose number is typed in (`children`). */
export function HoldForm({ companyId, children }: { companyId?: number; children?: ReactNode }) {
  return (
    <DecisionForm
      action={holdCompanyAction}
      values={companyId === undefined ? {} : { companyId }}
      submit="Yes, put it on hold"
      confirm={{
        open: 'Take back…',
        text: 'Its team stops seeing applications and messages at once. Nobody can pitch or apply to it. Follow-ups that wait are cancelled, and booked sessions with its insiders are cancelled with a full refund. Lifting the hold does not bring those back.',
      }}
      about={companyId === undefined ? 'a company' : `company ${companyId}`}
    >
      {children}
      <SelectField label="Reason" name="reason" defaultValue="" required>
        <option value="" disabled>
          Choose a reason
        </option>
        {HOLD_REASONS.map((reason) => (
          <option key={reason} value={reason}>
            {HOLD_REASON_LABEL[reason]}
          </option>
        ))}
      </SelectField>
    </DecisionForm>
  );
}

export function LiftHoldForm({ companyId }: { companyId: number }) {
  return (
    <DecisionForm
      action={liftHoldAction}
      values={{ companyId }}
      submit="Lift the hold"
      about={`from company ${companyId}`}
    />
  );
}
