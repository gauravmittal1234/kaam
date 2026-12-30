import type { Metadata } from 'next';
import { Frame, PageHeader, Stack } from '@/components/ui';
import phone from '@/components/ui/phone.module.css';
import { requirePageUser } from '@/lib/auth';
import { getAnswersForm, listSavedAnswers } from '@/modules/apply';
import { AnswersEditor, SavedAnswers } from '@/modules/apply/components';
import { missingFirst } from '../set-up';

export const metadata: Metadata = { title: 'Answers for forms' };
export const dynamic = 'force-dynamic';

export default async function AnswersPage() {
  const user = await requirePageUser('candidate');
  const missing = await missingFirst(user.id);
  const [form, saved] = await Promise.all([getAnswersForm(user.id), listSavedAnswers(user.id)]);
  return (
    <Stack className={phone.sections}>
      <Frame kind="single">
        <PageHeader
          title="Answers for forms"
          subtitle="What nearly every form asks. Answer it once."
          back={{ href: '/ready', label: 'Ready to apply' }}
        />
        {missing ?? (
          <>
            <SavedAnswers answers={saved} />
            <AnswersEditor initial={form} />
          </>
        )}
      </Frame>
    </Stack>
  );
}
