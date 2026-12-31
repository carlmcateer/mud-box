import { checkFit } from './fitChecks'

checkFit([
  // Split at its corners, along its flats, and along its handle.
  { shape: 'square', mouldType: 'three-part', more: { imported: { turnDegrees: 45 } } },
  { shape: 'square', mouldType: 'five-part' },
  { shape: 'mug', mouldType: 'three-part', more: { imported: { turnDegrees: 327 } } },
])
