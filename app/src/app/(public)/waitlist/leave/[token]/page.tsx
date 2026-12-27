import { readLeaveLink } from '@/modules/waitlist';
import { leaveListAction } from '../../actions';
import { LinkCard } from '../../LinkCard';
import { HomeLink } from '../../WebsiteLink';

const DEAD = {
  title: 'There is nothing to delete',
  body: 'No entry goes with this link. You may have left the list already.',
};

/** Opening this page deletes nothing. The button does. */
export default async function LeavePage({ params }: PageProps<'/waitlist/leave/[token]'>) {
  const { token } = await params;
  return (
    <LinkCard
      action={leaveListAction}
      token={token}
      isDead={!(await readLeaveLink(token))}
      ask={{
        title: 'Leave the list',
        body: 'We then delete your name, your email and everything else you gave us in the form.',
      }}
      button="Leave and delete my details"
      done={{ title: 'You have left the list', body: 'Your entry is deleted.' }}
      dead={DEAD}
      home={<HomeLink />}
    />
  );
}
