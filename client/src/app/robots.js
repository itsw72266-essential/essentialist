// src/app/robots.js
export default function robots() {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/dashboard/', '/admin/'],
      },
      {
        userAgent: 'Googlebot',
        allow: '/',
      },
      {
        userAgent: 'Bingbot', 
        allow: '/',
      },
      {
        userAgent: 'Slurp',
        allow: '/',
      }
    ],
    sitemap: 'https://esmakeupstore.com/sitemap.xml',
    host: 'https://esmakeupstore.com',
  }
}