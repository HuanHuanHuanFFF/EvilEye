import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Minus, Plus, X, Check, ChevronLeft, Eye, PackageOpen } from 'lucide-react'
import {
  bagSize,
  defaults,
  forecast,
  insight,
  items,
  keys,
  kindAt,
  label,
  remaining,
  MAX_LOAD,
} from './engine.ts'
import type { Action, Config, Item, Kind, Round, Use } from './engine.ts'
import { Art, Avatar, Shell } from './art.tsx'

export const DialogError = createContext('')
export function Modal({
  title,
  close,
  children,
  wide = false,
  shown = true,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
  shown?: boolean
}) {
  const error = useContext(DialogError)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (shown) d.showModal()
    return () => d.close()
  }, [shown])
  return (
    <dialog
      className={wide ? 'wide' : ''}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-inner">
        <header className="section">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="关闭">
            <X />
          </button>
        </header>
        {children}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
    </dialog>
  )
}
export function Stepper({
  n,
  min = 0,
  max,
  set,
  title,
}: {
  n: number
  min?: number
  max: number
  set: (n: number) => void
  title: string
}) {
  return (
    <div className="stepper">
      <button aria-label={title + '减少'} disabled={n <= min} onClick={() => set(n - 1)}>
        <Minus />
      </button>
      <b>{n}</b>
      <button aria-label={title + '增加'} disabled={n >= max} onClick={() => set(n + 1)}>
        <Plus />
      </button>
    </div>
  )
}
type Props = { r: Round; send: (a: Action) => void; close: () => void; auto?: boolean }
export function Setup({
  r,
  send,
  close,
  fresh,
  start,
}: { fresh: boolean; start: (c: Config) => void } & Props) {
  const [names, setNames] = useState([
    ...r.players.map((p) => p.name),
    ...defaults.names.slice(r.players.length),
  ])
  const [count, setCount] = useState(r.players.length)
  const [max, setMax] = useState(r.max)
  const [live, setLive] = useState(r.live)
  const [blank, setBlank] = useState(r.slots.length - r.live)
  const [first, setFirst] = useState(fresh ? 0 : r.active)
  const valid =
    live + blank > 0 &&
    (!fresh ||
      names
        .slice(0, count)
        .every((s, i) => s.trim() && names.map((x) => x.trim()).indexOf(s.trim()) === i))
  return (
    <Modal title={fresh ? '新建对局' : '重新装填'} close={close}>
      {fresh && (
        <>
          <div className="field">
            <b>玩家人数</b>
            <div className="switch">
              {[2, 3, 4].map((n) => (
                <button
                  className={count === n ? 'on' : ''}
                  key={n}
                  onClick={() => {
                    setCount(n)
                    if (first >= n) setFirst(0)
                  }}
                >
                  {n} 人
                </button>
              ))}
            </div>
          </div>
          <div className="names">
            {names.slice(0, count).map((v, i) => (
              <label key={i}>
                <Avatar id={i} />
                <input
                  value={v}
                  maxLength={10}
                  aria-label={'玩家 ' + (i + 1) + ' 名称'}
                  onChange={(e) => setNames(names.map((s, j) => (j === i ? e.target.value : s)))}
                />
              </label>
            ))}
          </div>
          <div className="field">
            <b>初始血量</b>
            <Stepper n={max} min={1} max={10} title="初始血量" set={setMax} />
          </div>
        </>
      )}
      <div className="field">
        <b className="live">
          <Shell kind="live" small />
          实弹
        </b>
        <Stepper title="实弹" n={live} max={MAX_LOAD - blank} set={setLive} />
      </div>
      <div className="field">
        <b className="blank">
          <Shell kind="blank" small />
          空弹
        </b>
        <Stepper title="空弹" n={blank} max={MAX_LOAD - live} set={setBlank} />
      </div>
      <div className="field">
        <b>先手玩家</b>
        <select aria-label="先手玩家" value={first} onChange={(e) => setFirst(+e.target.value)}>
          {names.slice(0, count).map(
            (s, i) =>
              (fresh || r.players[i].hp > 0) && (
                <option key={i} value={i}>
                  {s}
                </option>
              ),
          )}
        </select>
      </div>
      <p className="hint">
        {valid
          ? fresh
            ? '开始新局会清空当前对局和历史记录。'
            : '保留血量、持有道具、干扰状态和行动方向，清空本轮弹序。'
          : '请装填 1 到 ' + MAX_LOAD + ' 发，并检查玩家名称是否为空或重复。'}
      </p>
      <button
        className="primary full"
        disabled={!valid}
        onClick={() =>
          fresh
            ? start({ names: names.slice(0, count).map((s) => s.trim()), max, live, blank, first })
            : send({ type: 'load', live, blank, first })
        }
      >
        <Check />
        {fresh ? '开始新局' : '确认装填'} · {live + blank} 发
      </button>
    </Modal>
  )
}
function Results({
  choose,
  unknown,
  disabled,
}: {
  choose: (k?: Kind) => void
  unknown?: string
  disabled?: Kind
}) {
  return (
    <div className="results">
      {(['live', 'blank'] as Kind[]).map((k) => (
        <button key={k} disabled={disabled === k} className={'record ' + k} onClick={() => choose(k)}>
          <Shell kind={k} small />
          {label(k)}
        </button>
      ))}
      {unknown && (
        <button className="plain" onClick={() => choose()}>
          {unknown}
        </button>
      )}
    </div>
  )
}
export function SlotDialog({ r, send, close, pos, auto }: Props & { pos: number }) {
  const s = r.slots[pos]
  const [pub, setPub] = useState(!!s.used)
  const actual = kindAt(s)
  const prob = forecast(r).probs[pos]
  const certain = prob === 0 || prob === 1
  return (
    <Modal
      title={s.used ? '原第 ' + (pos + 1) + ' 发' : '第 ' + (pos - r.index + 1) + ' 发'}
      close={close}
    >
      <div className="item-intro">
        <Shell kind={certain ? (prob ? 'live' : 'blank') : undefined} />
        <div>
          <h3>
            {s.used
              ? s.used === 'shot'
                ? '已使用'
                : s.used === 'unknown'
                  ? '已使用 · 记录缺失'
                  : '啤酒已退出'
              : (pos === r.index ? '下一发' : '从当前算起') + ' · 原装填第 ' + (pos + 1) + ' 发'}
            {s.flip ? ' · 已逆转' : ''}
          </h3>
          <p>
            {actual ? (s.public ? '公开信息' : '仅自己可见') : certain ? '由已知条件推得' : '结果未知'} ·
            实弹概率 {prob === undefined ? '未知' : +(100 * prob).toFixed(1) + '%'}
          </p>
        </div>
      </div>
      {!auto && !s.public && (
        <>
          <label className="checkline">
            <input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} />
            所有人都知道此结果
          </label>
          <Results
            disabled={certain ? (prob ? 'blank' : 'live') : undefined}
            choose={(kind) => kind && send({ type: 'mark', position: pos, kind, public: pub })}
          />
          <p className="hint">仅补充信息，不消耗这发。若已逆转，请录入逆转后的结果。</p>
        </>
      )}
    </Modal>
  )
}
export function UseDialog({ r, send, close, initial }: Props & { initial: Item }) {
  const [k, setK] = useState(initial)
  const [source, setSource] = useState(r.players.findIndex((_, i) => i !== r.active))
  const [pos, setPos] = useState(r.index + 2)
  const [knownPos, setKnownPos] = useState(r.active === 0)
  const from = initial === 'adrenaline' && k !== initial ? source : undefined
  const use = (arg: Partial<Use> = {}) => send({ type: 'use', item: k, from, ...arg })
  const other = r.active !== 0
  const first = forecast(r).next
  const impossible = first === 1 ? 'blank' : first === 0 ? 'live' : undefined
  const brief = k === 'phone' && remaining(r) < 3
  const noTargets = k === 'jammer' && !r.players.some((p, i) => i !== r.active && p.hp && !p.skip)
  return (
    <Modal title={r.players[r.active].name + ' · 使用道具'} close={close}>
      {from !== undefined && (
        <button className="text" onClick={() => setK(initial)}>
          <ChevronLeft />
          肾上腺素 · 取自 {r.players[source].name}
        </button>
      )}
      <div className="item-intro">
        <Art item={k} />
        <div>
          <h3>{items[k][0]}</h3>
          <p>{items[k][1]}</p>
        </div>
      </div>
      {k === 'adrenaline' ? (
        <>
          <div className="field">
            <b>取自</b>
            <select aria-label="取自" value={source} onChange={(e) => setSource(+e.target.value)}>
              {r.players.map(
                (p, i) =>
                  i !== r.active && (
                    <option key={i} value={i}>
                      {p.name}
                    </option>
                  ),
              )}
            </select>
          </div>
          <div className="steal">
            {keys
              .filter((x) => x !== k)
              .map((x) => (
                <button key={x} disabled={x === 'saw' && r.doubled} onClick={() => setK(x)}>
                  <Art item={x} />
                  {items[x][0]}
                  {r.players[source].bag[x] ? ' ×' + r.players[source].bag[x] : ''}
                </button>
              ))}
          </div>
        </>
      ) : k === 'glass' || k === 'beer' ? (
        <>
          <p className="hint">
            {k === 'beer'
              ? '退出的是哪一发？漏看时可稍后点剩余数量补录。'
              : other
                ? '对手的查看结果默认保密。只有你也知道时才选实弹或空弹。'
                : '放大镜看到了什么？'}
          </p>
          <Results
            choose={(kind) => use({ kind })}
            disabled={impossible}
            unknown={k === 'beer' ? '没看清' : other ? '仅对方知道' : '未知'}
          />
        </>
      ) : k === 'phone' && !brief ? (
        <>
          {other && (
            <label className="checkline">
              <input
                type="checkbox"
                checked={knownPos}
                onChange={(e) => setKnownPos(e.target.checked)}
              />
              我知道提示的位置
            </label>
          )}
          {knownPos ? (
            <>
              <p className="hint">从当前算起，手机提示第几发？</p>
              <div className="switch positions">
                {r.slots.map(
                  (_, i) =>
                    i >= r.index + 2 && (
                      <button key={i} onClick={() => setPos(i)} className={pos === i ? 'on' : ''}>
                        {i - r.index + 1}
                      </button>
                    ),
                )}
              </div>
              <Results
                choose={(kind) => use({ position: pos, kind })}
                unknown={other ? '仅对方知道' : undefined}
              />
            </>
          ) : (
            <>
              <p className="hint">
                对方可能知道从第 3 发到第 {remaining(r)} 发中的一发。提示内容不会计入你的已知信息。
              </p>
              <button className="primary full" onClick={() => use()}>
                记录对方使用手机
              </button>
            </>
          )}
        </>
      ) : k === 'med' ? (
        <div className="results">
          <button className="plain green" onClick={() => use({ heal: true })}>
            恢复 2 HP
          </button>
          <button className="plain live" onClick={() => use({ heal: false })}>
            失去 1 HP
          </button>
        </div>
      ) : k === 'jammer' ? (
        <>
          <p className="hint">{noTargets ? '没有可干扰的目标。' : '选择跳过下次行动的玩家'}</p>
          <div className="results">
            {r.players.map(
              (p, i) =>
                i !== r.active &&
                p.hp > 0 &&
                !p.skip && (
                  <button className="plain" key={i} onClick={() => use({ target: i })}>
                    <Avatar id={i} />
                    {p.name}
                  </button>
                ),
            )}
          </div>
        </>
      ) : (
        <button className="primary full" onClick={() => use()}>
          {brief ? '记录使用 · 少于 3 发，无信息' : '确认使用' + items[k][0]}
        </button>
      )}
    </Modal>
  )
}
export function PlayerDialog({ r, send, close, id, auto }: Props & { id: number }) {
  const p = r.players[id],
    info = insight(r, id)
  const [name, setName] = useState(p.name)
  const [manualBag, setBag] = useState({ ...p.bag })
  const bag = auto ? p.bag : manualBag
  const free = 8 - bagSize(bag)
  const spots = (nums: number[]) => nums.map((i) => i - r.index + 1).join('、')
  return (
    <Modal title="玩家资料" close={close} wide>
      <label className="nameEdit">
        <Avatar id={id} />
        <input
          value={auto ? p.name : name}
          readOnly={auto}
          aria-label="名称"
          maxLength={10}
          onChange={(e) => setName(e.target.value)}
        />
        <span>
          {p.hp} / {r.max} HP
        </span>
      </label>
      <div className="intel">
        <b>
          <Eye />
          {info.summary}
        </b>
        {!!p.hp && !!info.beliefs.length && (
          <p className="belief">
            {id ? '对方可能算出的实弹概率' : '你的实弹概率'}{' '}
            <strong>{info.beliefs.map((n) => +(100 * n).toFixed(1) + '%').join(' 或 ')}</strong>
          </p>
        )}
        {info.direct.length > 0 && <p>确认知道从当前算起第 {spots(info.direct)} 发。</p>}
        {info.possible.length > 0 && <p>手机可能提示的位置为第 {spots(info.possible)} 发。</p>}
        <p>
          {id
            ? '按公开记录和对方私下看到的可能结果分别计算，不考虑交流或遗忘。'
            : '私有信息只影响你的概率。'}
        </p>
      </div>
      <h3>
        <PackageOpen />
        持有道具 <span className="muted">{8 - free} / 8</span>
      </h3>
      <div className="bag">
        {keys.map((k) => (
          <div className="field" key={k}>
            <b>
              <Art item={k} />
              {items[k][0]}
            </b>
            {auto ? (
              <b>× {bag[k] || 0}</b>
            ) : (
              <Stepper
                n={bag[k] || 0}
                title={items[k][0]}
                max={(bag[k] || 0) + free}
                set={(n) => setBag({ ...bag, [k]: n })}
              />
            )}
          </div>
        ))}
      </div>
      {!auto && (
        <>
          <p className="hint">可选填。使用或被拿走后会自动扣除，未登记也可以记录使用。</p>
          <button className="primary full" onClick={() => send({ type: 'edit', id, name, bag })}>
            保存资料
          </button>
        </>
      )}
    </Modal>
  )
}
export function Help({ close }: { close: () => void }) {
  return (
    <Modal title="使用说明与快捷键" close={close}>
      <p className="hint">
        先按游戏里的数量设置装填。点玩家头像或名字切换行动者，点右侧编辑名称、查看情报和登记道具。选择目标后再记录实弹或空弹。
      </p>
      <div className="tips">
        {[
          ['A / D', '记录实弹 / 空弹'],
          ['1 – 9 / 0', '按面板顺序记录道具'],
          ['T', '轮换目标'],
          ['R', '重新装填'],
          ['Ctrl Z / Ctrl Y', '撤销 / 重做'],
          ['Esc', '关闭弹窗'],
        ].map(([key, text]) => (
          <div className="field" key={key}>
            <span>{text}</span>
            <kbd>{key}</kbd>
          </div>
        ))}
      </div>
      <p className="hint">
        上表快捷键在此窗口聚焦时生效。桌面悬浮窗也支持 Ctrl + Alt + F8 开关鼠标穿透。游戏在前台时按 Ctrl
        + Alt 加 1、2、3、4，分别记录实弹、空弹、切换目标、撤销。
      </p>
      <p className="hint">
        划线格表示已用，紫框是下一发，手机提示从紫框数起。点击弹位可查看详情或补录。默认所有符合已知信息的排列等可能。斜线分隔的数量表示还有多种可能。
      </p>
      <p className="hint">换轮用「重新装填」保留血量。整局结束后用「新建对局」。数据仅保存在本机。</p>
    </Modal>
  )
}
