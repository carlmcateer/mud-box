import { checkFit } from './fitChecks'

checkFit([
  { shape: 'vase', mouldType: 'three-part' },
  { shape: 'vase', mouldType: 'three-part', more: { mould: { footStyle: 'outside' } } },
  { shape: 'vase', mouldType: 'three-part', more: { mould: { footStyle: 'seam' } } },
  { shape: 'vase', mouldType: 'three-part', more: { mould: { boxSize: 'large' } } },
])
