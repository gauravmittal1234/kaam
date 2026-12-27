// The newest sign-in code for EMAIL, from the development mailbox.
const page = http.get(APP + '/dev/mailbox').body;
const start = page.indexOf('data-to="' + EMAIL + '"');
if (start < 0) throw new Error('No message for ' + EMAIL);
const code = /(\d{4}) (\d{4})/.exec(page.slice(start).replace(/<[^>]*>/g, ''));
output.code = code[1] + code[2];
