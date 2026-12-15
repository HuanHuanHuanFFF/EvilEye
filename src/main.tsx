import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDownUp,
  ArrowRightLeft,
  Box,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Expand,
  Eye,
  Heart,
  Layers3,
  Maximize2,
  Minus,
  Minimize2,
  Package,
  Pin,
  PinOff,
  PictureInPicture2,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanLine,
  Settings2,
  ShieldAlert,
  Undo2,
  UsersRound,
  Zap,
} from 'lucide-react'
import {
  alive,
  bagSize,
  commit,
  create,
  forecast,
  insight,
  items,
  keys,
  kindAt,
  nextPlayer,
  remaining,
  replay,
} from './engine.ts'
import type { Action, Item, Kind, Line, Match, Round } from './engine.ts'
import { Art, Avatar, colors, Emblem, Shell } from './art.tsx'
import { DialogError, Help, Modal, PlayerDialog, Setup, SlotDialog, UseDialog } from './dialogs.tsx'
import { Scanner, native } from './scanner.tsx'
import { storageKey } from './storage.ts'
import { FeedPanel, SyncButton, useGameLog } from './feed.tsx'
import { initialMode, Overlay } from './overlay.tsx'
import type { Panel as Dialog } from './overlay.tsx'
import './style.css'
import './overlay.css'

const storage = storageKey('match')
function restore() {
  try {
    const saved = localStorage.getItem(storage)
    if (saved) {
      const value = JSON.parse(saved)
      replay(value)
      return value as Match
    }
  } catch {}
  return create()
}
const pct = (p: number) => +(p * 100).toFixed(1)
const pad = (i: number) => String(i).padStart(2, '0')
type ViewProps = { r: Round; open: (d: Dialog) => void; send: (a: Action) => void; auto: boolean }

