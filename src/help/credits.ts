/** Who and what Mud Box learned from. The About box, docs/acknowledgements.md and the README all name them (help.test.ts checks). */
export interface Credit {
  name: string
  by?: string
  url?: string
  for: string
}

export const BOOK: Credit = {
  name: 'The Essential Guide to Mold Making & Slip Casting',
  by: 'Andrew Martin',
  url: 'https://www.hachettebookgroup.com/titles/andrew-martin/the-essential-guide-to-mold-making-slip-casting/9781600590771',
  for: 'The water to plaster ratios, and the times for soaking, mixing and setting.',
}
export const MAKERS: Credit[] = [
  { name: 'Old Forge Creations', url: 'https://www.oldforgecreations.co.uk', for: '3D-printed systems for making plaster moulds.' },
  { name: 'Turn Studio', url: 'https://www.tiktok.com/@turn.studio', for: 'Pouring plaster straight onto 3D prints to make slip-casting moulds.' },
  { name: 'Hammerly Ceramics', for: 'Slip-casting moulds and techniques.' },
]
export const CREDITS = [BOOK, ...MAKERS]
export const NOT_LINKED = 'None of them made Mud Box or is linked with it. Any mistakes are ours.'
