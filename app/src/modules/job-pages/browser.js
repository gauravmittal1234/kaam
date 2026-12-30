// The job pages read and work in full without this file.
const byId = (id) => document.getElementById(id);
const openTo = (job) => {
  // A list may stand in a closed group of a closed list.
  for (let rest = job.closest('details'); rest; rest = rest.parentElement.closest('details'))
    rest.open = true;
};

// A dot in the chart leads to its job, also when the job stands under "more jobs".
document.addEventListener('click', (event) => {
  const dot = event.target.closest('.oj-dots a');
  const job = dot && byId(dot.hash.slice(1));
  if (!job) return;
  event.preventDefault();
  openTo(job);
  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
  job.scrollIntoView({ block: 'center', behavior: isStill ? 'instant' : 'smooth' });
  document.querySelectorAll('.oj-job.lit').forEach((lit) => lit.classList.remove('lit'));
  job.classList.add('lit');
});

// An address with #job-1 opens the list it stands in.
const asked = /^#job-\d+$/.test(location.hash) && byId(location.hash.slice(1));
if (asked && asked.closest('details')) {
  openTo(asked);
  asked.scrollIntoView({ block: 'center' });
}

// Empty choices stay out of the address of a search.
document.querySelectorAll('.oj-find').forEach((form) =>
  form.addEventListener('submit', () => {
    const empty = [...form.elements].filter((field) => field.name && !field.value);
    empty.forEach((field) => {
      field.disabled = true;
    });
    // Back from the answer, the form is whole again.
    setTimeout(
      () =>
        empty.forEach((field) => {
          field.disabled = false;
        }),
      0,
    );
  }),
);
