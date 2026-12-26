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
    const was = mould()
    setMould({ plasterThickness: 15 })
    setMould({ edgeChamfer: 99 })
    const thin = mould()
    setMould({ plasterThickness: 40 })
    // As far as it went when it was set, not 99.
    expect(mould().edgeChamfer).toBe(thin.edgeChamfer)
    expect(mould().keyRadius).toBe(was.keyRadius)
    restoreProject({ ...useStore.getState().project, mould: thin })
    setMould({ plasterThickness: 30 })
    expect(mould().keyRadius).toBe(thin.keyRadius)
  })
  it('remembers through a change of shrinkage or kind of mould', () => {
    const was = mould()
    setMould({ plasterThickness: 15 })
    useStore.getState().setShrinkage(13)
    setMouldType('four-part')
    setMould({ plasterThickness: 30 })
    expect(mould()).toEqual(was)
  })
  it('fits a one-piece mould’s big chamfer round the keys when it gets sides', () => {
    setMouldType('one-piece')
    setMould({ edgeChamfer: 15 })
    expect(mould().edgeChamfer).toBe(15)
    setMouldType('three-part')
    expect(mould().edgeChamfer).toBeLessThan(9)
  })
})

describe('a change that changes nothing', () => {
  const project = () => useStore.getState().project
  it('keeps the same project, so it is no step to undo', () => {
    const was = project()
    setMould({ blockShape: was.mould.blockShape })
    setMouldType(was.mouldType)
    useStore.getState().setTexture({ type: was.pot.texture.type })
    useStore.getState().removeAttractor('gone')
    expect(project()).toBe(was)
    setMould({ plasterThickness: 31 })
    expect(project()).not.toBe(was)
  })
  it('does not make thin plaster forget the size of the keys', () => {
    const was = mould()
    setMould({ plasterThickness: 15 })
    setMould({ plasterThickness: 15 })
    setMould({ plasterThickness: 30 })
    expect(mould()).toEqual(was)
  })
  it('an undone attractor is no longer selected', () => {
    const was = project()
    useStore.getState().addAttractor({ kind: 'point', distanceFromAxis: 33, height: 40, secondDistanceFromAxis: 0, secondHeight: 0, angle: 0, reach: 20, effect: 'grow', strength: 100 })
    const id = useStore.getState().selectedAttractor
    restoreProject(project())
    expect(useStore.getState().selectedAttractor).toBe(id)
    restoreProject(was)
    expect(useStore.getState().selectedAttractor).toBeNull()
  })
})
