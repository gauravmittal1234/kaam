import { Badge, Button, Card, Field, PageHeader, SelectField, Stack } from '@/components/ui';
import { requireStaff } from '@/lib/auth/staff-request';
import {
  BLOCK_REASON_LABEL,
  BLOCK_REASONS,
  findPublicPage,
  listPagesTakenDown,
  pageAddressUrl,
  type StaffPage,
} from '@/modules/public-pages';
import { allowPageAction, takeDownPageAction } from '../../actions';
import { DecisionForm } from '../../DecisionForm';
import { formatWhen } from '../../format';
import { Cell, NoneWaiting, Part, Table } from '../../parts';
import styles from '../../staff.module.css';

/** Pages people put on the web: find one that was reported, take it down, allow it again. */
export default async function StaffPagesPage({ searchParams }: PageProps<'/staff/pages'>) {
  await requireStaff();
  const typed = (await searchParams).address;
  const wanted = typeof typed === 'string' ? typed.slice(0, 300) : '';
  const [found, down] = await Promise.all([
    wanted ? findPublicPage(wanted) : null,
    listPagesTakenDown(),
  ]);
  return (
    <Stack>
      <PageHeader
        title="Web pages"
        subtitle="Pages people publish about themselves. Open one before you decide."
      />
      <form method="get" className={styles.find}>
        <Field
          label="Address or link"
          name="address"
          defaultValue={wanted}
          autoComplete="off"
          placeholder="Paste the link that was reported"
          error={wanted && !found ? 'There is no page at that address.' : null}
          required
        />
        <Button type="submit">Find</Button>
      </form>
      {found ? (
        <Card>
          <Table label="The page you asked for" columns={['Page', 'Since', 'State', '']}>
            <PageRow page={found} />
          </Table>
        </Card>
      ) : null}
      <Part title="Taken down" help="Newest first. They stay down until allowed.">
        {down.length === 0 ? (
          <NoneWaiting>No page is down.</NoneWaiting>
        ) : (
          <Table label="Taken down" columns={['Page', 'Since', 'State', '']}>
            {down.map((page) => (
              <PageRow key={page.pageId} page={page} />
            ))}
          </Table>
        )}
      </Part>
    </Stack>
  );
}

function PageRow({ page }: { page: StaffPage }) {
  const { pageId, address, publishedAt, blockedAt, blockedReason } = page;
  const since = blockedAt ?? publishedAt;
  return (
    <tr data-testid="staff-web-page">
      <Cell kind="main">
        <span>
          {publishedAt ? (
            <a href={pageAddressUrl(address)} target="_blank" rel="noreferrer">
              {address}
            </a>
          ) : (
            <strong>{address}</strong>
          )}
          <small>
            Page {pageId}
            {blockedReason ? `. ${BLOCK_REASON_LABEL[blockedReason]}` : ''}
          </small>
        </span>
      </Cell>
      <Cell label={blockedAt ? 'Down since' : 'Up since'} isEmpty={!since}>
        {since ? formatWhen(since) : 'Never'}
      </Cell>
      <Cell>
        <Badge tone={blockedAt ? 'red' : publishedAt ? 'green' : 'neutral'}>
          {blockedAt ? 'Down' : publishedAt ? 'Up' : 'Not published'}
        </Badge>
      </Cell>
      <Cell kind="actions">
        {blockedAt ? (
          <DecisionForm
            action={allowPageAction}
            values={{ pageId }}
            submit="Allow again"
            about={`page ${pageId}`}
          />
        ) : (
          <DecisionForm
            action={takeDownPageAction}
            values={{ pageId }}
            submit="Yes, take it down"
            confirm={{
              open: 'Take it down…',
              title: `Take down ${address}?`,
              text: 'The public copy is deleted at once. The person sees the reason and cannot publish until you allow it.',
              isDestructive: true,
            }}
            about={`page ${pageId}`}
          >
            <SelectField label="Reason" name="reason" defaultValue="" required>
              <option value="" disabled>
                Choose a reason
              </option>
              {BLOCK_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {BLOCK_REASON_LABEL[reason]}
                </option>
              ))}
            </SelectField>
          </DecisionForm>
        )}
      </Cell>
    </tr>
  );
}
