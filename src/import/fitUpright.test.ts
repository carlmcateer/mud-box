import { checkFit } from './fitChecks'

checkFit([
  { shape: 'tapered', mouldType: 'one-piece' },
  { shape: 'square', mouldType: 'one-piece' },
  { shape: 'jar', mouldType: 'two-part' },
  { shape: 'vase', mouldType: 'four-part' },
])
