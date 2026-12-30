import type { JobPerson } from '@/modules/saved-jobs';

/** Somebody on a job, as the panel is given them. The address itself stays on the server. */
export const personOut = ({
  id,
  relation,
  name,
  title,
  profileUrl,
  email,
  note,
  remindOn,
  isDone,
}: JobPerson) => ({
  id,
  relation,
  name,
  title,
  profileUrl,
  hasEmail: email !== null,
  note,
  remindOn,
  isDone,
});

export const jobOut = (role: { roleId: number; title: string; companyName: string }) => ({
  roleId: role.roleId,
  title: role.title,
  company: role.companyName,
});
