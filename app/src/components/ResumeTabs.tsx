import { Tabs } from '@/components/ui';

export type ResumeTab = 'design' | 'review' | 'web' | 'profile';

/** The four parts of the Resume section, under its title on each of them. */
export function ResumeTabs({ current, toImprove }: { current: ResumeTab; toImprove?: number }) {
  return (
    <Tabs
      label="Your resume"
      current={current}
      options={[
        { value: 'design', label: 'Resume', href: '/resume' },
        {
          value: 'review',
          label: 'Review',
          href: '/resume/review',
          ...(toImprove ? { count: toImprove } : {}),
        },
        { value: 'web', label: 'Web resume', href: '/resume/web' },
        { value: 'profile', label: 'Profile', href: '/profile' },
      ]}
    />
  );
}
