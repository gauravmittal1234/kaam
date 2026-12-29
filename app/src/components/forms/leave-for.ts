import type { Checkout } from '@/ports/payments';

/** Leave for the payment page. It only takes a posted form, so one is made and sent. */
export function leaveFor({ action, fields }: Checkout): void {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = action;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
}
