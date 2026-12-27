import { MessagePage } from '@/components/forms/MessagePage';

export default function ProblemPage() {
  return (
    <MessagePage title="That did not go through" icon="alert">
      Go back and check that your name and email are filled in and the box is ticked, then try
      again. If it keeps failing, wait an hour: the form has limits against misuse.
    </MessagePage>
  );
}
