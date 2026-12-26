import { Message } from '../Message';

export default function ProblemPage() {
  return (
    <Message title="That did not go through">
      Go back and check that your name and email are filled in and the box is ticked, then try
      again. If it keeps failing, wait an hour: the form has limits against misuse.
    </Message>
  );
}
