import { SelectField } from '@/components/ui';
import { HOLD_REASONS } from '@/modules/companies';
import { declineCompanyAction, holdCompanyAction, liftHoldAction } from './actions';
import { DecisionForm } from './DecisionForm';

export const HOLD_REASON_LABEL: Record<string, string> = {
  identity: 'It may not be who it says it is',
  misuse: 'Misuse of candidates’ details',
  reports: 'Reports from candidates',
  other: 'Something else',
  declined: 'Declined when it was reviewed',
  review_withdrawn: 'Its approval was taken back before holds existed',
};

/** Put a company on hold, whoever added it. */
export function HoldForm({ companyId, name }: { companyId: number; name: string }) {
  return (
    <DecisionForm
      action={holdCompanyAction}
      values={{ companyId }}
      submit="Yes, put it on hold"
      confirm={{
        open: 'Put on hold…',
        title: `Put ${name} on hold?`,
        text: 'Its team stops seeing applications and messages at once. Nobody can pitch or apply to it. Follow-ups that wait are cancelled, and booked sessions with its insiders are cancelled with a full refund. Lifting the hold does not bring those back.',
        isDestructive: true,
      }}
      about={`company ${companyId}`}
    >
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

/** Say no to a company that waits for review. */
export function DeclineForm({ companyId, name }: { companyId: number; name: string }) {
  return (
    <DecisionForm
      action={declineCompanyAction}
      values={{ companyId }}
      submit="Yes, decline it"
      variant="ghost"
      confirm={{
        open: 'Decline…',
        title: `Decline ${name}?`,
        text: 'Its team is told by email that Rolish did not accept the company, without a reason. Its open roles close. You can undo this under “On hold”, but the roles stay closed.',
        isDestructive: true,
      }}
      about={name}
    />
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