function Gauge({ p, pending }: { p?: number; pending: boolean }) {
  const arc = (a: number, b: number, rad = 88) => {
    const pt = (angle: number) => [
      110 + rad * Math.cos((angle * Math.PI) / 180),
      110 + rad * Math.sin((angle * Math.PI) / 180),
    ]
    return (
      'M' +
      pt(a).join(' ') +
      ' A ' +
      rad +
      ' ' +
      rad +
      ' 0 ' +
      (b - a > 180 ? 1 : 0) +
      ' 1 ' +
      pt(b).join(' ')
    )
  }
  const end = 138 + 264 * (p ?? 0)
  return (
    <div className="gauge">
      <svg viewBox="0 0 220 205" aria-hidden="true">
        <defs>
          <linearGradient id="hot" x1="0" x2="1" y1="1" y2="0">
            <stop stopColor="#ff615c" />
            <stop offset="1" stopColor="#ff8582" />
          </linearGradient>
          <linearGradient id="cool" x1="0" x2="1" y1="0" y2="1">
            <stop stopColor="#80c3ff" />
            <stop offset="1" stopColor="#5296fa" />
          </linearGradient>
        </defs>
        <g fill="none" strokeWidth="13">
          <path d={arc(138, 402)} stroke="#343441" />
          {!!p && <path d={arc(138, end - (p === 1 ? 0 : 1.6))} stroke="url(#hot)" />}
          {p !== undefined && p < 1 && (
            <path d={arc(end + (p === 0 ? 0 : 1.6), 402)} stroke="url(#cool)" />
          )}
        </g>
        {Array.from({ length: 45 }, (_, i) => (
          <path
            key={i}
            stroke={i % 4 ? '#454552' : '#767587'}
            strokeWidth={i % 4 ? 1 : 1.6}
            d={'M110 33v' + (i % 4 ? 4 : 8)}
            transform={`rotate(${i * 6 - 132} 110 110)`}
          />
        ))}
      </svg>
      <div className="gauge-number">
        <span>实弹概率</span>
        <b className={p !== undefined && String(pct(p)).length > 3 ? 'small-number' : ''}>
          {p === undefined ? '—' : pct(p)}
          <small>%</small>
        </b>
      </div>
      <div className="other">
        <i />
        {p === undefined ? (pending ? '弹序记录不全' : '等待装填') : '空弹 ' + pct(1 - p) + '%'}
      </div>
    </div>
  )
}
function Chamber({
  r,
  auto,
  ended,
  open,
  send,
  target,
  setTarget,
}: ViewProps & { ended: boolean; target: number; setTarget: (n: number) => void }) {
  const { totals, probs, next, cases } = forecast(r)
  const n = remaining(r)
  const finished = auto ? ended : alive(r) < 2
  const numeric = (live: boolean) =>
    auto && !n
      ? '—'
      : !cases && totals.length > 1
        ? '未知'
        : (live ? totals : [...totals].reverse().map((x) => n - x)).join('/')
  return (
    <section className="card chamber">
      <div className="section">
        <h2>
          <Layers3 />
          弹仓追踪<span className="round">第 {pad(r.stage)} 轮</span>
        </h2>
        {auto ? (
          <button className="soft" onClick={() => open('feed')}>
            同步详情
          </button>
        ) : (
          <button className="soft" onClick={() => open(finished ? 'new' : 'reload')}>
            <RefreshCw />
            {finished ? '新建对局' : '重新装填'}
          </button>
        )}
      </div>
      <div className="instrument">
        <div
          className="meter"
          title={cases ? '根据你的信息，共 ' + cases + ' 种符合条件的排列' : '仅显示已确认的结果'}
        >
          <Gauge p={next} pending={n > 0} />
        </div>
        <div className="rack">
          <div className="counts">
            <span>
              <Shell small kind="live" />
              实弹 <b className="live">{numeric(true)}</b>
            </span>
            <span>
              <Shell small kind="blank" />
              空弹 <b className="blank">{numeric(false)}</b>
            </span>
            <button
              className="remaining"
              disabled={!r.index}
              title="查看已用弹位"
              onClick={() => open('spent')}
            >
              剩余 <b>{n}</b> / {r.slots.length}
            </button>
          </div>
          <div className={'slots ' + (r.slots.length >= 7 ? 'many' : '')}>
            {r.slots.map((s, i) => {
              const offset = i - r.index
              const k = kindAt(s) ?? (probs[i] === 0 ? 'blank' : probs[i] === 1 ? 'live' : undefined)
              const current = i === r.index
              const status = s.used === 'beer' ? '退出' : '已用'
              const position = s.used
                ? '原第 ' + (i + 1) + ' 发 · ' + status
                : '第 ' + (offset + 1) + ' 发'
              return (
                <button
                  key={i}
                  className={'slot ' + (s.used ? 'spent ' : current ? 'current ' : '') + (k ?? '')}
                  onClick={() => open({ pos: i })}
                  aria-label={s.used ? position : '弹位 ' + (offset + 1)}
                  title={
                    position +
                    ' · 实弹 ' +
                    (probs[i] === undefined ? '未知' : pct(probs[i]) + '%') +
                    (s.flip ? ' · 已逆转' : '') +
                    ' · 点击查看或标记'
                  }
                >
                  <span className="shellbox">
                    <Shell kind={k} />
                    {s.flip && <ArrowRightLeft />}
                  </span>
                  <small>{s.used ? status : current ? '当前' : pad(offset + 1)}</small>
                </button>
              )
            })}
          </div>
          <div className="rack-caption">
            {r.doubled && (
              <span className="bonus">
                <Zap />
                伤害 ×2
              </span>
            )}
            {r.slots[r.index]?.flip && (
              <span className="bonus">
                <ArrowRightLeft />
                已逆转
              </span>
            )}
            <span>
              {!n
                ? '等待装填'
                : !cases
                  ? '仅显示已确认的结果'
                  : totals.length > 1
                    ? '剩余数量有多种可能'
                    : cases + ' 种可能排列'}
            </span>
          </div>
        </div>
      </div>
      {auto ? (
        <button className="auto-line" onClick={() => open('logs')}>
          <Clock3 />
          {finished ? '本局结束' : !n ? '等待装填' : r.players[r.active].name + ' 行动中'} · 查看对局记录{' '}
          <ChevronRight />
        </button>
      ) : !n || finished ? (
        <button className="primary full next" onClick={() => open(finished ? 'new' : 'reload')}>
          {finished ? '本局结束 · 新建对局' : '本轮结束 · 重新装填'}
        </button>
      ) : (
        <div className="actions">
          <label className="selectTarget">
            <span>目标</span>
            <b>{target === r.active ? '自己' : r.players[target]?.name}</b>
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
                    <option value={i} key={i}>
                      {i === r.active ? '自己 · ' : ''}
                      {p.name}
                    </option>
                  ),
              )}
            </select>
          </label>
          {(['live', 'blank'] as Kind[]).map((kind) => (
            <button
              key={kind}
              className={'record ' + kind}
              onClick={() => send({ type: 'shot', kind, target })}
            >
              <Shell small kind={kind} />
              {kind === 'live' ? '记录实弹' : '记录空弹'}
              <kbd>{kind === 'live' ? 'A' : 'D'}</kbd>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
function Tools({ r, open, useItem, auto }: ViewProps & { useItem: (k: Item) => void }) {
  return (
    <section className="card tools">
      <div className="section">
        <h2>
          <Box />
          {auto ? '持有道具' : '道具记录'}
        </h2>
        {auto ? (
          <button className="soft" onClick={() => open('logs')}>
            使用记录
          </button>
        ) : (
          <button className="soft scan" onClick={() => open('scan')}>
            <ScanLine />
            识别道具
          </button>
        )}
      </div>
      <div className="actor">
        <span>使用者</span>
        <i style={{ background: colors[r.active] }} />
        {r.players[r.active].name}
        <span className="tool-hint">{auto ? '按游戏日志更新' : '点击道具记录使用'}</span>
      </div>
      <div className="items">
        {keys.map((k, i) => (
          <button
            className="item"
            disabled={auto ? !r.players[r.active].bag[k] : !remaining(r) || alive(r) < 2}
            key={k}
            title={items[k][1]}
            onClick={() => (auto ? open({ player: r.active }) : useItem(k))}
          >
            <small>{(i + 1) % 10}</small>
            {!!r.players[r.active].bag[k] && <strong>×{r.players[r.active].bag[k]}</strong>}
            <Art item={k} />
            <span>{items[k][0]}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
function Players({ r, send, open, auto }: ViewProps) {
  return (
    <section className="card players">
      <div className="section">
        <h2>
          <UsersRound />
          玩家状态
        </h2>
        <span className="direction">
          {r.direction === 1 ? <RotateCw /> : <RotateCcw />}
          {r.direction === 1 ? '顺时针' : '逆时针'}
        </span>
      </div>
      <div className="roster">
        {r.players.map((p, i) => {
          const info = insight(r, i)
          const turn = r.active === i && p.hp > 0
          return (
            <div key={i} className={'player ' + (turn ? 'playing ' : '') + (!p.hp ? 'out' : '')}>
              <button
                className="identity"
                onClick={() => {
                  if (!auto && !turn && p.hp) send({ type: 'turn', id: i })
                  else open({ player: i })
                }}
                title={auto ? '查看情报和道具' : turn ? '编辑资料、情报和道具' : '切换行动者'}
                aria-label={'玩家 ' + (i + 1) + ' ' + p.name}
              >
                <Avatar id={i} />
                <b>{p.name}</b>
                {turn ? (
                  <span className="badge">行动中</span>
                ) : p.skip ? (
                  <span className="badge skip">干扰</span>
                ) : null}
              </button>
              <div className="health">
                <button
                  aria-label={p.name + ' 减血'}
                  onClick={() => send({ type: 'hp', id: i, delta: -1 })}
                  disabled={auto || !p.hp}
                >
                  <Minus />
                </button>
                <b>
                  {p.hp}
                  <small> / {r.max}</small>
                </b>
                <button
                  aria-label={p.name + ' 加血'}
                  disabled={auto || p.hp === r.max}
                  onClick={() => send({ type: 'hp', id: i, delta: 1 })}
                >
                  <Plus />
                </button>
              </div>
              <button
                className={'knowledge ' + info.level}
                onClick={() => open({ player: i })}
                aria-label={p.name + ' 详情'}
              >
                <Eye />
                {info.summary}
                {!!bagSize(p.bag) && (
                  <span>
                    <Package />
                    {bagSize(p.bag)}
                  </span>
                )}
                <ChevronRight />
              </button>
              <div className={'hearts ' + (r.max > 6 ? 'dense' : '')} aria-label={p.hp + ' HP'}>
                {Array.from({ length: r.max }, (_, j) => (
                  <Heart className={j < p.hp ? 'filled' : ''} key={j} />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
function Logs({
  log,
  expanded = false,
  expand,
}: {
  log: Line[]
  expanded?: boolean
  expand?: () => void
}) {
  const [only, setOnly] = useState(false)
  const lines = log.filter((l) => !only || l.icon in items).reverse()
  return (
    <div className={'log ' + (expanded ? 'expanded' : '')}>
      <div className="section">
        {!expanded && (
          <h2>
            <Clock3 />
            对局记录
          </h2>
        )}
        <div className="switch">
          <button className={!only ? 'on' : ''} onClick={() => setOnly(false)}>
            全部
          </button>
          <button className={only ? 'on' : ''} onClick={() => setOnly(true)}>
            道具
          </button>
        </div>
        {expand && (
          <button className="icon" aria-label="展开对局记录" onClick={expand}>
            <Expand />
          </button>
        )}
      </div>
      <div className="history" key={log.length}>
        {lines.map((l, i) => (
          <div key={i} className={'line ' + l.icon}>
            <time>
              {expanded ? 'R' + pad(l.stage) + ' · ' : ''}
              {l.time}
            </time>
            <div className="event">
              {l.icon in items ? (
                <Art item={l.icon as Item} />
              ) : l.icon === 'load' ? (
                <RefreshCw />
              ) : l.icon === 'hp' ? (
                <Heart />
              ) : l.icon === 'edit' ? (
                <Settings2 />
              ) : l.icon === 'turn' ? (
                <ArrowDownUp />
              ) : (
                <Shell kind={l.icon as Kind} small />
              )}
            </div>
            <span>{l.text}</span>
          </div>
        ))}
        {!lines.length && <p className="muted">本局还没有使用道具</p>}
      </div>
    </div>
  )
}
function App() {
  const [mode, changeMode] = useState(initialMode)
  const [match, setMatch] = useState(restore)
  const feed = useGameLog()
  const auto = feed.tracked
  const manual = useMemo(() => replay(match), [match])
  const { round: r, log } = feed.view ?? manual
  const [panel, setPanel] = useState<Dialog | null>(null)
  const dialog =
    auto &&
    panel &&
    typeof panel === 'object' &&
    (('pos' in panel && !r.slots[panel.pos]) ||
      ('player' in panel && !r.players[panel.player]) ||
      'item' in panel)
      ? null
      : panel
  const open = (d: Dialog | null) =>
    setPanel(auto && (d === 'new' || d === 'reload' || d === 'scan') ? 'feed' : d)
  const [targetId, select] = useState<number>()
  const [msg, setMsg] = useState('')
  const [pinned, pin] = useState(false)
  const [compact, resize] = useState(false)
  const [saved, save] = useState(true)
  const [monitoring, monitor] = useState(false)
  useEffect(() => {
    if (auto) {
      monitor(false)
      select(undefined)
      setPanel((d) => (d === 'feed' || d === 'logs' || d === 'options' ? d : null))
    }
  }, [auto, feed.group, auto ? r.stage : 0])
  const target = targetId !== undefined && r.players[targetId]?.hp ? targetId : nextPlayer(r, false)
  const close = () => open(null)
  const change = (next: Match) => {
    try {
      const updated = replay(next).round
      if (
        updated.active !== r.active ||
        updated.stage !== r.stage ||
        updated.index !== r.index ||
        next.cursor === 0
      )
        select(undefined)
      setMatch(next)
      close()
      setMsg('')
    } catch (e) {
      setMsg((e as Error).message)
    }
  }
  const send = (a: Action) => (auto ? open('feed') : change(commit(match, a)))
  const undo = (delta: number) => {
    if (auto) return
    const cursor = match.cursor + delta
    if (cursor >= 0 && cursor <= match.entries.length) change({ ...match, cursor })
  }
  const useItem = (k: Item) => {
    if (auto) return
    if (alive(r) < 2 || !remaining(r)) {
      setMsg('请先新建对局或重新装填')
      return
    }
    if (['remote', 'saw', 'inverter', 'smoke'].includes(k)) send({ type: 'use', item: k })
    else open({ item: k })
  }
  useEffect(() => {
    try {
      localStorage.setItem(storage, JSON.stringify(match))
      save(true)
    } catch {
      save(false)
    }
  }, [match])
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => setMsg(''), 3200)
      return () => clearTimeout(t)
    }
  }, [msg])
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (
        auto ||
        dialog ||
        e.repeat ||
        e.altKey ||
        e.isComposing ||
        ['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)
      )
        return
      const k = e.key.toLowerCase()
      if (e.ctrlKey || e.metaKey) {
        if (k === 'z' || k === 'y') {
          e.preventDefault()
          undo(k === 'y' || e.shiftKey ? 1 : -1)
        }
      } else if (k === 'r') open(alive(r) < 2 ? 'new' : 'reload')
      else if (k === 't') select(nextPlayer({ ...r, active: target, direction: 1 }, false))
      else if (k === 'a' || k === 'd') send({ type: 'shot', kind: k === 'a' ? 'live' : 'blank', target })
      else if (/^\d$/.test(k)) useItem(keys[(+k + 9) % 10])
      else if (k === '?') open('help')
    }
    document.addEventListener('keydown', press)
    return () => document.removeEventListener('keydown', press)
  })
  const props = { r, send, open, close, auto }
  const toggleCompact = () => {
    if (native) native.postMessage(compact ? 'expand' : 'compact')
    resize(!compact)
  }
  return (
    <div className={'app ' + (mode !== 'full' ? 'floating' : compact ? 'compact' : '')}>
      <header className="top">
        <div className="brand">
          <Emblem />
          <h1>EvilEye 邪眼</h1>
          <span>恶魔轮盘多人记弹器</span>
        </div>
        <nav>
          <SyncButton feed={feed} open={() => open('feed')} />
          <button
            className="icon"
            title="撤销 Ctrl+Z"
            aria-label="撤销"
            disabled={auto || !match.cursor}
            onClick={() => undo(-1)}
          >
            <Undo2 />
          </button>
          <button
            className="icon"
            title="重做 Ctrl+Y"
            aria-label="重做"
            disabled={auto || match.cursor === match.entries.length}
            onClick={() => undo(1)}
          >
            <Redo2 />
          </button>
          <div className="divider" />
          <button
            className="icon"
            title="使用说明与快捷键"
            aria-label="使用说明"
            onClick={() => open('help')}
          >
            <CircleHelp />
          </button>
          {native && (
            <button
              className={'icon ' + (pinned ? 'active' : '')}
              title={pinned ? '取消置顶' : '窗口置顶'}
              onClick={() => {
                native?.postMessage(pinned ? 'unpin' : 'pin')
                pin(!pinned)
              }}
            >
              {pinned ? <PinOff /> : <Pin />}
            </button>
          )}
          <button className="icon" title={compact ? '恢复布局' : '紧凑模式'} onClick={toggleCompact}>
            {compact ? <Maximize2 /> : <Minimize2 />}
          </button>
          {native && (
            <button
              className="primary float-entry"
              title="切换悬浮窗"
              onClick={() => {
                if (compact) toggleCompact()
                pin(false)
                changeMode('hud')
              }}
            >
              <PictureInPicture2 />
              悬浮窗
            </button>
          )}
          {!auto && (
            <button className="primary" onClick={() => open('new')}>
              <Plus />
              新建对局
            </button>
          )}
        </nav>
      </header>
      <Overlay
        feed={feed}
        last={log.at(-1)?.text ?? ''}
        mode={mode}
        changeMode={changeMode}
        panel={dialog}
        open={open}
        r={r}
        target={target}
        setTarget={select}
        send={send}
        undo={() => undo(-1)}
        canUndo={!auto && !!match.cursor}
        useItem={useItem}
      >
        {!auto && (dialog === 'scan' || monitoring) && (
          <Scanner
            visible={dialog === 'scan'}
            monitor={monitor}
            close={close}
            choose={(k) => {
              if (dialog === 'scan') close()
              useItem(k)
            }}
            actor={r.players[r.active].name}
          />
        )}
      </Overlay>
      <main>
        <Chamber {...props} ended={feed.ended} target={target} setTarget={select} />
        <Players {...props} />
        <Tools {...props} useItem={useItem} />
        <section className="card records">
          <Logs log={log} expand={() => open('logs')} />
        </section>
      </main>
      <footer>
        <span className={saved ? '' : 'live'}>
          <i />
          {auto
            ? feed.review
              ? '历史回放 · 只读'
              : '日志同步 · 只读'
            : saved
              ? '本机已自动保存'
              : '本机存储不可用'}
        </span>
        <button className="text" onClick={() => open('help')}>
          快捷键 <kbd>?</kbd>
        </button>
      </footer>
      {!dialog && msg && (
        <div className="toast" role="alert">
          <ShieldAlert />
          {msg}
        </div>
      )}
      <DialogError.Provider value={msg}>
        {dialog === 'feed' && <FeedPanel feed={feed} close={close} take={change} />}
        {dialog === 'help' && <Help close={close} />}
        {dialog === 'spent' && (
          <Modal title="本轮已用弹位" close={close}>
            <div className="spent-list">
              {r.slots.slice(0, r.index).map((s, i) => {
                const k = kindAt(s)
                return (
                  <button key={i} className="plain" onClick={() => open({ pos: i })}>
                    <span>原第 {i + 1} 发</span>
                    {s.used === 'beer' ? '啤酒退出' : '已使用'}
                    <b className={k}>{k === 'live' ? '实弹' : k === 'blank' ? '空弹' : '未知'}</b>
                    <ChevronRight />
                  </button>
                )
              })}
            </div>
          </Modal>
        )}
        {(dialog === 'new' || dialog === 'reload') && (
          <Setup {...props} fresh={dialog === 'new'} start={(c) => change(create(c))} />
        )}
        {dialog === 'logs' && (
          <Modal title="完整对局记录" close={close} wide>
            <Logs expanded log={log} />
          </Modal>
        )}
        {dialog &&
          typeof dialog === 'object' &&
          ('item' in dialog ? (
            <UseDialog {...props} initial={dialog.item} />
          ) : 'pos' in dialog ? (
            <SlotDialog {...props} pos={dialog.pos} />
          ) : (
            <PlayerDialog {...props} id={dialog.player} />
          ))}
      </DialogError.Provider>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
