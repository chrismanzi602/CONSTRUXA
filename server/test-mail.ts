import { sendMail } from './src/mail.js';
await sendMail(process.env.SMTP_USER!, 'Construxa test', 'Email sending works.');
console.log('Sent');
