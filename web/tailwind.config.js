const plugin = require('tailwindcss/plugin')

// The site's palette: church navy and gold, plus one colour for each kind of state.
const primary = {
  50: '#f0f4fc',
  100: '#dde6f8',
  200: '#bccdf1',
  300: '#8faae6',
  400: '#5c7fd6',
  500: '#3558c0',
  600: '#1e40af',
  700: '#1b3791',
  800: '#182e74',
  900: '#14255a',
  950: '#0d1839',
}

const gold = {
  50: '#fbf8ec',
  100: '#f6eecd',
  200: '#ecdc9b',
  300: '#e2c968',
  400: '#dabb4d',
  500: '#d4af37',
  600: '#8f6d1c',
  700: '#6f5417',
  800: '#574216',
  900: '#463614',
  950: '#271d09',
}

// Light tints are written once in the markup; this gives each of them a dark counterpart,
// including their hover:, focus: and gradient forms. Solid shades (500+) are the same in both themes.
const darkTints = plugin(({ addUtilities, theme }) => {
  const rgba = (hex, alpha) => {
    const n = parseInt(hex.slice(1), 16)
    return `rgb(${n >> 16} ${(n >> 8) & 255} ${n & 255} / ${alpha})`
  }
  const rules = {}
  for (const name of ['primary', 'gold', 'amber', 'green', 'red']) {
    const shade = theme(`colors.${name}`)
    for (const [step, alpha] of [[50, 0.14], [100, 0.24], [200, 0.36]]) {
      rules[`.dark .bg-${name}-${step}`] = { 'background-color': `${rgba(shade[400], alpha)} !important` }
      rules[`.dark .from-${name}-${step}`] = {
        '--tw-gradient-from': `${rgba(shade[400], alpha)} var(--tw-gradient-from-position)`,
        '--tw-gradient-to': `${rgba(shade[400], 0)} var(--tw-gradient-to-position)`,
        '--tw-gradient-stops': 'var(--tw-gradient-from), var(--tw-gradient-to)',
      }
      rules[`.dark .to-${name}-${step}`] = {
        '--tw-gradient-to': `${rgba(shade[400], alpha)} var(--tw-gradient-to-position)`,
      }
    }
    for (const step of [100, 200, 300]) {
      rules[`.dark .border-${name}-${step}`] = { 'border-color': `${rgba(shade[400], 0.4)} !important` }
    }
    for (const [step, to] of [[500, 400], [600, 300], [700, 300], [800, 200], [900, 200]]) {
      rules[`.dark .text-${name}-${step}`] = { color: `${shade[to]} !important` }
    }
  }
  addUtilities(rules)
})

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: { primary, gold },
      fontFamily: {
        arabic: ['Tajawal', 'Arial', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgb(13 24 57 / 0.04), 0 4px 16px -4px rgb(13 24 57 / 0.08)',
        'card-hover': '0 2px 4px rgb(13 24 57 / 0.05), 0 14px 30px -10px rgb(13 24 57 / 0.18)',
      },
    },
  },
  plugins: [
    require('@tailwindcss/forms'),
    darkTints,
  ],
}
