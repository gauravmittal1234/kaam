'use client';

import { memo, useDeferredValue, useMemo, useState } from 'react';
import { SelectField } from '@/components/ui';
import { buildResume } from '../build';
import {
  FOR_ROLE,
  RESUME_ROLES,
  ROLE_LABEL,
  ROLE_TIP,
  TEMPLATE,
  roleOf,
  type ResumeRole,
} from '../templates';
import {
  RESUME_FORMATS,
  type ResumeFormat,
  type ResumeSettings,
  type ResumeSource,
} from '../types';
import { ResumeSheet } from './ResumeSheet';
import styles from './resume.module.css';

const ALL = 'all';

/** One small page. Drawn again only when what is on it changes. */
const Thumb = memo(function Thumb({
  source,
  settings,
  format,
}: {
  source: ResumeSource;
  settings: ResumeSettings;
  format: ResumeFormat;
}) {
  const document = useMemo(() => buildResume(source, settings, format), [source, settings, format]);
  return <ResumeSheet document={document} look={{ format, accent: settings.accent }} />;
});

/** The templates, best first for the kind of role the person is after. */
export function TemplatePicker({
  source,
  settings,
  onChange,
}: {
  source: ResumeSource;
  settings: ResumeSettings;
  onChange: (format: ResumeFormat) => void;
}) {
  const [role, setRole] = useState<ResumeRole | typeof ALL>(
    () => roleOf(source.headline, source.experience[0]?.title ?? null) ?? ALL,
  );
  // The page itself follows every key. These may come a moment later.
  const drawn = useDeferredValue(settings);
  const best = role === ALL ? RESUME_FORMATS : FOR_ROLE[role];
  // The one they came with is first, and the one in use is always in the list.
  const [opened] = useState(settings.format);
  const formats = [...new Set([opened, ...best, settings.format])];
  return (
    <div className={styles.picker}>
      <SelectField
        label="Templates for"
        name="role"
        value={role}
        onChange={(event) =>
          setRole(RESUME_ROLES.find((each) => each === event.target.value) ?? ALL)
        }
      >
        {RESUME_ROLES.map((each) => (
          <option key={each} value={each}>
            {ROLE_LABEL[each]}
          </option>
        ))}
        <option value={ALL}>All {RESUME_FORMATS.length} templates</option>
      </SelectField>
      {role === ALL ? null : <p className={styles.tip}>{ROLE_TIP[role]}</p>}
      <fieldset className={styles.formats}>
        <legend className="visually-hidden">Template</legend>
        {formats.map((format) => (
          <label key={format} className={styles.format} title={TEMPLATE[format].note}>
            <input
              type="radio"
              name="format"
              value={format}
              className="visually-hidden"
              checked={settings.format === format}
              onChange={() => onChange(format)}
            />
            <span className={styles.thumb} aria-hidden="true">
              <Thumb source={source} settings={drawn} format={format} />
            </span>
            <span>{TEMPLATE[format].label}</span>
          </label>
        ))}
      </fieldset>
      {role === ALL ? null : (
        <button type="button" className={styles.all} onClick={() => setRole(ALL)}>
          See all {RESUME_FORMATS.length}
        </button>
      )}
    </div>
  );
}
