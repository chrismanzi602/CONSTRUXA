import 'dotenv/config';
import nodemailer from 'nodemailer';

const transport = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});

export const sendMail = (to: string, subject: string, text: string) =>
  transport.sendMail({ from: `CONSTRUXA <${process.env.SMTP_USER}>`, to, subject, text });
