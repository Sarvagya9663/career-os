import type { Metadata } from 'next';
import { Syne, Epilogue } from 'next/font/google';
import './globals.css';

const syne = Syne({
  subsets: ['latin'],
  variable: '--font-display',
  weight: ['400', '500', '600', '700', '800'],
});

const epilogue = Epilogue({
  subsets: ['latin'],
  variable: '--font-body',
  weight: ['300', '400', '500', '600'],
});

export const metadata: Metadata = {
  title: 'Career OS — AI Job Tracker',
  description: 'Automated job hunting with AI-powered matching, callback probability, and personalised project ideas.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${syne.variable} ${epilogue.variable}`}>
      <body>{children}</body>
    </html>
  );
}
