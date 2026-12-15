import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowRightLeft,
  Box,
  ChevronDown,
  ChevronsDown,
  ChevronsUp,
  Eye,
  GripVertical,
  Heart,
  Maximize2,
  MousePointer2Off,
  RotateCcw,
  RotateCw,
  ScanLine,
  Settings2,
  Undo2,
  Zap,
} from 'lucide-react'
import { Art, Avatar, Emblem, Shell } from './art.tsx'
import { Modal } from './dialogs.tsx'
import { alive, forecast, insight, items, keys, kindAt, remaining } from './engine.ts'
import type { Action, Item, Kind, Round } from './engine.ts'
import { native } from './scanner.tsx'
import { storageKey } from './storage.ts'
import { SyncButton } from './feed.tsx'
import type { Feed } from './feed.tsx'

type Mode = 'full' | 'hud' | 'mini'
export type Panel =
  | 'feed'
  | 'new'
  | 'reload'
  | 'help'
  | 'logs'
  | 'spent'
  | 'scan'
  | 'options'
  | { item: Item }
  | { pos: number }
  | { player: number }
type Preferences = {
  mode: Mode
  percent: number
  opacity: number
  follow: boolean
  x: number
  y: number
}
const storage = storageKey('overlay')
const initial: Preferences = { mode: 'hud', percent: 100, opacity: 95, follow: true, x: 1000, y: 0 }
function readPrefs(): Preferences {
  if (!native) return { ...initial, mode: 'full' }
  try {
    return { ...initial, ...JSON.parse(localStorage.getItem(storage) || '{}') }
  } catch {
    return initial
  }
}
type Props = {
  feed: Feed
  last: string
  r: Round
  panel: Panel | null
  open: (d: Panel | null) => void
  send: (a: Action) => void
  useItem: (item: Item) => void
  undo: () => void
  canUndo: boolean
  target: number
  setTarget: (id: number) => void
  children: ReactNode
  changeMode: (mode: Mode) => void
  mode: Mode
}
const pct = (p?: number) => (p === undefined ? '—' : +(p * 100).toFixed(1) + '%')
const positions = ['bottom', 'left', 'top', 'right']
function seatPosition(r: Round, i: number) {
  const offset = r.players[i].seatOffset
  if (offset !== undefined) return positions[offset]
  // Manual games have clockwise names, but no socket numbers.
  if (r.players.length === 2 && i === 1) return 'top'
  if (r.players.length === 3 && i === 2) return 'right'
  return positions[i]
}
export function initialMode() {
  return readPrefs().mode
}
export function Overlay({
  feed,
  last,
  r,
  panel,
  open,
  send,
  useItem,
  undo,
  canUndo,
  target,
  setTarget,
  children,
  mode,
  changeMode,
}: Props) {
  const auto = feed.tracked
  const [prefs, set] = useState(readPrefs)
  const [state, update] = useState({
    attached: false,
    w: 0,
    h: 0,
    locked: false,
    canLock: true,
    conflict: '',
  })
  const [tray, toggle] = useState(false)
  const [dialogHeight, resizeDialog] = useState(420)
  const [notice, show] = useState('')
  const container = useRef<HTMLDivElement>(null)
  const [height, measure] = useState(213)
  const mini = mode === 'mini',
    floating = mode !== 'full'
  const close = () => open(null)
  const adjust = (patch: Partial<Preferences>) => set((p) => ({ ...p, ...patch }))
  const drag = (e: React.PointerEvent) => {
    if (!e.button) {
      e.preventDefault()
      native?.postMessage('drag')
    }
  }
  const done = alive(r) < 2
  const n = remaining(r)
  const { totals, probs, next } = forecast(r)
  const shoot = (kind: Kind) => send({ type: 'shot', kind, target })
  const count = (live: boolean) => {
    if (auto && !n) return '—'
    const v = live ? totals : [...totals].reverse().map((a) => n - a)
    return v.length > 2 ? v[0] + '–' + v.at(-1) : v.join('/')
  }
  useEffect(() => {
    if (!notice) return
    const timeout = setTimeout(() => show(''), 1350)
    return () => clearTimeout(timeout)
  }, [notice])
  useEffect(() => {
    if (!floating || !panel) return
    let observer: ResizeObserver | undefined
    const task = requestAnimationFrame(() => {
      const inner = document.querySelector('dialog[open] .dialog-inner')
      if (!inner) return
      const fit = () => resizeDialog(Math.min(650, Math.ceil(inner.getBoundingClientRect().height) + 4))
      observer = new ResizeObserver(fit)
      observer.observe(inner)
      fit()
    })
    return () => {
      cancelAnimationFrame(task)
      observer?.disconnect()
    }
  }, [floating, panel])
  useLayoutEffect(() => {
    if (!floating || panel) return
    const body = container.current!
    const resize = () => measure(Math.ceil(body.getBoundingClientRect().height) + 1)
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(body)
    return () => observer.disconnect()
  }, [floating, mini, tray, panel])
  useEffect(() => {
    const receive = (e: MessageEvent<string>) => {
      if (typeof e.data !== 'string') return
      const [tag, a, b, c, d, f, g] = e.data.split('|')
      if (tag === 'overlay')
        update({ attached: a === '1', w: +b, h: +c, locked: d === '1', canLock: f === '1', conflict: g })
      if (tag === 'placement') adjust({ x: +a, y: +b })
      if (tag === 'command') {
        if (a === 'restore' || a === 'full') {
          close()
          toggle(false)
          changeMode(a === 'full' ? 'full' : 'hud')
          if (a === 'restore') adjust(initial)
        } else if (!panel && floating && !auto) {
          if (a === 'undo' && canUndo) undo()
          if (a === 'live' || a === 'blank') shoot(a)
          if (a === 'target') {
            let i = target
            for (let j = 0; j < r.players.length; j++) {
              i = (i + 1) % r.players.length
              if (r.players[i].hp) {
                setTarget(i)
                show('目标 · ' + r.players[i].name)
                break
              }
            }
          }
        }
      }
    }
    native?.addEventListener('message', receive)
    return () => native?.removeEventListener('message', receive)
  })
  useEffect(() => {
    if (!native) return
    try {
      localStorage.setItem(storage, JSON.stringify({ ...prefs, mode }))
    } catch {}
    const name = floating && panel ? 'dialog' : mode
    native.postMessage(
      [
        'hud',
        name,
        panel ? dialogHeight : height,
        prefs.percent,
        prefs.opacity,
        Number(prefs.follow),
        prefs.x,
        prefs.y,
      ].join('|'),
    )
  }, [prefs, mode, panel, height, dialogHeight])
  const link = state.attached ? '已跟随游戏' : prefs.follow ? '等待游戏窗口' : '固定在桌面'
  const turnOrder = r.direction === 1 ? '顺时针' : '逆时针'
  const directionLabel = '轮转方向：' + turnOrder
  const DirectionIcon = r.direction === 1 ? RotateCw : RotateCcw
  const direction = (
    <span className="hud-direction" role="img" title={directionLabel} aria-label={directionLabel}>
      <DirectionIcon strokeWidth={2.5} />
      {!mini && turnOrder}
    </span>
  )
  const lock = (
    <button
      className="h-btn"
      aria-label="鼠标穿透"
      disabled={!state.canLock}
      title={state.canLock ? '鼠标穿透 · Ctrl + Alt + F8 恢复' : 'Ctrl + Alt + F8 被占用'}
      onClick={() => native?.postMessage('lock')}
    >
      <MousePointer2Off />
    </button>
  )
  return (
    <>
      <div
        className={
          floating
            ? 'hud-frame' + (mini ? ' tiny' : '') + (state.locked ? ' locked' : '')
            : 'normal-feed'
        }
        ref={container}
      >
        {floating &&
          (mini ? (
            <div
              title={feed.label}
              className={
                'mini-row' +
                (totals.length > 1 ? ' uncertain' : '') +
                (auto ? ' auto' : '') +
                (feed.problem ? ' bad' : '')
              }
            >
              <span className="move" onPointerDown={drag} title="拖动悬浮条">
                {direction}
                <Emblem />
              </span>
              <span className="mini-count live">
                <Shell small kind="live" />
                {count(true)}
                <b>{pct(next)}</b>
              </span>
              <span className="mini-count blank">
                <Shell small kind="blank" />
                {count(false)}
                <b>{pct(next === undefined ? undefined : 1 - next)}</b>
              </span>
              {lock}
              <button
                className="h-btn"
                aria-label="展开悬浮窗"
                title="展开悬浮窗"
                onClick={() => changeMode('hud')}
              >
                <ChevronsDown />
              </button>
              <div className="mini-progress" style={{ width: next === undefined ? 0 : pct(next) }} />
              {notice && <div className="hud-notice">{notice}</div>}
            </div>
          ) : (
            <>
              <div className="hud-head">
                <span className="move" onPointerDown={drag} title={'按住拖动 · ' + link}>
                  <GripVertical />
                  <Emblem />
                  <i className={state.attached ? 'connected' : ''} />
                </span>
                <button
                  className="hud-round"
                  title={auto ? '对局记录' : '重新装填'}
                  onClick={() => open(auto ? 'logs' : done ? 'new' : 'reload')}
                >
                  {auto ? feed.group + ' 局 · ' + (r.stage || '–') + ' 轮' : '第 ' + r.stage + ' 轮'}
                </button>
                <span className="move spacer" onPointerDown={drag} />
                <SyncButton feed={feed} open={() => open('feed')} />
                {!auto && (
                  <>
                    <button className="h-btn" title="撤销" disabled={!canUndo} onClick={undo}>
                      <Undo2 />
                    </button>
                    <button className="h-btn" title="识别道具" onClick={() => open('scan')}>
                      <ScanLine />
                    </button>
                  </>
                )}
                {lock}
                <button className="h-btn" title="悬浮设置" onClick={() => open('options')}>
                  <Settings2 />
                </button>
                <button className="h-btn" title="收起为悬浮条" onClick={() => changeMode('mini')}>
                  <ChevronsUp />
                </button>
                <button className="h-btn" title="完整面板" onClick={() => changeMode('full')}>
                  <Maximize2 />
                </button>
              </div>
              <div className="hud-inner">
                <div
                  className={'probabilities' + (totals.length > 1 ? ' uncertain' : '')}
                  onPointerDown={drag}
                >
                  <span className="live">
                    <Shell kind="live" small />
                    实弹 <strong>{count(true)}</strong>
                  </span>
                  <b className="live">{pct(next)}</b>
                  <b className="blank">{pct(next === undefined ? undefined : 1 - next)}</b>
                  <span className="blank">
                    空弹 <strong>{count(false)}</strong>
                    <Shell kind="blank" small />
                  </span>
                </div>
                <div className={'hud-meter' + (!n ? ' empty' : '')}>
                  <div style={{ width: next === undefined ? 0 : pct(next) }} />
                </div>
                <div className="hud-sequence">
                  <div className="hud-queue" aria-label="本轮弹位">
                    {!r.slots.length && <span>{feed.ended && auto ? '本局结束' : '等待装填'}</span>}
                    {r.slots.map((s, i) => {
                      const offset = i - r.index
                      const kind =
                        kindAt(s) ?? (probs[i] === 0 ? 'blank' : probs[i] === 1 ? 'live' : undefined)
                      return (
                        <button
                          key={i}
                          className={(s.used ? 'spent ' : offset === 0 ? 'now ' : '') + (kind ?? '')}
                          onClick={() => open({ pos: i })}
                          title={
                            (s.used
                              ? '原第 ' + (i + 1) + ' 发 · ' + (s.used === 'beer' ? '啤酒退出' : '已用')
                              : '第 ' + (offset + 1) + ' 发') +
                            ' · 实弹 ' +
                            pct(probs[i]) +
                            (s.flip ? ' · 逆转' : '')
                          }
                        >
                          {!s.used && <span>{offset + 1}</span>}
                          {kind === 'live' ? '实' : kind === 'blank' ? '空' : '?'}
                          {s.flip && <ArrowRightLeft />}
                        </button>
                      )
                    })}
                  </div>
                  {r.doubled && (
                    <strong>
                      <Zap />
                      ×2
                    </strong>
                  )}
                  <button
                    className="hud-remaining"
                    title="剩余 / 装填 · 查看已用弹位"
                    disabled={!r.index}
                    onClick={() => open('spent')}
                  >
                    {n}/{r.slots.length}
                  </button>
                </div>
                <div className="hud-players" role="group" aria-label="玩家座位">
                  {direction}
                  {r.players.map((p, i) => {
                    const info = insight(r, i)
                    const active =
                      i === r.active &&
                      !p.skip &&
                      (auto ? !feed.ended && !!n && feed.phase !== '装填中' : !done)
                    const stateLabel = active ? '行动中' : !p.hp ? '已出局' : p.skip ? '跳过一回合' : ''
                    const label = [p.name, p.hp + ' HP', stateLabel, info.summary]
                      .filter(Boolean)
                      .join(' · ')
                    return (
                      <button
                        key={i}
                        data-seat={seatPosition(r, i)}
                        className={active ? 'on' : !p.hp ? 'dead' : p.skip ? 'skipped' : ''}
                        aria-current={active ? 'step' : undefined}
                        aria-label={label}
                        title={label + (auto ? ' · 查看情报' : ' · 单击切换行动者，右键查看情报')}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          open({ player: i })
                        }}
                        onClick={() =>
                          auto || i === r.active || !p.hp
                            ? open({ player: i })
                            : send({ type: 'turn', id: i })
                        }
                      >
                        <Avatar id={i} />
                        <span className="seat-name" dir="auto">
                          {p.name}
                        </span>
                        <span className="seat-health">
                          <Heart />
                          {p.hp}
                        </span>
                        {p.skip ? (
                          <span className="seat-skip">停</span>
                        ) : info.level !== 'none' ? (
                          <Eye className={info.level} />
                        ) : null}
                      </button>
                    )
                  })}
                </div>
                {auto ? (
                  <button
                    className="hud-recent"
                    onClick={() => open(feed.problem && feed.phase !== '部分同步' ? 'feed' : 'logs')}
                    title={last}
                  >
                    <b>
                      {feed.ended
                        ? '本局结束'
                        : feed.phase === '装填中'
                          ? '本轮'
                          : !n
                            ? '待装填'
                            : '轮到' + r.players[r.active].name}
                    </b>
                    <span>{feed.phase === '部分同步' ? last : feed.problem || last}</span>
                    <ChevronDown />
                  </button>
                ) : (
                  <div className="hud-actions">
                    {!n || done ? (
                      <button className="h-next" onClick={() => open(done ? 'new' : 'reload')}>
                        {done ? '新建对局' : '重新装填'}
                      </button>
                    ) : (
                      <>
                        <label title={'目标 · ' + r.players[target].name}>
                          <span>{target === r.active ? '自己' : r.players[target].name}</span>
                          <ChevronDown />
                          <select
                            aria-label="目标"
                            value={target}
                            onChange={(e) => {
                              setTarget(+e.target.value)
                              e.currentTarget.blur()
                            }}
                          >
                            {r.players.map(
                              (p, i) =>
                                p.hp > 0 && (
                                  <option key={i} value={i}>
                                    {p.name}
                                    {i === r.active ? ' · 自己' : ''}
                                  </option>
                                ),
                            )}
                          </select>
                        </label>
                        <button
                          className="h-live"
                          title="记录实弹 · Ctrl + Alt + 1"
                          onClick={() => shoot('live')}
                        >
                          记实弹
                        </button>
                        <button
                          className="h-blank"
                          title="记录空弹 · Ctrl + Alt + 2"
                          onClick={() => shoot('blank')}
                        >
                          记空弹
                        </button>
                      </>
                    )}
                    <button
                      className={'h-box ' + (tray ? 'on' : '')}
                      title="快捷道具"
                      onClick={() => toggle(!tray)}
                    >
                      <Box />
                      道具
                    </button>
                  </div>
                )}
                {!auto && tray && (
                  <div className="hud-items">
                    {keys.map((k, i) => (
                      <button
                        key={k}
                        disabled={done || !n}
                        aria-label={items[k][0]}
                        title={((i + 1) % 10) + ' · ' + items[k][0]}
                        onClick={() => useItem(k)}
                      >
                        <Art item={k} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          ))}
        {children}
        {floating && state.locked && (
          <div className="locked-note">
            <MousePointer2Off />
            穿透中 · Ctrl+Alt+F8 或按住 Ctrl+Alt 悬停 1 秒
          </div>
        )}
      </div>
      {floating && panel === 'options' && (
        <Modal title="悬浮设置" close={close}>
          <div className="follow-info">
            <b>{link}</b>
            {state.w} × {state.h}
          </div>
          <label className="field">
            跟随游戏窗口
            <input
              type="checkbox"
              checked={prefs.follow}
              onChange={(e) => adjust({ follow: e.target.checked })}
            />
          </label>
          <label className="field">
            相对大小
            <input
              aria-label="相对大小"
              type="range"
              min="75"
              max="135"
              step="5"
              value={prefs.percent}
              onChange={(e) => adjust({ percent: +e.target.value })}
            />
            <b>{prefs.percent}%</b>
          </label>
          <label className="field">
            不透明度
            <input
              aria-label="不透明度"
              type="range"
              min="50"
              max="100"
              step="5"
              value={prefs.opacity}
              onChange={(e) => adjust({ opacity: +e.target.value })}
            />
            <b>{prefs.opacity}%</b>
          </label>
          <div className="switch">
            {['左上', '右上', '左下', '右下'].map((name, i) => {
              const x = (i % 2) * 1000,
                y = i < 2 ? 0 : 1000
              return (
                <button
                  key={name}
                  className={prefs.x === x && prefs.y === y ? 'on' : ''}
                  onClick={() => adjust({ x, y })}
                >
                  {name}
                </button>
              )
            })}
          </div>
          <p className="hint">
            按住顶部或概率区拖动。Ctrl + Alt + F8 切换穿透。按住 Ctrl + Alt 并将鼠标停在悬浮窗上 1
            秒也能解除穿透。 手动模式下，Ctrl + Alt 加 1 / 2 记实弹或空弹，3 切目标，4 撤销。
          </p>
          {!state.canLock && <p className="live">穿透快捷键被占用，请释放后重开悬浮窗。</p>}
          {state.conflict && <p className="live">以下快捷键被占用 · {state.conflict}</p>}
          <div className="hud-options">
            <button className="plain" onClick={() => open(auto ? 'feed' : 'new')}>
              {auto ? '自动记弹' : '新建对局'}
            </button>
            <button className="plain" onClick={() => open('logs')}>
              对局记录
            </button>
            <button className="plain" onClick={() => adjust(initial)}>
              恢复默认
            </button>
            <button className="plain" onClick={() => native?.postMessage('quit')}>
              退出程序
            </button>
          </div>
          <button className="primary full" onClick={close}>
            完成
          </button>
        </Modal>
      )}
    </>
  )
}
