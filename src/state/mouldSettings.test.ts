import { beforeEach, describe, expect, it } from 'vitest'
import { useStore } from './store'

const mould = () => useStore.getState().project.mould
const { setMould, setMouldType, newProject, restoreProject } = useStore.getState()
beforeEach(() => newProject())

describe('thin plaster', () => {
  it('squeezes the keys and the chamfer only while it is thin', () => {
    const was = mould()
    for (let t = 29; t >= 15; t--) setMould({ plasterThickness: t })
    expect(mould().keyRadius).toBeLessThan(was.keyRadius)
    expect(mould().edgeChamfer).toBeLessThan(was.edgeChamfer)
    for (let t = 16; t <= 30; t++) setMould({ plasterThickness: t })
    expect(mould()).toEqual(was)
  })
  it('keeps what you set yourself, and forgets the rest after an undo', () => {
    setMould({ plasterThickness: 15 })
    setMould({ edgeChamfer: 99 })
    const thin = mould()
    setMould({ plasterThickness: 40 })
    // As far as it went when it was set, not 99.
    expect(mould().edgeChamfer).toBe(thin.edgeChamfer)
    expect(mould().keyRadius).toBe(6)
    restoreProject({ ...useStore.getState().project, mould: thin })
    setMould({ plasterThickness: 30 })
    expect(mould().keyRadius).toBe(thin.keyRadius)
  })
  it('fits a one-piece mould’s big chamfer round the keys when it gets sides', () => {
    setMouldType('one-piece')
    setMould({ edgeChamfer: 15 })
    expect(mould().edgeChamfer).toBe(15)
    setMouldType('three-part')
    expect(mould().edgeChamfer).toBeLessThan(9)
  })
})
