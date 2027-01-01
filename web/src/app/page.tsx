import type { Metadata } from 'next'
import LoginScreen from '@/components/LoginScreen'
import { churchName, description, siteUrl } from '@/config/site'

const title = churchName + ' | بوابة الخدام'

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title,
  description,
  alternates: { canonical: '/' },
  robots: { index: true, follow: true },
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || 'B_BhCYu4i442myUUqB0bYgjU7HFdyj4MIWpg_YGtddc',
  },
  openGraph: {
    type: 'website',
    locale: 'ar_EG',
    siteName: churchName,
    url: '/',
    title,
    description,
    images: [{ url: '/saint-george.png', alt: churchName }],
  },
}

export default function HomePage() {
  return <LoginScreen />
}
