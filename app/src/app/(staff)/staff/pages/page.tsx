import { Badge, Button, Card, CardBody, CardHeader, Field, SelectField } from '@/components/ui';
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
import { Facts } from '../../parts';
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
    <>
      <Card>
        <CardHeader
          level={1}
          title="Web pages"
          subtitle="Pages people publish about themselves. Open one before you decide."
        />
        <CardBody>
          <form method="get" className={styles.form}>
            <Field
              label="Address or link"
              name="address"
              defaultValue={wanted}
              autoComplete="off"
              error={wanted && !found ? 'There is no page at that address.' : null}
              required
            />
            <Button type="submit" size="sm">
              Find
            </Button>
          </form>
        </CardBody>
        {found ? (
          <ul className={styles.rows}>
            <PageRow page={found} />
          </ul>
        ) : null}
      </Card>
      <Card>
        <CardHeader title="Taken down" subtitle="Newest first. They stay down until allowed." />
        {down.length === 0 ? <CardBody>None.</CardBody> : null}
        <ul className={styles.rows}>
          {down.map((page) => (
            <PageRow key={page.pageId} page={page} />
          ))}
        </ul>
      </Card>
    </>
  );
}

function PageRow({ page }: { page: StaffPage }) {
  const { pageId, address, publishedAt, blockedAt, blockedReason } = page;
  return (
    <li className={styles.row} data-testid="staff-web-page">
      <div className={styles.main}>
        <div className={styles.title}>
          {publishedAt ? (
            <a href={pageAddressUrl(address)} target="_blank" rel="noreferrer">
              {address}
            </a>
          ) : (
            address
          )}
        </div>
        <Facts>
          <span>Page {pageId}</span>
          {publishedAt ? <span>Published {formatWhen(publishedAt)}</span> : null}
          {blockedAt ? <span>Taken down {formatWhen(blockedAt)}</span> : null}
          {blockedReason ? <span>{BLOCK_REASON_LABEL[blockedReason]}</span> : null}
        </Facts>
      </div>
      <div className={styles.side}>
        <Badge tone={blockedAt ? 'red' : publishedAt ? 'green' : 'neutral'}>
          {blockedAt ? 'Down' : publishedAt ? 'Up' : 'Not published'}
        </Badge>
      </div>
      <div className={styles.actions}>
        {blockedAt ? (
          <DecisionForm
            action={allowPageAction}
            values={{ pageId }}
            submit="Allow again"
            variant="quiet"
            about={`page ${pageId}`}
          />
        ) : (
          <DecisionForm
            action={takeDownPageAction}
            values={{ pageId }}
            submit="Yes, take it down"
            confirm={{
              open: 'Take it down…',
              text: 'The public copy is deleted at once. The person sees the reason and cannot publish until you allow it.',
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
      </div>
    </li>
  );
}
