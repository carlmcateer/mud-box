import { strToU8, zipSync } from 'fflate'
import { plateOrigin, type Plate } from '../core/plates'
import { bedOf, type BedSize, type SlicerPrinter } from '../core/printBed'
import type { MeshArrays, PieceResult } from '../core/types'

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const mm = (v: number) => String(Math.round(v * 1e4) / 1e4)

function meshXml({ positions: p, indices: t }: MeshArrays): string {
  const out: string[] = ['<mesh><vertices>']
  for (let i = 0; i < p.length; i += 3) out.push(`<vertex x="${mm(p[i])}" y="${mm(p[i + 1])}" z="${mm(p[i + 2])}"/>`)
  out.push('</vertices><triangles>')
  for (let i = 0; i < t.length; i += 3) out.push(`<triangle v1="${t[i]}" v2="${t[i + 1]}" v3="${t[i + 2]}"/>`)
  out.push('</triangles></mesh>')
  return out.join('')
}

/**
 * Every copy of every piece, in place on its plate. Plates aren't part of the 3MF standard, so they are written the way
 * Bambu Studio does: the plates' own places in one big scene, a list of what is on each, and the printer. It only keeps
 * the plates of a file that says it is one of its own and names a printer. It takes every other setting from its own
 * preset of that name, so nothing here can go out of date.
 */
export function write3mf(o: { title: string; pieces: PieceResult[]; plates: Plate[]; bed: BedSize; printer: SlicerPrinter; label: (name: string) => string }): Uint8Array {
  const { pieces, plates, bed, printer } = o
  const placed = plates.flatMap((plate, at) => plate.items.map((item) => ({ ...item, at })))
  const nameOf = (piece: number, copy: number) => `${o.label(pieces[piece].name)}${pieces[piece].count > 1 ? ` ${copy + 1}` : ''}`
  // The meshes come first, once each; then an object per copy that points at one.
  const objectId = (i: number) => pieces.length + 1 + i
  const model = [
    '<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">',
    `<metadata name="Application">BambuStudio-${FORMAT_VERSION}</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><metadata name="Title">${escape(o.title)}</metadata><metadata name="Description">Made with Mud Box</metadata>`,
    '<resources>',
    ...pieces.map((p, i) => `<object id="${i + 1}" type="model">${meshXml(p.print)}</object>`),
    ...placed.map(({ piece, copy }, i) => `<object id="${objectId(i)}" type="model" name="${escape(nameOf(piece, copy))}"><components><component objectid="${piece + 1}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object>`),
    '</resources><build>',
    ...placed.map(({ turn, x, y, at }, i) => {
      const [ox, oy] = plateOrigin(at, plates.length, bed)
      const [c, s] = [Math.round(Math.cos((turn * Math.PI) / 180)), Math.round(Math.sin((turn * Math.PI) / 180))]
      return `<item objectid="${objectId(i)}" transform="${[c, s, 0, -s, c, 0, 0, 0, 1, ox + x, oy + y, 0].map(mm).join(' ')}" printable="1"/>`
    }),
    '</build></model>',
  ].join('\n')
  const meta = (key: string, value: string | number) => `<metadata key="${key}" value="${escape(String(value))}"/>`
  const settings = [
    '<?xml version="1.0" encoding="UTF-8"?>\n<config>',
    ...placed.map(({ piece, copy }, i) => `<object id="${objectId(i)}">${meta('name', nameOf(piece, copy))}${meta('extruder', 1)}<part id="${piece + 1}" subtype="normal_part">${meta('name', nameOf(piece, copy))}</part></object>`),
    ...plates.map((_, at) => `<plate>${meta('plater_id', at + 1)}${meta('plater_name', '')}${meta('locked', 'false')}${placed.map((x, i) => (x.at === at ? `<model_instance>${meta('object_id', objectId(i))}${meta('instance_id', 0)}${meta('identify_id', objectId(i))}</model_instance>` : '')).join('')}</plate>`),
    '</config>',
  ].join('\n')
  return zipSync(
    {
      '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
      '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
      '3D/3dmodel.model': strToU8(model),
      'Metadata/model_settings.config': strToU8(settings),
      'Metadata/project_settings.config': strToU8(JSON.stringify(printerSettings(printer, bed), null, 2)),
    },
    { level: 6 },
  )
}

/** The version of Bambu Studio's file layout this follows. Old enough that no slicer calls the file too new. */
const FORMAT_VERSION = '01.09.00.00'

function printerSettings(printer: SlicerPrinter, bed: BedSize): Record<string, unknown> {
  const { width, depth, height } = bedOf(bed)
  const { machine, process, filament } = printer.preset
  return {
    version: FORMAT_VERSION,
    name: 'project_settings',
    from: 'project',
    printer_settings_id: machine,
    print_settings_id: process,
    filament_settings_id: [filament],
    printable_area: ['0x0', `${width}x0`, `${width}x${depth}`, `0x${depth}`],
    printable_height: String(height),
    // Once, even for an H2D: with two, Bambu Studio 2.9 throws all the settings out. It fills in the second nozzle itself.
    nozzle_diameter: ['0.4'],
    filament_colour: ['#4F8FD6'],
    filament_type: ['PLA'],
  }
}
